import { sql } from 'drizzle-orm';
import { bigint, check, customType, index, integer, pgTable, primaryKey, smallint, text, timestamp, unique, varchar } from 'drizzle-orm/pg-core';

import { bookFiles, books } from './books';

const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });
const halfvec = customType<{ data: string }>({ dataType: () => 'halfvec(384)' });

export const contentIndexState = pgTable(
  'content_index_state',
  {
    bookFileId: integer('book_file_id')
      .primaryKey()
      .references(() => bookFiles.id, { onDelete: 'cascade' }),
    bookId: integer('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    libraryId: integer('library_id').notNull(),
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    embedStatus: varchar('embed_status', { length: 20 }).notNull().default('pending'),
    reason: varchar('reason', { length: 20 }).notNull().default('event_import'),
    fileHash: varchar('file_hash', { length: 32 }),
    extractorVersion: smallint('extractor_version').notNull().default(1),
    embedModel: varchar('embed_model', { length: 64 }),
    chunkCount: integer('chunk_count').notNull().default(0),
    embeddedCount: integer('embedded_count').notNull().default(0),
    attemptCount: integer('attempt_count').notNull().default(0),
    lastError: text('last_error'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('cis_status_chk', sql`${t.status} in ('pending','processing','indexed','failed','unsupported','skipped')`),
    check('cis_embed_status_chk', sql`${t.embedStatus} in ('pending','processing','indexed','failed','skipped')`),
    check('cis_reason_chk', sql`${t.reason} in ('event_import','scan','backfill','reindex','manual_retry')`),
    index('cis_status_idx').on(t.status, t.updatedAt),
    index('cis_embed_status_idx')
      .on(t.embedStatus, t.updatedAt)
      .where(sql`${t.status} = 'indexed'`),
  ],
);

export const bookContentChunks = pgTable(
  'book_content_chunks',
  {
    id: bigint('id', { mode: 'number' }).generatedAlwaysAsIdentity().primaryKey(),
    bookFileId: integer('book_file_id')
      .notNull()
      .references(() => bookFiles.id, { onDelete: 'cascade' }),
    bookId: integer('book_id').notNull(),
    libraryId: integer('library_id').notNull(),
    seq: integer('seq').notNull(),
    spineIndex: integer('spine_index'),
    charOffset: integer('char_offset'),
    pageIndex: integer('page_index'),
    charCount: integer('char_count').notNull(),
    text: text('text').notNull(),
    tsvFold: tsvector('tsv_fold').generatedAlwaysAs(sql`to_tsvector('simple', bookorbit_unaccent(lower(text)))`),
    tsvExact: tsvector('tsv_exact').generatedAlwaysAs(sql`to_tsvector('simple', lower(text))`),
  },
  (t) => [
    unique('bcc_file_seq_uq').on(t.bookFileId, t.seq),
    index('bcc_tsv_fold_gin').using('gin', t.tsvFold),
    index('bcc_tsv_exact_gin').using('gin', t.tsvExact),
    index('bcc_library_idx').on(t.libraryId),
  ],
);

export const bookContentEmbeddings = pgTable(
  'book_content_embeddings',
  {
    chunkId: bigint('chunk_id', { mode: 'number' })
      .notNull()
      .references(() => bookContentChunks.id, { onDelete: 'cascade' }),
    embedding: halfvec('embedding').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.chunkId] }),
    index('bce_hnsw')
      .using('hnsw', sql`${t.embedding} halfvec_cosine_ops`)
      .with({ m: 16, ef_construction: 64 }),
  ],
);
