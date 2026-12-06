import { sql } from 'drizzle-orm';
import { bigint, check, index, integer, pgTable, smallint, text, timestamp, varchar } from 'drizzle-orm/pg-core';

import { users } from './auth';
import { bookFiles } from './books';

export const pdfConversionState = pgTable(
  'pdf_conversion_state',
  {
    bookFileId: integer('book_file_id')
      .primaryKey()
      .references(() => bookFiles.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    sourceKey: varchar('source_key', { length: 64 }).notNull(),
    attemptCount: smallint('attempt_count').notNull().default(0),
    errorCode: varchar('error_code', { length: 40 }),
    lastError: text('last_error'),
    sizeBytes: bigint('size_bytes', { mode: 'number' }),
    requestedByUserId: integer('requested_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('pdf_conversion_status_chk', sql`${t.status} in ('pending','processing','ready','failed')`),
    index('pdf_conversion_status_idx').on(t.status, t.updatedAt),
    index('pdf_conversion_requested_by_idx').on(t.requestedByUserId),
  ],
);

export type PdfConversionRow = typeof pdfConversionState.$inferSelect;
