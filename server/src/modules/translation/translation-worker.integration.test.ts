import { randomUUID } from 'node:crypto';
import { readFile, writeFile, mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq } from 'drizzle-orm';
import { Permission } from '@bookorbit/types';
import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
import * as schema from '../../db/schema';
import type { RequestUser } from '../../common/types/request-user';
import { TranslationAdminService } from './translation-admin.service';
import { TranslationJobService } from './translation-job.service';
import { TranslationJobWorker } from './translation-job.worker';
import { TranslationService } from './translation.service';
import type { EpubTranslatorService } from './epub-translator.service';
import type { BookService } from '../book/book.service';
import type { AuthService } from '../auth/auth.service';

// Opt-in native PostgreSQL suite. Only connect over an explicitly supplied local socket;
// create a unique test database and never use the application's DATABASE_URL.
const socket = process.env.TRANSLATION_TEST_PG_SOCKET;
describe.skipIf(!socket)('translation queue on PostgreSQL', () => {
  const name = `translation_test_${randomUUID().replaceAll('-', '')}`;
  const config = { host: socket, port: Number(process.env.TRANSLATION_TEST_PG_PORT ?? 5432), user: 'postgres' };
  let pool: Pool,
    control: Pool,
    created = false,
    root: string;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let admin: TranslationAdminService, service: TranslationJobService, worker: TranslationJobWorker;
  const actor = { id: 1, permissions: [Permission.ReaderAiTranslate] } as RequestUser;
  const file = { id: 2, bookId: 3, role: 'content', format: 'epub', fileHash: 'a'.repeat(32), absolutePath: '/mock/book.epub' };
  const books = { verifyFileAccess: vi.fn(() => Promise.resolve(file)) } as unknown as BookService;
  const auth = { findActingUser: vi.fn(() => Promise.resolve(actor)) } as unknown as AuthService;
  const write = vi.fn<EpubTranslatorService['write']>();
  const provider = { translate: vi.fn((_p, texts: string[]) => Promise.resolve(texts.map((t) => t.toUpperCase()))) };
  beforeAll(async () => {
    if (!socket?.startsWith('/')) throw new Error('A local PostgreSQL socket directory is required');
    control = new Pool({ ...config, database: 'postgres' });
    await control.query(`CREATE DATABASE "${name}"`);
    created = true;
    pool = new Pool({ ...config, database: name });
    db = drizzle(pool, { schema });
    await pool.query(
      'CREATE TABLE users (id integer PRIMARY KEY); CREATE TABLE book_files (id integer PRIMARY KEY); INSERT INTO users VALUES (1); INSERT INTO book_files VALUES (2)',
    );
    for (const migration of [
      '0110_reader_translation.sql',
      '0111_translation_provider_ondelete_set_null.sql',
      '0112_libretranslate_auto_translation.sql',
    ])
      await pool.query(await readFile(join(__dirname, `../../db/migrations/${migration}`), 'utf8'));
    root = await mkdtemp(join(tmpdir(), 'forge-translation-worker-'));
    admin = new TranslationAdminService(db, provider as never);
    await admin.create({ name: 'fixture', baseUrl: 'https://example.invalid/v1', model: 'fixture', isDefault: true });
    service = new TranslationJobService(db, books, admin, { estimate: vi.fn() } as never, { appDataPath: root } as never);
    worker = new TranslationJobWorker(db, service, admin, { write } as never, auth, books, { enqueue: () => Promise.resolve() } as never);
  });
  afterAll(async () => {
    await pool?.end();
    if (created) await control.query(`DROP DATABASE "${name}"`);
    await control?.end();
    if (root) await rm(root, { recursive: true, force: true });
  });
  it('shares batch cache, enforces preference isolation and returns the same job for concurrent requests', async () => {
    const s = new TranslationService(db, books, admin, provider as never, { increment: () => ({ isBlocked: false }) } as never);
    const dto = { bookFileId: 2, targetLang: 'vi', segments: [{ id: 's', text: 'one' }] };
    expect((await s.translateBatch(actor, dto)).segments[0].cached).toBe(false);
    expect((await s.translateBatch(actor, dto, await admin.resolve())).segments[0].cached).toBe(true);
    expect(provider.translate).toHaveBeenCalledTimes(1);
    await s.save(1, { layout: 'tabs' });
    expect((await s.preferences(9)).layout).toBe('split');
    const [a, b] = await Promise.all([service.create(3, 2, actor, 'vi'), service.create(3, 2, actor, 'vi')]);
    expect(a.id).toBe(b.id);
  });
  it('recovers a crashed attempt, publishes once, gates deletion and cleans orphan files', async () => {
    const j = await service.create(3, 2, actor, 'vi');
    await db.update(schema.bookTranslationJobs).set({ status: 'processing', attemptCount: 1 }).where(eq(schema.bookTranslationJobs.id, j.id));
    write.mockImplementationOnce(async (_source, temp, _j, _u, _p, progress) => {
      await progress(2);
      await writeFile(temp, 'fixture');
      return 2;
    });
    await worker.runOnce();
    const [state] = await db.select().from(schema.bookTranslationJobs).where(eq(schema.bookTranslationJobs.id, j.id));
    expect(state).toMatchObject({ status: 'ready', doneSegments: 2, totalSegments: 2, attemptCount: 2, sizeBytes: 7 });
    const output = await service.download(3, 2, j.id, actor);
    expect(await readFile(output.path, 'utf8')).toBe('fixture');
    await expect(service.remove(3, 2, j.id, { ...actor, id: 9 })).rejects.toMatchObject({ status: 403 });
    await service.remove(3, 2, j.id, actor);
    await worker.cleanup();
    await expect(stat(output.path)).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('cannot publish a cancelled section and stops interrupted jobs at MAX_ATTEMPTS', async () => {
    const j = await service.create(3, 2, actor, 'fr');
    write.mockImplementationOnce(async (_s, temp, _j, _u, _p, progress) => {
      await writeFile(temp, 'partial');
      await service.remove(3, 2, j.id, actor);
      await progress(1);
      return 1;
    });
    await worker.runOnce();
    expect((await service.list(3, 2, actor)).find((r) => r.id === j.id)?.status).toBe('cancelled');
    await expect(service.download(3, 2, j.id, actor)).rejects.toMatchObject({ status: 404 });
    await db.update(schema.bookTranslationJobs).set({ status: 'processing', attemptCount: 3 }).where(eq(schema.bookTranslationJobs.id, j.id));
    await worker.runOnce();
    expect((await service.list(3, 2, actor)).find((r) => r.id === j.id)).toMatchObject({ status: 'failed', errorCode: 'interrupted' });
  });
  it('does not let a second worker recover a job that is still executing', async () => {
    const j = await service.create(3, 2, actor, 'de');
    const entered = Promise.withResolvers<void>(),
      release = Promise.withResolvers<void>();
    write.mockImplementationOnce(async (_s, temp) => {
      entered.resolve();
      await release.promise;
      await writeFile(temp, 'ok');
      return 1;
    });
    const other = new TranslationJobWorker(db, service, admin, { write } as never, auth, books, { enqueue: () => Promise.resolve() } as never);
    const task = worker.runOnce();
    try {
      await entered.promise;
      await other.runOnce();
      const [state] = await db.select().from(schema.bookTranslationJobs).where(eq(schema.bookTranslationJobs.id, j.id));
      expect(state).toMatchObject({ status: 'processing', attemptCount: 1 });
    } finally {
      release.resolve();
      await task;
    }
    expect((await service.list(3, 2, actor)).find((row) => row.id === j.id)?.status).toBe('ready');
  });
});
