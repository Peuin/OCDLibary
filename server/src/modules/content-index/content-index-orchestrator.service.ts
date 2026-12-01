import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, Optional } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { DB } from '../../db';
import * as schema from '../../db/schema';
import { appSettings, bookContentChunks, bookFiles, books, contentIndexState } from '../../db/schema';
import { APP_SETTING_KEYS } from '../../common/constants/app-settings.constants';
import { chunkExtractedUnits, extractEpubText, extractPdfText, extractTextFile } from './content-index-extractor';
import { PdfiumWorkerAdapterImpl } from './pdfium-worker';
import { ContentIndexGateway } from './content-index.gateway';

type Db = NodePgDatabase<typeof schema>;
type IndexReason = 'event_import' | 'scan' | 'backfill' | 'reindex' | 'manual_retry';
const POLL_MS = 4_000;
const CHUNK_SIZE = 1000;
const EXTRACTOR_VERSION = 1;
const STATE_KEY = 'contentSearch';

@Injectable()
export class ContentIndexOrchestrator implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ContentIndexOrchestrator.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private paused = false;
  private enabled = false;
  private readonly pdfium = new PdfiumWorkerAdapterImpl();

  constructor(
    @Inject(DB) private readonly db: Db,
    @Optional() private readonly gateway?: ContentIndexGateway,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.resetAllProcessingOnBoot();
    await this.loadConfig();
    this.timer = setInterval(() => void this.pollOnce(), POLL_MS);
    void this.pollOnce();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  isPaused(): boolean {
    return this.paused;
  }

  refreshConfig(): Promise<void> {
    return this.loadConfig();
  }

  notifyProgress(): Promise<void> {
    return this.emitProgress();
  }

  async enqueue(bookIds: readonly number[], reason: IndexReason = 'event_import'): Promise<number> {
    const ids = [...new Set(bookIds)].filter((id) => Number.isInteger(id) && id > 0);
    if (!ids.length) return 0;
    const files = await this.db
      .select({ file: bookFiles, libraryId: books.libraryId })
      .from(bookFiles)
      .innerJoin(books, eq(bookFiles.bookId, books.id))
      .where(and(inArray(bookFiles.bookId, ids), eq(bookFiles.role, 'content')));
    return this.upsertQueueEntries(files, reason);
  }

  private async upsertQueueEntries(files: Array<{ file: typeof bookFiles.$inferSelect; libraryId: number }>, reason: IndexReason): Promise<number> {
    for (const item of files) {
      await this.db
        .insert(contentIndexState)
        .values({
          bookFileId: item.file.id,
          bookId: item.file.bookId,
          libraryId: item.libraryId,
          fileHash: item.file.fileHash,
          reason,
          status: 'pending',
          embedStatus: 'pending',
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: contentIndexState.bookFileId,
          set: {
            bookId: item.file.bookId,
            libraryId: item.libraryId,
            fileHash: item.file.fileHash,
            reason,
            status: sql`case when ${contentIndexState.fileHash} is distinct from excluded.file_hash then 'pending' else ${contentIndexState.status} end`,
            embedStatus: sql`case when ${contentIndexState.fileHash} is distinct from excluded.file_hash then 'pending' else ${contentIndexState.embedStatus} end`,
            attemptCount: sql`case when ${contentIndexState.fileHash} is distinct from excluded.file_hash then 0 else ${contentIndexState.attemptCount} end`,
            updatedAt: new Date(),
          },
        });
    }
    await this.emitProgress();
    return files.length;
  }

  async backfill(libraryId?: number, accessibleLibraryIds?: readonly number[]): Promise<number> {
    if (accessibleLibraryIds && accessibleLibraryIds.length === 0) return 0;
    if (libraryId !== undefined && accessibleLibraryIds && !accessibleLibraryIds.includes(libraryId)) return 0;
    let total = 0;
    let lastId = 0;
    for (;;) {
      const rows = await this.db.execute<{ id: number }>(sql`
        select bf.id
        from book_files bf
        join books b on b.id = bf.book_id
        left join content_index_state cis on cis.book_file_id = bf.id
        where bf.id > ${lastId} and bf.role = 'content'
          and lower(coalesce(bf.format, '')) in ('epub','kepub','pdf','txt')
          and (${accessibleLibraryIds ?? null}::integer[] is null or b.library_id = any(${accessibleLibraryIds ?? null}::integer[]))
          and (${libraryId ?? null}::integer is null or b.library_id = ${libraryId ?? null})
          and cis.book_file_id is null
        order by bf.id limit 1000
      `);
      const ids = rows.rows.map((row) => row.id);
      if (!ids.length) break;
      lastId = ids.at(-1)!;
      const selectedFiles = await this.db
        .select({ file: bookFiles, libraryId: books.libraryId })
        .from(bookFiles)
        .innerJoin(books, eq(bookFiles.bookId, books.id))
        .where(inArray(bookFiles.id, ids));
      total += await this.upsertQueueEntries(selectedFiles, 'backfill');
      if (ids.length < 1000) break;
    }
    return total;
  }

  async getProgress(libraryIds: readonly number[], libraryId?: number) {
    await this.loadConfig();
    if (!libraryIds.length || (libraryId !== undefined && !libraryIds.includes(libraryId))) {
      return { enabled: this.enabled, paused: this.paused, counts: {}, embedCounts: {}, totalFiles: 0, processedFiles: 0, progressPercent: 0 };
    }
    const ids = libraryId === undefined ? [...libraryIds] : [libraryId];
    const result = await this.db.execute(sql`
      select status, embed_status as "embedStatus", count(*)::integer as count
      from content_index_state
      where library_id = any(${ids}::integer[])
      group by status, embed_status order by status, embed_status
    `);
    const counts: Record<string, number> = {};
    const embedCounts: Record<string, number> = {};
    let totalFiles = 0;
    let processedFiles = 0;
    for (const row of result.rows as Array<{ status: string; embedStatus: string; count: number }>) {
      const count = Number(row.count);
      counts[row.status] = (counts[row.status] ?? 0) + count;
      embedCounts[row.embedStatus] = (embedCounts[row.embedStatus] ?? 0) + count;
      totalFiles += count;
      if (['indexed', 'failed', 'unsupported', 'skipped'].includes(row.status)) processedFiles += count;
    }
    return {
      enabled: this.enabled,
      paused: this.paused,
      counts,
      embedCounts,
      totalFiles,
      processedFiles,
      progressPercent: totalFiles === 0 ? 0 : Math.round((processedFiles / totalFiles) * 100),
      updatedAt: new Date().toISOString(),
    };
  }

  async listUnindexedFiles(status: 'failed' | 'unsupported', libraryIds: readonly number[], page: number, pageSize = 20) {
    if (!libraryIds.length) return { items: [], total: 0, page, pageSize };
    const ids = [...libraryIds];
    const [items, count] = await Promise.all([
      this.db.execute(sql`
        select cis.book_file_id as "bookFileId", cis.book_id as "bookId", cis.library_id as "libraryId",
               cis.status, cis.embed_status as "embedStatus", cis.reason, cis.last_error as "lastError",
               cis.attempt_count as "attemptCount", cis.chunk_count as "chunkCount", cis.updated_at as "updatedAt",
               coalesce(bm.title, '') as title,
               coalesce((select array_agg(a.name order by ba.display_order, ba.author_id)
                         from book_authors ba join authors a on a.id = ba.author_id where ba.book_id = books.id), '{}'::text[]) as authors,
               coalesce(bf.format, '') as format
        from content_index_state cis
        join books on books.id = cis.book_id
        join book_files bf on bf.id = cis.book_file_id
        left join book_metadata bm on bm.book_id = books.id
        where cis.status = ${status} and cis.library_id = any(${ids}::integer[])
        order by cis.updated_at desc, cis.book_file_id
        limit ${pageSize} offset ${(page - 1) * pageSize}
      `),
      this.db.execute(sql`
        select count(*)::integer as total from content_index_state
        where status = ${status} and library_id = any(${ids}::integer[])
      `),
    ]);
    return { items: items.rows, total: Number(count.rows[0]?.total ?? 0), page, pageSize };
  }

  async retryFile(bookFileId: number, libraryIds: readonly number[]): Promise<boolean> {
    if (!libraryIds.length) return false;
    const result = await this.db.execute(sql`
      update content_index_state
      set status = 'pending', embed_status = 'pending', attempt_count = 0, embedded_count = 0,
          file_hash = null, extractor_version = 0, embed_model = null,
          last_error = null, reason = 'manual_retry', updated_at = now()
      where book_file_id = ${bookFileId} and library_id = any(${[...libraryIds]}::integer[])
        and status in ('failed', 'unsupported', 'skipped')
      returning book_file_id
    `);
    if (!result.rows.length) return false;
    await this.emitProgress();
    void this.pollOnce();
    return true;
  }

  async pause(): Promise<void> {
    this.paused = true;
    await this.saveConfig();
    await this.emitProgress();
  }

  async resume(): Promise<void> {
    this.paused = false;
    await this.saveConfig();
    await this.emitProgress();
    void this.pollOnce();
  }

  async setEnabled(enabled: boolean): Promise<void> {
    this.enabled = enabled;
    await this.db
      .insert(appSettings)
      .values({ key: APP_SETTING_KEYS.CONTENT_SEARCH_ENABLED, value: String(enabled) })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: String(enabled), updatedAt: new Date() } });
    await this.emitProgress();
    if (enabled) void this.pollOnce();
  }

  async resetAllProcessingOnBoot(): Promise<void> {
    await this.db.update(contentIndexState).set({ status: 'pending', updatedAt: new Date() }).where(eq(contentIndexState.status, 'processing'));
  }

  private async pollOnce(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.loadConfig();
      if (this.paused || !this.enabled) return;
      const item = await this.claimOne();
      if (item) await this.process(item);
    } catch (error) {
      this.logger.warn(`[content_index.poll] [fail] errorClass=${error instanceof Error ? error.name : 'Error'} - content index poll failed`);
    } finally {
      this.running = false;
    }
  }

  private async claimOne(): Promise<any | null> {
    return this.db.transaction(async (tx) => {
      const selected = await tx.execute<any>(sql`
        select cis.book_file_id as "bookFileId", cis.book_id as "bookId", cis.library_id as "libraryId",
               cis.file_hash as "fileHash", cis.extractor_version as "extractorVersion", cis.attempt_count as "attemptCount",
               bf.absolute_path as "absolutePath", bf.format as "format", bf.file_hash as "currentHash"
        from content_index_state cis join book_files bf on bf.id = cis.book_file_id
        where cis.status = 'pending' and cis.attempt_count < 3
        order by cis.updated_at, cis.book_file_id
        for update of cis skip locked limit 1
      `);
      const row = selected.rows[0];
      if (!row) return null;
      await tx.update(contentIndexState).set({ status: 'processing', updatedAt: new Date() }).where(eq(contentIndexState.bookFileId, row.bookFileId));
      return row;
    });
  }

  private async process(row: any): Promise<void> {
    const started = Date.now();
    this.logger.log(`[content_index.file] [start] fileId=${row.bookFileId} status=processing`);
    try {
      if (row.fileHash === row.currentHash && row.extractorVersion === EXTRACTOR_VERSION) {
        await this.db
          .update(contentIndexState)
          .set({ status: 'skipped', updatedAt: new Date() })
          .where(eq(contentIndexState.bookFileId, row.bookFileId));
        return;
      }
      const format = String(row.format ?? '').toLowerCase();
      const result =
        format === 'epub' || format === 'kepub'
          ? await extractEpubText(row.absolutePath)
          : format === 'txt'
            ? await extractTextFile(row.absolutePath)
            : format === 'pdf'
              ? await extractPdfText(row.absolutePath, this.pdfium)
              : { status: 'unsupported' as const, reason: 'unsupported_format', units: [] };
      const chunks = chunkExtractedUnits(result.units, CHUNK_SIZE);
      await this.db.transaction(async (tx) => {
        await tx.delete(bookContentChunks).where(eq(bookContentChunks.bookFileId, row.bookFileId));
        if (chunks.length) {
          await tx.insert(bookContentChunks).values(
            chunks.map((chunk) => ({
              bookFileId: row.bookFileId,
              bookId: row.bookId,
              libraryId: row.libraryId,
              seq: chunk.seq,
              spineIndex: chunk.spineIndex,
              charOffset: chunk.charOffset,
              pageIndex: chunk.pageIndex,
              charCount: chunk.charCount,
              text: chunk.text,
            })),
          );
        }
        await tx
          .update(contentIndexState)
          .set({
            status: result.status,
            embedStatus: result.status === 'indexed' ? 'pending' : 'skipped',
            fileHash: row.currentHash,
            extractorVersion: EXTRACTOR_VERSION,
            chunkCount: chunks.length,
            embeddedCount: 0,
            attemptCount: 0,
            lastError: result.reason ?? null,
            updatedAt: new Date(),
          })
          .where(eq(contentIndexState.bookFileId, row.bookFileId));
      });
      this.logger.log(
        `[content_index.file] [end] fileId=${row.bookFileId} durationMs=${Date.now() - started} chunks=${chunks.length} status=${result.status}`,
      );
    } catch (error) {
      const errorCode = error instanceof Error ? error.name : 'Error';
      await this.db.execute(sql`
        update content_index_state set attempt_count = attempt_count + 1,
          status = case when attempt_count + 1 >= 3 then 'failed' else 'pending' end,
          last_error = ${errorCode.slice(0, 60)}, updated_at = now()
        where book_file_id = ${row.bookFileId}
      `);
      this.logger.warn(`[content_index.file] [fail] fileId=${row.bookFileId} durationMs=${Date.now() - started} status=failed`);
    } finally {
      await this.emitProgress();
    }
  }

  private async loadConfig(): Promise<void> {
    const rows = await this.db
      .select()
      .from(appSettings)
      .where(inArray(appSettings.key, [STATE_KEY, APP_SETTING_KEYS.CONTENT_SEARCH_ENABLED]));
    const state = rows.find((row) => row.key === STATE_KEY);
    const featureFlag = rows.find((row) => row.key === APP_SETTING_KEYS.CONTENT_SEARCH_ENABLED);
    let config: { paused?: boolean } | undefined;
    try {
      config = state?.value ? (JSON.parse(state.value) as { paused?: boolean }) : undefined;
    } catch {
      config = undefined;
    }
    this.enabled = featureFlag?.value === 'true';
    this.paused = config?.paused ?? false;
  }

  private async saveConfig(): Promise<void> {
    const value = JSON.stringify({ paused: this.paused });
    await this.db
      .insert(appSettings)
      .values({ key: STATE_KEY, value })
      .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
  }

  private async emitProgress(): Promise<void> {
    if (!this.gateway) return;
    const totals = await this.db.execute(sql`
      select status, embed_status as "embedStatus", count(*)::integer as count
      from content_index_state group by status, embed_status
    `);
    this.gateway.emitProgress({ enabled: this.enabled, paused: this.paused, statuses: totals.rows });
  }
}
