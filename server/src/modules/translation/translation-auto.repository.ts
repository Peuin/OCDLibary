import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, inArray } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DB } from '../../db';
import * as schema from '../../db/schema';
import { bookTranslationJobs as jobs, translationAutoSettings as settings, type TranslationAutoSettingsRow } from '../../db/schema';

const SETTINGS_ID = 1;
type SettingsPatch = Partial<Omit<TranslationAutoSettingsRow, 'id'>>;
type NewJob = Pick<typeof jobs.$inferInsert, 'bookFileId' | 'targetLang' | 'sourceKey' | 'providerId' | 'requestedByUserId'>;

@Injectable()
export class TranslationAutoRepository {
  constructor(@Inject(DB) private readonly db: NodePgDatabase<typeof schema>) {}

  async settings(): Promise<TranslationAutoSettingsRow> {
    const [existing] = await this.db.select().from(settings).where(eq(settings.id, SETTINGS_ID));
    if (existing) return existing;
    await this.db.insert(settings).values({ id: SETTINGS_ID }).onConflictDoNothing();
    const [created] = await this.db.select().from(settings).where(eq(settings.id, SETTINGS_ID));
    return created;
  }

  async updateSettings(patch: SettingsPatch): Promise<TranslationAutoSettingsRow> {
    const [row] = await this.db
      .update(settings)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(settings.id, SETTINGS_ID))
      .returning();
    return row;
  }

  async countOutstandingAutoJobs(): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(jobs)
      .where(and(eq(jobs.origin, 'auto'), inArray(jobs.status, ['pending', 'processing'])));
    return Number(row?.n ?? 0);
  }

  async fileIdsWithJob(targetLang: string, fileIds: number[]): Promise<Set<number>> {
    if (!fileIds.length) return new Set();
    const rows = await this.db
      .select({ id: jobs.bookFileId })
      .from(jobs)
      .where(and(eq(jobs.targetLang, targetLang), inArray(jobs.bookFileId, fileIds)));
    return new Set(rows.map((r) => r.id));
  }

  /** Inserts the automatic jobs and moves the cursor together, so a crash never skips or repeats files. */
  queueAutoJobs(values: NewJob[], cursorFileId: number): Promise<number> {
    return this.db.transaction(async (tx) => {
      const inserted = values.length
        ? await tx
            .insert(jobs)
            .values(values.map((v) => ({ ...v, origin: 'auto' })))
            .onConflictDoNothing()
            .returning({ id: jobs.id })
        : [];
      await tx.update(settings).set({ cursorFileId }).where(eq(settings.id, SETTINGS_ID));
      return inserted.length;
    });
  }
}
