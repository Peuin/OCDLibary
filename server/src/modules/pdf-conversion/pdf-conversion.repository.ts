import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import { bookFiles, pdfConversionState, type PdfConversionRow } from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

export const MAX_ATTEMPTS = 3;

export interface ClaimedConversion {
  fileId: number;
  sourceKey: string;
  attemptCount: number;
}

type Outcome = Partial<Pick<PdfConversionRow, 'status' | 'sourceKey' | 'attemptCount' | 'errorCode' | 'lastError' | 'sizeBytes'>>;

@Injectable()
export class PdfConversionRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async find(fileId: number): Promise<PdfConversionRow | null> {
    const [row] = await this.db.select().from(pdfConversionState).where(eq(pdfConversionState.bookFileId, fileId)).limit(1);
    return row ?? null;
  }

  findMany(fileIds: number[]) {
    return this.db
      .select({
        fileId: pdfConversionState.bookFileId,
        status: pdfConversionState.status,
        sourceKey: pdfConversionState.sourceKey,
      })
      .from(pdfConversionState)
      .where(inArray(pdfConversionState.bookFileId, fileIds));
  }

  async findSource(fileId: number) {
    const [file] = await this.db
      .select({
        absolutePath: bookFiles.absolutePath,
        format: bookFiles.format,
        fileHash: bookFiles.fileHash,
        sizeBytes: bookFiles.sizeBytes,
        mtime: bookFiles.mtime,
      })
      .from(bookFiles)
      .where(eq(bookFiles.id, fileId))
      .limit(1);
    return file ?? null;
  }

  async enqueue(fileId: number, sourceKey: string, userId: number): Promise<void> {
    const reset = {
      status: 'pending',
      sourceKey,
      attemptCount: 0,
      errorCode: null,
      lastError: null,
      sizeBytes: null,
      requestedByUserId: userId,
      updatedAt: new Date(),
    };
    await this.db
      .insert(pdfConversionState)
      .values({ bookFileId: fileId, ...reset })
      .onConflictDoUpdate({ target: pdfConversionState.bookFileId, set: reset });
  }

  async claimNext(): Promise<ClaimedConversion | null> {
    const result = await this.db.execute<{ fileId: number; sourceKey: string; attemptCount: number }>(sql`
      update pdf_conversion_state
      set status = 'processing', attempt_count = attempt_count + 1, updated_at = now()
      where book_file_id = (
        select book_file_id from pdf_conversion_state
        where status = 'pending' and attempt_count < ${MAX_ATTEMPTS}
        order by updated_at, book_file_id
        for update skip locked limit 1
      )
      returning book_file_id as "fileId", source_key as "sourceKey", attempt_count as "attemptCount"
    `);
    return result.rows[0] ?? null;
  }

  /** Ignored when the job was re-queued while it ran: the newer request owns the row. */
  async settle(job: ClaimedConversion, outcome: Outcome): Promise<void> {
    await this.db
      .update(pdfConversionState)
      .set({ ...outcome, updatedAt: new Date() })
      .where(
        and(
          eq(pdfConversionState.bookFileId, job.fileId),
          eq(pdfConversionState.status, 'processing'),
          eq(pdfConversionState.sourceKey, job.sourceKey),
        ),
      );
  }

  /** A job that was running when the process died has used its attempt; past the limit it stops. */
  async recoverInterrupted(): Promise<void> {
    await this.db.execute(sql`
      update pdf_conversion_state
      set status = case when attempt_count >= ${MAX_ATTEMPTS} then 'failed' else 'pending' end,
          error_code = case when attempt_count >= ${MAX_ATTEMPTS} then 'conversion_failed' else error_code end,
          updated_at = now()
      where status = 'processing'
    `);
  }
}
