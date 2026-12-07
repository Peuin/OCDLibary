import { randomUUID } from 'node:crypto';
import { mkdir, opendir, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { BadRequestException, ForbiddenException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { Permission } from '@bookorbit/types';
import { and, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DB } from '../../db';
import * as schema from '../../db/schema';
import { bookTranslationJobs as jobs, type TranslationJob } from '../../db/schema';
import { AuthService } from '../auth/auth.service';
import { BookService } from '../book/book.service';
import { TranslationAdminService } from './translation-admin.service';
import { EpubTranslatorService } from './epub-translator.service';
import { TranslationJobService } from './translation-job.service';
import { DrmProtectedError, ProviderRemovedError } from './translation.errors';

const MAX_ATTEMPTS = 3;
const CLEANUP_MS = 24 * 3600_000;
const running = (j: TranslationJob) =>
  and(eq(jobs.id, j.id), eq(jobs.status, 'processing'), eq(jobs.attemptCount, j.attemptCount), eq(jobs.sourceKey, j.sourceKey));
@Injectable()
export class TranslationJobWorker {
  private readonly logger = new Logger(TranslationJobWorker.name);
  private busy = false;
  constructor(
    @Inject(DB) private readonly db: NodePgDatabase<typeof schema>,
    private readonly service: TranslationJobService,
    private readonly admin: TranslationAdminService,
    private readonly epub: EpubTranslatorService,
    private readonly auth: AuthService,
    private readonly books: BookService,
  ) {}
  // The lock is released by Postgres even if the process dies. A new worker can recover immediately
  // without stealing a slow section from another instance. Job state uses independent short transactions.
  private async exclusive(fn: () => Promise<void>) {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.db.transaction(async (tx) => {
        const result = await tx.execute<{ locked: boolean }>(sql`select pg_try_advisory_xact_lock(174192, 121) as locked`);
        if (result.rows[0]?.locked) await fn();
      });
    } catch {
      this.logger.warn('[translation.worker] [fail] error="worker unavailable" - polling interrupted');
    } finally {
      this.busy = false;
    }
  }
  private async recoverInterrupted() {
    await this.db
      .update(jobs)
      .set({ status: 'failed', errorCode: 'interrupted' })
      .where(and(eq(jobs.status, 'processing'), gte(jobs.attemptCount, MAX_ATTEMPTS)));
    await this.db.update(jobs).set({ status: 'pending' }).where(eq(jobs.status, 'processing'));
  }
  @Interval(5000) runOnce() {
    return this.exclusive(async () => {
      if (!(await this.admin.current())) return;
      await this.recoverInterrupted();
      const job = await this.db.transaction(async (tx) => {
        const [next] = await tx
          .select({ id: jobs.id })
          .from(jobs)
          .where(and(eq(jobs.status, 'pending'), lt(jobs.attemptCount, MAX_ATTEMPTS)))
          .orderBy(jobs.updatedAt, jobs.id)
          .limit(1)
          .for('update', { skipLocked: true });
        if (!next) return;
        const [claimed] = await tx
          .update(jobs)
          .set({ status: 'processing', doneSegments: 0, attemptCount: sql`${jobs.attemptCount}+1` })
          .where(eq(jobs.id, next.id))
          .returning();
        return claimed;
      });
      if (job) await this.process(job);
    });
  }
  private async process(job: TranslationJob) {
    const start = Date.now();
    let temp: string | undefined;
    this.logger.log(`[translation.book_job] [start] jobId=${job.id} bookFileId=${job.bookFileId} - translating EPUB`);
    try {
      const user = job.requestedByUserId ? await this.auth.findActingUser(job.requestedByUserId) : null;
      if (!user || (!user.isSuperuser && !user.permissions.includes(Permission.ReaderAiTranslate))) throw new ForbiddenException();
      const source = await this.books.verifyFileAccess(job.bookFileId, user);
      if (source.fileHash !== job.sourceKey) throw new BadRequestException();
      if (!job.providerId) throw new ProviderRemovedError();
      const p = await this.admin.resolve(job.providerId);
      const path = this.service.path(job);
      await mkdir(dirname(path), { recursive: true });
      temp = `${path}.${randomUUID()}.part`;
      const done = await this.epub.write(source.absolutePath, temp, job, user, p, async (count, total) => {
        const current = await this.auth.findActingUser(user.id);
        if (!current || (!current.isSuperuser && !current.permissions.includes(Permission.ReaderAiTranslate))) throw new ForbiddenException();
        const verified = await this.books.verifyFileAccess(job.bookFileId, current);
        if (verified.fileHash !== job.sourceKey) throw new BadRequestException();
        const updated = await this.db.update(jobs).set({ doneSegments: count, totalSegments: total }).where(running(job)).returning({ id: jobs.id });
        if (!updated.length) throw new NotFoundException();
      });
      const size = (await stat(temp)).size;
      const artifact = temp;
      await this.db.transaction(async (tx) => {
        const [active] = await tx.select({ id: jobs.id }).from(jobs).where(running(job)).for('update');
        if (!active) throw new NotFoundException();
        await rename(artifact, path);
        await tx.update(jobs).set({ status: 'ready', totalSegments: done, doneSegments: done, sizeBytes: size, errorCode: null }).where(running(job));
      });
      this.logger.log(`[translation.book_job] [end] jobId=${job.id} durationMs=${Date.now() - start} segments=${done} - EPUB ready`);
    } catch (e) {
      const code =
        e instanceof DrmProtectedError
          ? 'DRM_PROTECTED'
          : e instanceof ProviderRemovedError
            ? 'PROVIDER_REMOVED'
            : e instanceof ForbiddenException || e instanceof NotFoundException
              ? 'access_revoked'
              : e instanceof BadRequestException
                ? 'invalid_epub'
                : 'translation_failed';
      await this.db
        .update(jobs)
        .set({ status: code === 'translation_failed' && job.attemptCount < MAX_ATTEMPTS ? 'pending' : 'failed', errorCode: code })
        .where(running(job));
      this.logger.warn(
        `[translation.book_job] [fail] jobId=${job.id} durationMs=${Date.now() - start} errorClass=${code} error="translation interrupted" - EPUB not published`,
      );
    } finally {
      if (temp) await rm(temp, { force: true });
    }
  }
  @Interval(CLEANUP_MS) cleanup() {
    return this.exclusive(async () => {
      const root = await opendir(this.service.root).catch((e: NodeJS.ErrnoException) => {
        if (e.code !== 'ENOENT') throw e;
        return null;
      });
      if (!root) return;
      for await (const dir of root) {
        if (!dir.isDirectory() || !/^\d+$/.test(dir.name)) continue;
        const rows = await this.db
          .select()
          .from(jobs)
          .where(and(eq(jobs.bookFileId, Number(dir.name)), inArray(jobs.status, ['processing', 'ready'])));
        const keep = new Set(rows.map((j) => basename(this.service.path(j))));
        const path = join(this.service.root, dir.name);
        for await (const entry of await opendir(path))
          if (entry.isFile() && !keep.has(entry.name) && /\.epub(?:\.[0-9a-f-]+\.part)?$/.test(entry.name)) await rm(join(path, entry.name));
      }
    });
  }
}
