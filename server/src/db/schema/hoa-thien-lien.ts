import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, serial, timestamp, uniqueIndex, varchar } from 'drizzle-orm/pg-core';
import type { HoaThienLienFolder, HoaThienLienImageFormat } from '@bookorbit/types';

import { users } from './auth';

export const hoaThienLienImages = pgTable(
  'hoa_thien_lien_images',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    folder: varchar('folder', { length: 20 }).$type<HoaThienLienFolder>().notNull().default('hoa-thien-lien'),
    originalFileName: varchar('original_file_name', { length: 500 }).notNull(),
    storedFileName: varchar('stored_file_name', { length: 100 }).notNull(),
    format: varchar('format', { length: 10 }).$type<HoaThienLienImageFormat>().notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    fileSize: integer('file_size').notNull(),
    fileHash: varchar('file_hash', { length: 64 }).notNull(),
    name: varchar('name', { length: 200 }).notNull().default(''),
    years: varchar('years', { length: 50 }).notNull().default(''),
    feastDay: varchar('feast_day', { length: 100 }).notNull().default(''),
    biography: varchar('biography', { length: 1000 }).notNull().default(''),
    quoteTitle: varchar('quote_title', { length: 120 }).notNull().default(''),
    quote: varchar('quote', { length: 1000 }).notNull().default(''),
    quoteSource: varchar('quote_source', { length: 120 }).notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('htl_user_folder_hash_uidx').on(t.userId, t.folder, t.fileHash),
    index('htl_user_id_idx').on(t.userId, t.id),
    index('htl_folder_id_idx').on(t.folder, t.id),
    check('hoa_thien_lien_images_folder_chk', sql`${t.folder} in ('hoa-thien-lien', 'hinh-anh')`),
    check('hoa_thien_lien_images_format_chk', sql`${t.format} in ('jpeg', 'png', 'webp', 'gif')`),
  ],
);

export type HoaThienLienImageRow = typeof hoaThienLienImages.$inferSelect;
export type NewHoaThienLienImage = typeof hoaThienLienImages.$inferInsert;
