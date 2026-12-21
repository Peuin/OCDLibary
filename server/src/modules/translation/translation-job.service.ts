import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { and, eq, inArray, ne, or } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { join } from 'node:path';
import { stat } from 'node:fs/promises';
import { storageConfig } from '../../config/config';
import { DB } from '../../db';
import * as schema from '../../db/schema';
import { bookTranslationJobs as jobs, type TranslationJob } from '../../db/schema';
import { BookService } from '../book/book.service';
import type { RequestUser } from '../../common/types/request-user';
import { TranslationAdminService } from './translation-admin.service';
import { EpubTranslatorService } from './epub-translator.service';

function view(j: TranslationJob, stale = false) {
  return {
    id: j.id,
    bookFileId: j.bookFileId,
    targetLang: j.targetLang,
    providerId: j.providerId,
    status: j.status,
    totalSegments: j.totalSegments,
    doneSegments: j.doneSegments,
    errorCode: j.errorCode,
    lastError: j.lastError,
    sizeBytes: j.sizeBytes,
    origin: j.origin,
    updatedAt: j.updatedAt,
    stale,
  };
}
@Injectable()
export class TranslationJobService {
  readonly root: string;
  constructor(
    @Inject(DB) private readonly db: NodePgDatabase<typeof schema>,
    private readonly books: BookService,
    private readonly admin: TranslationAdminService,
    private readonly epub: EpubTranslatorService,
    @Inject(storageConfig.KEY) storage: ConfigType<typeof storageConfig>,
  ) {
    this.root = join(storage.appDataPath, '.translation-cache');
  }
  path(j: TranslationJob) {
    if (!/^[a-z]{2,3}$/.test(j.targetLang) || !/^[a-f0-9]{1,64}$/i.test(j.sourceKey)) throw new BadRequestException('Invalid cache key');
    return join(this.root, String(j.bookFileId), `${j.targetLang}-${j.sourceKey}.epub`);
  }
  private async access(bookId: number, fileId: number, user: RequestUser) {
    const file = await this.books.verifyFileAccess(fileId, user);
    if (file.bookId !== bookId) throw new NotFoundException();
    return file;
  }
  async list(bookId: number, fileId: number, user: RequestUser) {
    const file = await this.access(bookId, fileId, user);
    const rows = await this.db.select().from(jobs).where(eq(jobs.bookFileId, fileId)).orderBy(jobs.id);
    // Old artifacts stay visible so the reader can offer "dịch lại"; download still requires the current hash.
    return rows.map((job) => view(job, !file.fileHash || job.sourceKey !== file.fileHash));
  }
  async estimate(bookId: number, fileId: number, user: RequestUser, targetLang: string) {
    const file = await this.access(bookId, fileId, user);
    this.requireIndexedEpub(file);
    const { totalSegments, totalCharacters } = await this.epub.estimate(file.absolutePath);
    return { targetLang, totalSegments, totalCharacters };
  }
  private requireIndexedEpub(file: { role?: string | null; format?: string | null; fileHash?: string | null }) {
    if (file.role !== 'content' || file.format?.toLowerCase() !== 'epub' || !file.fileHash)
      throw new BadRequestException('An indexed EPUB is required');
  }
  async create(bookId: number, fileId: number, user: RequestUser, targetLang: string) {
    const file = await this.access(bookId, fileId, user);
    this.requireIndexedEpub(file);
    const provider = await this.admin.resolve();
    const values = {
      sourceKey: file.fileHash,
      requestedByUserId: user.id,
      providerId: provider.id,
      status: 'pending',
      attemptCount: 0,
      doneSegments: 0,
      totalSegments: null,
      errorCode: null,
      lastError: null,
      sizeBytes: null,
      origin: 'manual',
    };
    const key = and(eq(jobs.bookFileId, fileId), eq(jobs.targetLang, targetLang));
    return this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(jobs)
        .values({ bookFileId: fileId, targetLang, ...values })
        .onConflictDoUpdate({
          target: [jobs.bookFileId, jobs.targetLang],
          set: values,
          setWhere: or(ne(jobs.sourceKey, file.fileHash!), inArray(jobs.status, ['failed', 'cancelled'])),
        })
        .returning();
      if (created) return view(created);
      const [existing] = await tx.select().from(jobs).where(key);
      if (existing.status === 'ready') {
        const artifact = await stat(this.path(existing)).catch((e: NodeJS.ErrnoException) => {
          if (e.code !== 'ENOENT') throw e;
          return null;
        });
        if (!artifact?.isFile()) {
          const [reset] = await tx.update(jobs).set(values).where(key).returning();
          return view(reset);
        }
      }
      return view(existing);
    });
  }
  async remove(bookId: number, fileId: number, id: number, user: RequestUser) {
    await this.access(bookId, fileId, user);
    await this.db.transaction(async (tx) => {
      const key = and(eq(jobs.id, id), eq(jobs.bookFileId, fileId));
      const [job] = await tx.select().from(jobs).where(key).for('update');
      if (!job) throw new NotFoundException();
      if (!user.isSuperuser && job.requestedByUserId !== user.id) throw new ForbiddenException();
      if (['pending', 'processing'].includes(job.status)) await tx.update(jobs).set({ status: 'cancelled' }).where(key);
      else await tx.delete(jobs).where(key);
    });
  }
  async download(bookId: number, fileId: number, id: number, user: RequestUser) {
    const file = await this.access(bookId, fileId, user);
    if (!file.fileHash) throw new NotFoundException();
    const [row] = await this.db
      .select()
      .from(jobs)
      .where(and(eq(jobs.id, id), eq(jobs.bookFileId, fileId), eq(jobs.sourceKey, file.fileHash), eq(jobs.status, 'ready')));
    if (!row) throw new NotFoundException();
    const path = this.path(row);
    const size = await stat(path).catch(() => null);
    if (!size?.isFile()) throw new NotFoundException();
    return { path, size: size.size };
  }
}
