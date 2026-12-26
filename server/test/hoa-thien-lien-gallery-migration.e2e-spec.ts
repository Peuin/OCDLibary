import { randomUUID } from 'crypto';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

import { Client } from 'pg';

import { createPostgresClientConfig } from '../src/db/postgres-connection-config';
import { installPostgresExtensions } from '../src/scripts/postgres-extensions';

const MIGRATIONS_FOLDER = join(process.cwd(), 'src', 'db', 'migrations');
const TARGET_MIGRATION = '0116_hoa_thien_lien_common_fields.sql';
const LEGACY_COLUMNS = ['name', 'years', 'feast_day', 'biography', 'quote_title', 'quote', 'quote_source'];

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`;
}

function migrationStatements(fileName: string): string[] {
  return readFileSync(join(MIGRATIONS_FOLDER, fileName), 'utf8')
    .split('--> statement-breakpoint')
    .map((statement) => statement.trim())
    .filter(Boolean);
}

async function applyMigration(client: Client, fileName: string, repeatGalleryUpdate = false): Promise<void> {
  for (const statement of migrationStatements(fileName)) {
    await client.query(statement);
    if (repeatGalleryUpdate && statement.startsWith('UPDATE "hoa_thien_lien_images"')) {
      await client.query(statement);
    }
  }
}

function databaseUrlFor(baseUrl: string, databaseName: string): string {
  const url = new URL(baseUrl);
  url.pathname = `/${databaseName}`;
  url.search = '';
  url.hash = '';
  return url.toString();
}

async function insertLegacyRow(
  client: Client,
  userId: number,
  row: {
    folder: string;
    fileHash: string;
    name: string;
    years: string;
    feastDay: string;
    biography: string;
    quoteTitle: string;
    quote: string;
    quoteSource: string;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO hoa_thien_lien_images (
      user_id, folder, original_file_name, stored_file_name, format, width, height, file_size, file_hash,
      name, years, feast_day, biography, quote_title, quote, quote_source
    ) VALUES ($1, $2, $3, $3, 'png', 10, 10, 100, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      userId,
      row.folder,
      `${row.fileHash}.png`,
      row.fileHash,
      row.name,
      row.years,
      row.feastDay,
      row.biography,
      row.quoteTitle,
      row.quote,
      row.quoteSource,
    ],
  );
}

describe('Hoa Thieng Lieng gallery fields migration (e2e)', { timeout: 90_000 }, () => {
  it('builds from scratch, backfills legacy rows once, and leaves only the three shared fields', async () => {
    const baseDatabaseUrl = process.env.DATABASE_URL;
    if (!baseDatabaseUrl) throw new Error('DATABASE_URL is required');

    const databaseName = `bo_gal_mig_${randomUUID().replaceAll('-', '').slice(0, 12)}_e2e`;
    const adminUrl = databaseUrlFor(baseDatabaseUrl, 'postgres');
    const adminClient = new Client(createPostgresClientConfig(adminUrl));
    let targetClient: Client | undefined;

    await adminClient.connect();
    try {
      await adminClient.query(`CREATE DATABASE ${quoteIdentifier(databaseName)}`);
      targetClient = new Client(createPostgresClientConfig(databaseUrlFor(baseDatabaseUrl, databaseName)));
      await targetClient.connect();
      await installPostgresExtensions(targetClient);

      const migrationFiles = readdirSync(MIGRATIONS_FOLDER)
        .filter((fileName) => fileName.endsWith('.sql'))
        .sort();
      for (const fileName of migrationFiles.filter((fileName) => fileName < TARGET_MIGRATION)) {
        await applyMigration(targetClient, fileName);
      }

      const userResult = await targetClient.query<{ id: number }>(
        `INSERT INTO users (username, name, email, password_hash, active, is_superuser, is_default_password, provisioning_method)
         VALUES ('gallery-migration-test', 'Gallery Migration Test', 'gallery-migration-test@example.com', 'not-a-real-password-hash', true, true, false, 'local')
         RETURNING id`,
      );
      const userId = userResult.rows[0]!.id;
      await insertLegacyRow(targetClient, userId, {
        folder: 'hoa-thien-lien',
        fileHash: 'hash-full',
        name: 'Thánh Gioan của Thập Giá',
        years: '1542-1591',
        feastDay: '14/12',
        biography: 'Tiểu sử ngắn.',
        quoteTitle: 'Lời vàng',
        quote: 'Hãy yêu thương.',
        quoteSource: 'Nhật ký thiêng liêng',
      });
      await insertLegacyRow(targetClient, userId, {
        folder: 'hinh-anh',
        fileHash: 'hash-years-only',
        name: 'Ảnh chỉ có năm',
        years: '1900-1980',
        feastDay: '',
        biography: 'Chỉ có tiểu sử.',
        quoteTitle: '',
        quote: '',
        quoteSource: '',
      });
      await insertLegacyRow(targetClient, userId, {
        folder: 'hinh-anh',
        fileHash: 'hash-quote-only',
        name: 'Ảnh chỉ có trích',
        years: '',
        feastDay: '13/12',
        biography: '',
        quoteTitle: '',
        quote: 'Câu trích độc lập',
        quoteSource: 'Nguồn A',
      });
      await insertLegacyRow(targetClient, userId, {
        folder: 'hoa-thien-lien',
        fileHash: 'hash-empty-details',
        name: 'Ảnh trống chi tiết',
        years: '',
        feastDay: '',
        biography: '',
        quoteTitle: '',
        quote: '',
        quoteSource: '',
      });

      await applyMigration(targetClient, TARGET_MIGRATION, true);

      const rows = await targetClient.query<{ id: number; title: string; description: string; date: string | null }>(
        'SELECT id, title, description, date FROM hoa_thien_lien_images ORDER BY id',
      );
      expect(rows.rows).toEqual([
        {
          id: 1,
          title: 'Thánh Gioan của Thập Giá',
          description: 'Tiểu sử ngắn.\n\nLời vàng\nHãy yêu thương.\nNhật ký thiêng liêng',
          date: '14/12 · 1542-1591',
        },
        { id: 2, title: 'Ảnh chỉ có năm', description: 'Chỉ có tiểu sử.', date: '1900-1980' },
        { id: 3, title: 'Ảnh chỉ có trích', description: 'Câu trích độc lập\nNguồn A', date: '13/12' },
        { id: 4, title: 'Ảnh trống chi tiết', description: '', date: null },
      ]);

      const columns = await targetClient.query<{ column_name: string; character_maximum_length: number | null; is_nullable: string }>(
        `SELECT column_name, character_maximum_length, is_nullable
         FROM information_schema.columns
         WHERE table_name = 'hoa_thien_lien_images'`,
      );
      const columnNames = columns.rows.map((row) => row.column_name);
      for (const legacyColumn of LEGACY_COLUMNS) {
        expect(columnNames).not.toContain(legacyColumn);
      }
      const byName = new Map(columns.rows.map((row) => [row.column_name, row]));
      expect(byName.get('title')).toMatchObject({ character_maximum_length: 200, is_nullable: 'NO' });
      expect(byName.get('description')).toMatchObject({ character_maximum_length: 3000, is_nullable: 'NO' });
      expect(byName.get('date')).toMatchObject({ character_maximum_length: 200, is_nullable: 'YES' });
    } finally {
      await targetClient?.end();
      await adminClient.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(databaseName)} WITH (FORCE)`);
      await adminClient.end();
    }
  });
});
