import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../../db/db.module';
import * as schema from '../../../db/schema';
import type { IntroMediaExecutor, IntroMediaRow, IntroMediaSummary } from './intro-media.types';

type Db = NodePgDatabase<typeof schema>;

export interface IntroMediaRefPageRow {
  section: string;
  slot: string;
  revision: number;
  sections: unknown;
}

export interface IntroMediaPageState {
  revision: number;
  sections: unknown;
}

export interface IntroMediaAttachableRow {
  id: string;
  createdBy: number | null;
  attached: boolean;
}

export interface HoaThienLienSourceRow {
  id: number;
  userId: number;
  folder: string;
  storedFileName: string;
  format: string;
  fileSize: number;
}

function textArray(values: string[]) {
  return sql`ARRAY[${sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  )}]::text[]`;
}

function toMediaRow(row: Record<string, unknown>): IntroMediaRow {
  return {
    id: String(row.id),
    width: Number(row.width),
    height: Number(row.height),
    bytes: Number(row.bytes),
    sha256: String(row.sha256),
    createdBy: row.createdBy === null || row.createdBy === undefined ? null : Number(row.createdBy),
    createdAt: row.createdAt instanceof Date ? row.createdAt : new Date(String(row.createdAt)),
  };
}

@Injectable()
export class IntroMediaRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async createIfMissing(row: Omit<IntroMediaRow, 'createdAt'>, executor: IntroMediaExecutor = this.db): Promise<boolean> {
    const result = await executor.execute(sql`
      INSERT INTO intro_media (id, width, height, bytes, sha256, created_by)
      VALUES (${row.id}, ${row.width}, ${row.height}, ${row.bytes}, ${row.sha256}, ${row.createdBy})
      ON CONFLICT (id) DO NOTHING
    `);
    return Number((result as { rowCount?: number | null }).rowCount ?? 0) > 0;
  }

  async findById(id: string, executor: IntroMediaExecutor = this.db): Promise<IntroMediaRow | undefined> {
    const result = await executor.execute<Record<string, unknown>>(sql`
      SELECT id, width, height, bytes, sha256, created_by AS "createdBy", created_at AS "createdAt"
      FROM intro_media
      WHERE id::text = ${id}
      LIMIT 1
    `);
    const row = result.rows[0];
    return row ? toMediaRow(row) : undefined;
  }

  async listForActor(actorId: number, manifestIds: string[], page: number, size: number): Promise<IntroMediaSummary[]> {
    const result = await this.db.execute<Record<string, unknown>>(sql`
      SELECT m.id, m.width, m.height, m.bytes
      FROM intro_media m
      WHERE ${this.visibleToPickerSql(actorId, manifestIds)}
      ORDER BY m.created_at DESC, m.id DESC
      LIMIT ${size}
      OFFSET ${page * size}
    `);
    return result.rows.map((row) => ({ id: String(row.id), width: Number(row.width), height: Number(row.height), bytes: Number(row.bytes) }));
  }

  async countForActor(actorId: number, manifestIds: string[]): Promise<number> {
    const result = await this.db.execute<{ total: number | string }>(sql`
      SELECT count(*)::int AS total
      FROM intro_media m
      WHERE ${this.visibleToPickerSql(actorId, manifestIds)}
    `);
    return Number(result.rows[0]?.total ?? 0);
  }

  async findRefsWithPage(mediaId: string): Promise<IntroMediaRefPageRow[]> {
    const result = await this.db.execute<Record<string, unknown>>(sql`
      SELECT r.section, r.slot, p.revision, p.sections
      FROM intro_media_ref r
      INNER JOIN intro_page p ON p.id = r.page_id
      WHERE r.media_id::text = ${mediaId}
    `);
    return result.rows.map((row) => ({
      section: String(row.section),
      slot: String(row.slot),
      revision: Number(row.revision),
      sections: row.sections,
    }));
  }

  async getPageState(): Promise<IntroMediaPageState | undefined> {
    const result = await this.db.execute<Record<string, unknown>>(sql`
      SELECT revision, sections
      FROM intro_page
      WHERE id = 1
      LIMIT 1
    `);
    const row = result.rows[0];
    return row ? { revision: Number(row.revision), sections: row.sections } : undefined;
  }

  async hasRef(mediaId: string): Promise<boolean> {
    const result = await this.db.execute<{ found: boolean }>(sql`
      SELECT EXISTS (
        SELECT 1
        FROM intro_media_ref r
        WHERE r.media_id::text = ${mediaId}
      ) AS found
    `);
    return Boolean(result.rows[0]?.found);
  }

  async findAttachableRows(ids: string[], executor: IntroMediaExecutor, lock: boolean): Promise<IntroMediaAttachableRow[]> {
    if (ids.length === 0) return [];
    const result = await executor.execute<Record<string, unknown>>(sql`
      SELECT
        m.id,
        m.created_by AS "createdBy",
        EXISTS (
          SELECT 1
          FROM intro_media_ref r
          WHERE r.media_id::text = m.id::text
        ) AS attached
      FROM intro_media m
      WHERE m.id::text = ANY(${textArray(ids)})
      ORDER BY m.id
      ${lock ? sql`FOR UPDATE` : sql``}
    `);
    return result.rows.map((row) => ({
      id: String(row.id),
      createdBy: row.createdBy === null || row.createdBy === undefined ? null : Number(row.createdBy),
      attached: Boolean(row.attached),
    }));
  }

  async findHoaThienLienSource(sourceId: number): Promise<HoaThienLienSourceRow | undefined> {
    const result = await this.db.execute<Record<string, unknown>>(sql`
      SELECT id, user_id AS "userId", folder, stored_file_name AS "storedFileName", format, file_size AS "fileSize"
      FROM hoa_thien_lien_images
      WHERE id = ${sourceId}
      LIMIT 1
    `);
    const row = result.rows[0];
    if (!row) return undefined;
    return {
      id: Number(row.id),
      userId: Number(row.userId),
      folder: String(row.folder),
      storedFileName: String(row.storedFileName),
      format: String(row.format),
      fileSize: Number(row.fileSize),
    };
  }

  private visibleToPickerSql(actorId: number, manifestIds: string[]) {
    const manifestSql = manifestIds.length === 0 ? sql`false` : sql`m.id::text = ANY(${textArray(manifestIds)})`;
    const attachedSql = sql`EXISTS (
      SELECT 1
      FROM intro_media_ref r
      WHERE r.media_id::text = m.id::text
    )`;
    const ownStagingSql = sql`(m.created_by = ${actorId} AND NOT ${attachedSql})`;
    return sql`(${manifestSql} OR ${attachedSql} OR ${ownStagingSql})`;
  }
}
