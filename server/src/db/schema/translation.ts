import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  check,
  index,
  integer,
  pgTable,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import { bookFiles } from './books';

const updated = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdateFn(() => new Date());
export const translationProviders = pgTable(
  'translation_providers',
  {
    id: serial('id').primaryKey(),
    name: varchar('name', { length: 100 }).notNull(),
    type: varchar('type', { length: 30 }).notNull().default('openai-compatible'),
    baseUrl: varchar('base_url', { length: 500 }).notNull(),
    apiKey: varchar('api_key', { length: 500 }),
    model: varchar('model', { length: 200 }).notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    maxConcurrency: smallint('max_concurrency').notNull().default(2),
    minDelayMs: integer('min_delay_ms').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex('translation_single_default')
      .on(t.isDefault)
      .where(sql`${t.isDefault}`),
    check('translation_provider_type', sql`${t.type} in ('openai-compatible','libretranslate')`),
    check('translation_concurrency', sql`${t.maxConcurrency} between 1 and 8`),
    check('translation_provider_delay', sql`${t.minDelayMs} between 0 and 60000`),
  ],
);

export const translationSegments = pgTable(
  'translation_segments',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    sourceHash: varchar('source_hash', { length: 64 }).notNull(),
    sourceLang: varchar('source_lang', { length: 10 }),
    targetLang: varchar('target_lang', { length: 10 }).notNull(),
    // Keep paid cache rows when a provider is removed; orphan rows are never reused for another provider.
    providerId: integer('provider_id').references(() => translationProviders.id, { onDelete: 'set null' }),
    model: varchar('model', { length: 200 }).notNull(),
    translatedText: text('translated_text').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('translation_segments_cache').on(t.sourceHash, t.targetLang, t.providerId, t.model)],
);

export const translationUserPreferences = pgTable(
  'translation_user_preferences',
  {
    userId: integer('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    targetLang: varchar('target_lang', { length: 10 }).notNull().default('vi'),
    layout: varchar('layout', { length: 20 }).notNull().default('split'),
    syncScroll: boolean('sync_scroll').notNull().default(true),
  },
  (t) => [check('translation_layout', sql`${t.layout} in ('split','tabs','interleaved')`)],
);

export const bookTranslationJobs = pgTable(
  'book_translation_jobs',
  {
    id: serial('id').primaryKey(),
    bookFileId: integer('book_file_id')
      .notNull()
      .references(() => bookFiles.id, { onDelete: 'cascade' }),
    targetLang: varchar('target_lang', { length: 10 }).notNull(),
    providerId: integer('provider_id').references(() => translationProviders.id, { onDelete: 'set null' }),
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    sourceKey: varchar('source_key', { length: 64 }).notNull(),
    totalSegments: integer('total_segments'),
    doneSegments: integer('done_segments').notNull().default(0),
    attemptCount: smallint('attempt_count').notNull().default(0),
    errorCode: varchar('error_code', { length: 40 }),
    lastError: text('last_error'),
    sizeBytes: bigint('size_bytes', { mode: 'number' }),
    requestedByUserId: integer('requested_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    origin: varchar('origin', { length: 10 }).notNull().default('manual'),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex('translation_job_language').on(t.bookFileId, t.targetLang),
    index('translation_job_queue').on(t.status, t.origin, t.updatedAt),
    check('translation_job_state', sql`${t.status} in ('pending','processing','ready','failed','cancelled')`),
    check('translation_job_origin', sql`${t.origin} in ('manual','auto')`),
  ],
);

export const translationAutoSettings = pgTable(
  'translation_auto_settings',
  {
    id: smallint('id').primaryKey().default(1),
    enabled: boolean('enabled').notNull().default(false),
    targetLang: varchar('target_lang', { length: 10 }).notNull().default('vi'),
    runAsUserId: integer('run_as_user_id').references(() => users.id, { onDelete: 'set null' }),
    queueLimit: smallint('queue_limit').notNull().default(3),
    cursorFileId: integer('cursor_file_id').notNull().default(0),
    enabledAt: timestamp('enabled_at', { withTimezone: true }),
    updatedAt: updated(),
  },
  (t) => [check('translation_auto_singleton', sql`${t.id} = 1`), check('translation_auto_queue_limit', sql`${t.queueLimit} between 1 and 50`)],
);
export type TranslationProvider = typeof translationProviders.$inferSelect;
export type TranslationJob = typeof bookTranslationJobs.$inferSelect;
export type TranslationAutoSettingsRow = typeof translationAutoSettings.$inferSelect;
