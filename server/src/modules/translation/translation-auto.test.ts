import { Permission } from '@bookorbit/types';
import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { bookTranslationJobs, translationAutoSettings } from '../../db/schema';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { vietnameseRatio, VIETNAMESE_RATIO } from './epub-translator.service';
import { TranslationAutoController } from './translation-auto.controller';
import { TranslationAutoRepository } from './translation-auto.repository';
import { isTargetLanguage, TranslationAutoService } from './translation-auto.service';

type File = { id: number; bookId: number; fileHash: string; absolutePath: string; language: string | null };
type Job = { bookFileId: number; targetLang: string; origin: string; status: string };

const actor = { id: 5, isSuperuser: false, permissions: [Permission.ReaderAiTranslate] };

function fake(files: File[], opts: { queueLimit?: number; vietnamesePaths?: string[] } = {}) {
  const row = {
    id: 1,
    enabled: true,
    targetLang: 'vi',
    runAsUserId: actor.id,
    queueLimit: opts.queueLimit ?? 3,
    cursorFileId: 0,
    enabledAt: null as Date | null,
    updatedAt: new Date(),
  };
  const jobs: Job[] = [];
  const db = {
    select: (fields?: Record<string, unknown>) => ({
      from: (table: unknown) => ({
        where: () => {
          if (table === translationAutoSettings) return Promise.resolve([row]);
          if (fields && 'n' in fields)
            return Promise.resolve([{ n: jobs.filter((j) => j.origin === 'auto' && ['pending', 'processing'].includes(j.status)).length }]);
          return Promise.resolve(jobs.filter((j) => j.targetLang === row.targetLang).map((j) => ({ id: j.bookFileId })));
        },
      }),
    }),
    insert: (table: unknown) => ({
      values: (values: (Job & Record<string, unknown>)[] | Record<string, unknown>) => ({
        onConflictDoNothing: () => {
          const inserted =
            Array.isArray(values) && table === bookTranslationJobs
              ? values.filter((v) => !jobs.some((j) => j.bookFileId === v.bookFileId && j.targetLang === v.targetLang))
              : [];
          inserted.forEach((v) => jobs.push({ ...v, status: 'pending' }));
          return Object.assign(Promise.resolve(), { returning: () => Promise.resolve(inserted.map((_, id) => ({ id }))) });
        },
      }),
    }),
    update: () => ({
      set: (values: Partial<typeof row>) => ({
        where: () => {
          Object.assign(row, values);
          return Object.assign(Promise.resolve(), { returning: () => Promise.resolve([row]) });
        },
      }),
    }),
    transaction: (fn: (tx: unknown) => Promise<unknown>) => fn(db),
  };
  const books = {
    listContentFilesAfter: vi.fn((o: { afterId: number; limit: number }) => Promise.resolve(files.filter((f) => f.id > o.afterId).slice(0, o.limit))),
    countContentFiles: vi.fn().mockResolvedValue(1234),
  };
  const admin = { current: vi.fn().mockResolvedValue({ id: 3 }) };
  const epub = { looksVietnamese: vi.fn((path: string) => Promise.resolve(opts.vietnamesePaths?.includes(path) ?? false)) };
  const auth = { findActingUser: vi.fn().mockResolvedValue(actor) };
  const service = new TranslationAutoService(
    new TranslationAutoRepository(db as never),
    books as never,
    admin as never,
    epub as never,
    auth as never,
  );
  return { service, row, jobs, books, admin, epub, auth };
}
const file = (id: number, language: string | null = 'en'): File => ({ id, bookId: id, fileHash: `h${id}`, absolutePath: `/b/${id}.epub`, language });

describe('auto translation enqueue', () => {
  it('advances the cursor only past files it handled and respects queueLimit', async () => {
    const f = fake(
      [1, 2, 3, 4, 5].map((id) => file(id)),
      { queueLimit: 2 },
    );
    await f.service.enqueue();
    expect(f.jobs.map((j) => j.bookFileId)).toEqual([1, 2]);
    expect(f.jobs.every((j) => j.origin === 'auto')).toBe(true);
    expect(f.row.cursorFileId).toBe(2);
    await f.service.enqueue();
    expect(f.jobs).toHaveLength(2);
    expect(f.books.listContentFilesAfter).toHaveBeenCalledTimes(1);
    f.jobs.forEach((j) => (j.status = 'ready'));
    await f.service.enqueue();
    expect(f.jobs.map((j) => j.bookFileId)).toEqual([1, 2, 3, 4]);
    expect(f.row.cursorFileId).toBe(4);
  });

  it('skips Vietnamese books by metadata and by sampling text when metadata is empty', async () => {
    const f = fake([file(1, 'vi-VN'), file(2, 'Tiếng Việt'), file(3, null), file(4, ''), file(5, 'English')], { vietnamesePaths: ['/b/3.epub'] });
    await f.service.enqueue();
    expect(f.jobs.map((j) => j.bookFileId)).toEqual([4, 5]);
    expect(f.epub.looksVietnamese).toHaveBeenCalledTimes(2);
    expect(f.row.cursorFileId).toBe(5);
  });

  it('does not create duplicate jobs when the scan runs again from the start', async () => {
    const f = fake([1, 2].map((id) => file(id)));
    await f.service.enqueue();
    f.jobs.forEach((j) => (j.status = 'ready'));
    f.row.cursorFileId = 0;
    await f.service.enqueue();
    expect(f.jobs).toHaveLength(2);
    expect(f.row.cursorFileId).toBe(2);
  });

  it('does nothing when disabled, without a run-as account, or without a default provider', async () => {
    const off = fake([file(1)]);
    off.row.enabled = false;
    await off.service.enqueue();
    const noUser = fake([file(1)]);
    noUser.row.runAsUserId = null as never;
    await noUser.service.enqueue();
    const noProvider = fake([file(1)]);
    noProvider.admin.current.mockResolvedValue(undefined);
    await noProvider.service.enqueue();
    for (const f of [off, noUser, noProvider]) expect(f.books.listContentFilesAfter).not.toHaveBeenCalled();
  });

  it('scopes the scan to the run-as account', async () => {
    const f = fake([file(1)]);
    await f.service.enqueue();
    expect(f.books.listContentFilesAfter).toHaveBeenCalledWith(expect.objectContaining({ afterId: 0, format: 'epub', limit: 50 }), actor);
  });
});

