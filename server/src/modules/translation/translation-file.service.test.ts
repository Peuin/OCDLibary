import { describe, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { utimes } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { TranslationFileService } from './translation-file.service';
import { Permission } from '@bookorbit/types';

describe('TranslationFileService', () => {
  it('returns shared book attachments only after current book access is verified', async () => {
    const row = {
      id: '59f3c8e1-60bd-4ef9-8ff9-237ea6033c99',
      bookId: 8,
      uploadedBy: 7,
      language: 'vi',
      label: null,
      originalName: 'viet.pdf',
      format: 'pdf',
      sizeBytes: 10,
      sha256: 'a'.repeat(64),
      storageKey: '59f3c8e1-60bd-4ef9-8ff9-237ea6033c99.pdf',
      createdAt: new Date('2027-01-01T00:00:00Z'),
    };
    const books = { verifyBookAccess: vi.fn().mockResolvedValue(undefined) };
    const permission = { userHas: vi.fn((_user, p: Permission) => p === Permission.LibraryDownload) };
    const db = { select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn(() => ({ orderBy: vi.fn().mockResolvedValue([row]) })) })) })) };
    const settings = { getMaxUploadSizeMb: vi.fn().mockResolvedValue(200) };
    const service = new TranslationFileService(
      db as never,
      books as never,
      permission as never,
      settings as never,
      { appDataPath: '/data' } as never,
    );
    const result = await service.list(8, { id: 19, isSuperuser: false } as never);
    expect(books.verifyBookAccess).toHaveBeenCalledWith(8, expect.objectContaining({ id: 19 }));
    expect(result).toMatchObject({
      canUpload: false,
      maxBytes: 100 * 1024 * 1024,
      items: [{ canDownload: true, canDelete: false, format: 'pdf' }],
    });
    expect(result.items[0]).not.toHaveProperty('sha256');
    expect(result.items[0]).not.toHaveProperty('storageKey');
  });

  it.each([
    ['direct delete trigger', 'translation-files/8/59f3c8e1-60bd-4ef9-8ff9-237ea6033c99.pdf'],
    ['cascade delete trigger', 'translation-files/9/3b8097a4-1d53-438c-8179-3093e2e80592.epub'],
  ])('GC removes the book-scoped path for %s', async (_name, storageKey) => {
    const rootParent = await mkdtemp(join(tmpdir(), 'translation-gc-'));
    const root = join(rootParent, 'translation-files');
    const [, bookId, filename] = storageKey.split('/');
    await mkdir(join(root, bookId), { recursive: true });
    const filePath = join(root, bookId, filename);
    await writeFile(filePath, 'fixture');
    const queued = [{ id: 1, storageKey: `${bookId}/${filename}`, attempts: 0 }];
    const db = {
      select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ limit: () => Promise.resolve(queued) }) }) }) }),
      delete: () => ({ where: () => Promise.resolve(undefined) }),
    };
    const service = new TranslationFileService(
      db as never,
      { verifyBookAccess: vi.fn() } as never,
      { userHas: vi.fn() } as never,
      { getMaxUploadSizeMb: vi.fn() } as never,
      { appDataPath: rootParent } as never,
    );
    try {
      await service.collectGarbage();
      await expect(readFile(filePath)).rejects.toMatchObject({ code: 'ENOENT' });
    } finally {
      await rm(rootParent, { recursive: true, force: true });
    }
  });

  it('drops queued GC work when the translation storage parent is already missing', async () => {
    const rootParent = await mkdtemp(join(tmpdir(), 'translation-gc-missing-'));
    const queued = [{ id: 44, storageKey: '8/59f3c8e1-60bd-4ef9-8ff9-237ea6033c99.pdf', attempts: 0 }];
    const deleteWhere = vi.fn().mockResolvedValue(undefined);
    const updateWhere = vi.fn().mockResolvedValue(undefined);
    const db = {
      select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ limit: () => Promise.resolve(queued) }) }) }) }),
      delete: () => ({ where: deleteWhere }),
      update: () => ({ set: () => ({ where: updateWhere }) }),
    };
    const service = new TranslationFileService(db as never, {} as never, {} as never, {} as never, { appDataPath: rootParent } as never);
    try {
      await service.collectGarbage();
      expect(deleteWhere).toHaveBeenCalledOnce();
      expect(updateWhere).not.toHaveBeenCalled();
    } finally {
      await rm(rootParent, { recursive: true, force: true });
    }
  });

  it('migration trigger stores book_id with storage_key so direct and cascade deletes enqueue resolvable paths', async () => {
    const sql = await readFile(new URL('../../db/migrations/0118_translation_files.sql', import.meta.url), 'utf8');
    expect(sql).toContain("OLD.book_id::text || '/' || OLD.storage_key");
    expect(sql).toMatch(/AFTER DELETE ON book_translation_files/);
  });

  it('keeps a renamed file when the transaction reports an ambiguous post-rename commit and DB reconciliation finds the row', async () => {
    const appData = await mkdtemp(join(tmpdir(), 'translation-commit-'));
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const data = Buffer.from(await pdf.save());
    let inserted: Record<string, unknown> | undefined;
    let selectCount = 0;
    const row = () => ({ ...inserted, createdAt: new Date() });
    const db = {
      select: () => {
        const call = ++selectCount;
        const query = {
          from: () => query,
          innerJoin: () => query,
          where: () => query,
          limit: () => Promise.resolve(call === 1 ? [{ allowedFormats: [] }] : call === 2 ? [] : [row()]),
        };
        return query;
      },
      transaction: async (callback: (tx: unknown) => Promise<unknown>) => {
        await callback({
          insert: () => ({
            values: (values: Record<string, unknown>) => {
              inserted = values;
              return { returning: () => Promise.resolve([row()]) };
            },
          }),
        });
        throw new Error('connection lost after commit');
      },
    };
    const service = new TranslationFileService(
      db as never,
      { verifyBookAccess: vi.fn().mockResolvedValue(undefined) } as never,
      { userHas: vi.fn().mockReturnValue(true) } as never,
      { getMaxUploadSizeMb: vi.fn().mockResolvedValue(100) } as never,
      { appDataPath: appData } as never,
    );
    try {
      const result = await service.upload(8, { id: 2 } as never, 'translation.pdf', 'application/pdf', 'vi', undefined, Readable.from([data]));
      expect(result).toMatchObject({ bookId: 8, format: 'pdf' });
      await expect(readFile(join(appData, 'translation-files', '8', String(inserted?.storageKey)))).resolves.toEqual(data);
    } finally {
      await rm(appData, { recursive: true, force: true });
    }
  });

  it('sweeps stale orphan files and stages after 24 hours while preserving active uploads and DB references', async () => {
    const appData = await mkdtemp(join(tmpdir(), 'translation-orphan-'));
    const root = join(appData, 'translation-files');
    const bookDir = join(root, '8');
    await mkdir(bookDir, { recursive: true });
    const orphan = join(bookDir, 'a3fc82c4-c51a-4c03-9561-8d58f84ee439.pdf');
    const referenced = join(bookDir, 'b3fc82c4-c51a-4c03-9561-8d58f84ee439.pdf');
    const staleStage = join(bookDir, '.c3fc82c4-c51a-4c03-9561-8d58f84ee439.upload');
    const activeStage = join(bookDir, '.d3fc82c4-c51a-4c03-9561-8d58f84ee439.upload');
    await Promise.all([writeFile(orphan, 'orphan'), writeFile(referenced, 'live'), writeFile(staleStage, 'stale'), writeFile(activeStage, 'active')]);
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000);
    await Promise.all([utimes(orphan, old, old), utimes(referenced, old, old), utimes(staleStage, old, old), utimes(activeStage, old, old)]);
    const db = { select: () => ({ from: () => Promise.resolve([{ bookId: 8, storageKey: 'b3fc82c4-c51a-4c03-9561-8d58f84ee439.pdf' }]) }) };
    const service = new TranslationFileService(db as never, {} as never, {} as never, {} as never, { appDataPath: appData } as never);
    (service as unknown as { activeUploads: Set<string> }).activeUploads.add(activeStage);
    try {
      await service.collectOrphans();
      await expect(readFile(orphan)).rejects.toMatchObject({ code: 'ENOENT' });
      await expect(readFile(staleStage)).rejects.toMatchObject({ code: 'ENOENT' });
      await expect(readFile(referenced)).resolves.toEqual(Buffer.from('live'));
      await expect(readFile(activeStage)).resolves.toEqual(Buffer.from('active'));
    } finally {
      await rm(appData, { recursive: true, force: true });
    }
  });
});
