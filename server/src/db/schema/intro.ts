import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, primaryKey, smallint, text, timestamp, unique, uuid, varchar } from 'drizzle-orm/pg-core';

import { users } from './auth';

export const introPage = pgTable(
  'intro_page',
  {
    id: smallint('id').primaryKey().default(1),
    revision: integer('revision').notNull().default(0),
    schemaVersion: integer('schema_version').notNull().default(1),
    sections: jsonb('sections').$type<Record<string, unknown>>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: integer('updated_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [check('intro_page_singleton_chk', sql`${t.id} = 1`), check('intro_page_revision_chk', sql`${t.revision} >= 0`)],
);

export const introCommunity = pgTable(
  'intro_community',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    pageId: smallint('page_id')
      .notNull()
      .default(1)
      .references(() => introPage.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    kind: varchar('kind', { length: 16 }).notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    tag: varchar('tag', { length: 160 }).notNull(),
    place: varchar('place', { length: 300 }).notNull(),
    body: text('body').notNull(),
    details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [
    unique('intro_community_page_position_uq').on(t.pageId, t.position),
    index('intro_community_kind_position_idx').on(t.pageId, t.kind, t.position),
    check('intro_community_position_chk', sql`${t.position} >= 0`),
    check('intro_community_kind_chk', sql`${t.kind} in ('nu', 'nam', 'dong-ba')`),
  ],
);

export const introMedia = pgTable(
  'intro_media',
  {
    id: uuid('id').primaryKey(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    bytes: integer('bytes').notNull(),
    sha256: varchar('sha256', { length: 64 }).notNull(),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('intro_media_created_at_idx').on(t.createdAt),
    check('intro_media_dimensions_chk', sql`${t.width} > 0 and ${t.height} > 0 and ${t.bytes} > 0`),
  ],
);

export const introMediaRef = pgTable(
  'intro_media_ref',
  {
    pageId: smallint('page_id')
      .notNull()
      .default(1)
      .references(() => introPage.id, { onDelete: 'cascade' }),
    section: varchar('section', { length: 16 }).notNull(),
    slot: varchar('slot', { length: 80 }).notNull(),
    mediaId: uuid('media_id')
      .notNull()
      .references(() => introMedia.id, { onDelete: 'restrict' }),
    alt: varchar('alt', { length: 250 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.pageId, t.section, t.slot] }), index('intro_media_ref_media_idx').on(t.mediaId)],
);
