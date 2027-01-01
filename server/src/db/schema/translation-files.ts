import { sql } from 'drizzle-orm';
import { bigint, check, index, integer, pgTable, serial, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { books } from './books';
import { users } from './auth';

export const bookTranslationFiles = pgTable(
  'book_translation_files',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    bookId: integer('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    uploadedBy: integer('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
    language: varchar('language', { length: 35 }).notNull(),
    label: varchar('label', { length: 160 }),
    originalName: varchar('original_name', { length: 255 }).notNull(),
    format: varchar('format', { length: 4 }).notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    sha256: varchar('sha256', { length: 64 }).notNull(),
    storageKey: varchar('storage_key', { length: 80 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('book_translation_files_storage_key_uidx').on(t.storageKey),
    uniqueIndex('book_translation_files_book_sha256_uidx').on(t.bookId, t.sha256),
    index('book_translation_files_book_language_created_idx').on(t.bookId, t.language, t.createdAt),
    check('book_translation_files_format_chk', sql`${t.format} in ('epub','pdf')`),
    check('book_translation_files_size_chk', sql`${t.sizeBytes} > 0`),
  ],
);

export const translationFileGc = pgTable(
  'translation_file_gc',
  {
    id: serial('id').primaryKey(),
    storageKey: varchar('storage_key', { length: 80 }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    availableAt: timestamp('available_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('translation_file_gc_available_idx').on(t.availableAt, t.id)],
);