describe('auto translation settings', () => {
  it('rejects a run-as account without translation permission', async () => {
    const f = fake([]);
    f.auth.findActingUser.mockResolvedValue({ id: 9, isSuperuser: false, permissions: [] });
    await expect(f.service.update({ runAsUserId: 9 })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('stamps enabledAt when turned on for the first time', async () => {
    const f = fake([]);
    f.row.enabled = false;
    const result = await f.service.update({ enabled: true });
    expect(result.enabled).toBe(true);
    expect(result.enabledAt).not.toBeNull();
  });

  it('backfill clears enabledAt and the cursor and returns a count estimate', async () => {
    const f = fake([]);
    f.row.enabledAt = new Date();
    f.row.cursorFileId = 77;
    expect(await f.service.backfill()).toEqual({ estimatedFiles: 1234 });
    expect(f.row).toMatchObject({ enabledAt: null, cursorFileId: 0 });
    expect(f.books.countContentFiles).toHaveBeenCalledWith({ createdAfter: null, format: 'epub' }, actor);
  });

  it('estimates the backfill without touching the cursor', async () => {
    const f = fake([]);
    f.row.cursorFileId = 77;
    expect(await f.service.estimateBackfill()).toEqual({ estimatedFiles: 1234 });
    expect(f.row.cursorFileId).toBe(77);
  });

  it('refuses to backfill without a run-as account', async () => {
    const f = fake([]);
    f.row.runAsUserId = null as never;
    await expect(f.service.backfill()).rejects.toBeInstanceOf(BadRequestException);
  });

  it('is guarded by ManageAppSettings', () => {
    expect(Reflect.getMetadata(PERMISSION_KEY, TranslationAutoController)).toBe(Permission.ManageAppSettings);
  });
});

describe('language detection', () => {
  it.each([
    ['vi', true],
    ['VI-vn', true],
    ['vie', true],
    ['Vietnamese', true],
    ['tiếng việt', true],
    ['en', false],
    ['', false],
    [null, false],
  ])('isTargetLanguage(%s, vi) is %s', (language, expected) => {
    expect(isTargetLanguage(language, 'vi')).toBe(expected);
  });

  const vietnamese =
    'Buổi sáng hôm ấy trời mưa nhẹ, con đường làng ướt đẫm và những hàng tre nghiêng mình theo gió. Ông lão chậm rãi bước ra hiên nhà, nhìn về phía cánh đồng lúa đang trổ bông. Ông nhớ lại những ngày còn trẻ, khi cả xóm cùng nhau gặt lúa, tiếng cười nói vang khắp nơi. Giờ đây con cháu đã lên thành phố, căn nhà chỉ còn lại tiếng đồng hồ tích tắc và mùi trà nóng.';
  const english =
    'The morning was quiet and grey, and the road through the village was wet from the night rain. An old man stepped onto the porch and looked across the fields, remembering the harvests of his youth, when the whole street worked together and laughter carried over the water. Now the house was empty except for the ticking clock and the smell of tea.';
  const french =
    'Le matin était calme et gris, et la route du village était mouillée par la pluie de la nuit. Un vieil homme s’avança sur le perron et regarda les champs, se rappelant les moissons de sa jeunesse, quand toute la rue travaillait ensemble et que les rires résonnaient au-dessus de l’eau. Désormais la maison était vide, à part l’horloge et l’odeur du thé.';

  it('separates Vietnamese text from English and French', () => {
    expect(vietnameseRatio(vietnamese)).toBeGreaterThan(VIETNAMESE_RATIO * 3);
    expect(vietnameseRatio(english)).toBeLessThan(VIETNAMESE_RATIO);
    expect(vietnameseRatio(french)).toBeLessThan(VIETNAMESE_RATIO);
  });

  it('refuses to guess on very short samples', () => {
    expect(vietnameseRatio('Xin chào')).toBe(0);
  });
});
