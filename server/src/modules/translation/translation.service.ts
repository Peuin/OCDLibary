import { createHash } from 'node:crypto';
import type { TranslationBatchResponse, TranslationStatus } from '@bookorbit/types';
import { BadRequestException, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ThrottlerException, ThrottlerStorage } from '@nestjs/throttler';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DB } from '../../db';
import * as schema from '../../db/schema';
import { translationSegments as cache, translationUserPreferences as prefs, type TranslationProvider } from '../../db/schema';
import { BookService } from '../book/book.service';
import type { RequestUser } from '../../common/types/request-user';
import { BatchDto, languages, PreferencesDto } from './dto/translation.dto';
import { TranslationAdminService } from './translation-admin.service';
import { TranslationEngineRegistry } from './providers/translation-engine.registry';

@Injectable()
export class TranslationService {
  private readonly logger = new Logger(TranslationService.name);
  constructor(
    @Inject(DB) private readonly db: NodePgDatabase<typeof schema>,
    private readonly books: BookService,
    private readonly admin: TranslationAdminService,
    private readonly engines: TranslationEngineRegistry,
    @Inject(ThrottlerStorage) private readonly limiter: ThrottlerStorage,
  ) {}
  async status(): Promise<TranslationStatus> {
    return { enabled: Boolean(await this.admin.current()), languages };
  }
  async preferences(userId: number) {
    const [row] = await this.db.select().from(prefs).where(eq(prefs.userId, userId));
    return { targetLang: row?.targetLang ?? 'vi', layout: row?.layout ?? 'split', syncScroll: row?.syncScroll ?? true };
  }
  async save(userId: number, dto: PreferencesDto) {
    if (!Object.keys(dto).length) return this.preferences(userId);
    const [row] = await this.db
      .insert(prefs)
      .values({ userId, ...dto })
      .onConflictDoUpdate({ target: prefs.userId, set: dto })
      .returning();
    return { targetLang: row.targetLang, layout: row.layout, syncScroll: row.syncScroll };
  }
  private segmentData(dto: BatchDto, file: Awaited<ReturnType<BookService['verifyFileAccess']>>) {
    return dto.segments.map(({ id, text }) => {
      const normalized = text.normalize('NFC').trim().replace(/\s+/gu, ' ');
      // Cache entries are shared by readers of the same authenticated book file only.
      // Including the file ID in the digest prevents identical passages in other books/libraries
      // from becoming a cross-library cache oracle.
      const fileScope = `${dto.bookFileId}:${file.fileHash ?? ''}`;
      const hash = createHash('sha256')
        .update(`${fileScope}\0${dto.sourceLang ?? ''}\0${normalized}`)
        .digest('hex');
      return { id, text: normalized, hash };
    });
  }

  /** Return only already-created translations, without provider selection or provider permission. */
  async reuseBatch(user: RequestUser, dto: BatchDto): Promise<TranslationBatchResponse> {
    const file = await this.books.verifyFileAccess(dto.bookFileId, user);
    if (dto.segments.length > 80 || dto.segments.some((s) => s.text.length > 4000) || dto.segments.reduce((n, s) => n + s.text.length, 0) > 30000)
      throw new BadRequestException('Batch exceeds translation limits');
    const data = this.segmentData(dto, file);
    const hashes = [...new Set(data.map((segment) => segment.hash))];
    const rows = hashes.length
      ? await this.db
          .select({ hash: cache.sourceHash, text: cache.translatedText })
          .from(cache)
          .where(and(inArray(cache.sourceHash, hashes), eq(cache.targetLang, dto.targetLang)))
          .orderBy(desc(cache.createdAt))
      : [];
    const results = new Map<string, string>();
    for (const row of rows) if (!results.has(row.hash)) results.set(row.hash, row.text);
    return {
      segments: data.map((segment) => ({
        id: segment.id,
        text: results.get(segment.hash) ?? segment.text,
        cached: results.has(segment.hash),
      })),
    };
  }

  async translateBatch(user: RequestUser, dto: BatchDto, jobProvider?: TranslationProvider): Promise<TranslationBatchResponse> {
    const file = await this.books.verifyFileAccess(dto.bookFileId, user);
    if (dto.segments.length > 80 || dto.segments.some((s) => s.text.length > 4000) || dto.segments.reduce((n, s) => n + s.text.length, 0) > 30000)
      throw new BadRequestException('Batch exceeds translation limits');
    if (!jobProvider) {
      const quota = await this.limiter.increment(`translation:${user.id}`, 60000, 30, 60000, 'translation');
      if (quota.isBlocked) throw new ThrottlerException();
    }
    const start = Date.now();
    const p = jobProvider ?? (await this.admin.resolve());
    const data = this.segmentData(dto, file);
    const unique = new Map(data.map((s) => [s.hash, s]));
    const rows = await this.db
      .select({ hash: cache.sourceHash, text: cache.translatedText })
      .from(cache)
      .where(
        and(
          inArray(cache.sourceHash, [...unique.keys()]),
          eq(cache.targetLang, dto.targetLang),
          eq(cache.model, p.model),
          eq(cache.providerId, p.id),
        ),
      );
    const results = new Map(rows.map((r) => [r.hash, r.text]));
    const cached = new Set(results.keys());
    const missing = [...unique.values()].filter((s) => !cached.has(s.hash));
    this.logger.log(`[translation.batch] [start] userId=${user.id} bookFileId=${dto.bookFileId} segments=${data.length} - translating batch`);
    for (let i = 0; i < missing.length;) {
      let chars = 0;
      const chunk: typeof missing = [];
      while (i < missing.length && chunk.length < 20 && chars + missing[i].text.length <= 6000) {
        chars += missing[i].text.length;
        chunk.push(missing[i++]);
      }
      const translated = await this.engines.translate(
        p,
        chunk.map((s) => s.text),
        dto.targetLang,
        { source: dto.sourceLang, kind: jobProvider ? 'job' : 'interactive' },
      );
      const rows = chunk.flatMap((s, j) => {
        const text = translated[j];
        // A rejected segment is shown as source text but stays uncached, so a later run can try again.
        return text === null
          ? []
          : [{ sourceHash: s.hash, targetLang: dto.targetLang, sourceLang: dto.sourceLang, providerId: p.id, model: p.model, translatedText: text }];
      });
      if (rows.length)
        await this.db
          .insert(cache)
          .values(rows)
          .onConflictDoNothing()
          .catch(() => {
            this.logger.warn(
              `[translation.batch] [fail] userId=${user.id} bookFileId=${dto.bookFileId} durationMs=${Date.now() - start} errorClass=CacheWrite error="cache unavailable" - translation not cached`,
            );
            throw new ServiceUnavailableException('Translation cache unavailable');
          });
      chunk.forEach((s, j) => results.set(s.hash, translated[j] ?? s.text));
    }
    this.logger.log(
      `[translation.batch] [end] userId=${user.id} bookFileId=${dto.bookFileId} durationMs=${Date.now() - start} cached=${cached.size} translated=${missing.length} - batch translated`,
    );
    return { segments: data.map((s) => ({ id: s.id, text: results.get(s.hash)!, cached: cached.has(s.hash) })) };
  }
}
