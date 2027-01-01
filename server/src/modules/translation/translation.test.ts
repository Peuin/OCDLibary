import { createHash } from 'node:crypto';
import { ForbiddenException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Permission } from '@bookorbit/types';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TranslationProvider } from '../../db/schema';
import type { RequestUser } from '../../common/types/request-user';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { OpenAiTranslationProvider } from './providers/openai-compatible-translation.provider';
import { LibreTranslateProvider } from './providers/libretranslate.provider';
import { ProviderGate } from './providers/provider-gate';
import { RetryableProviderError } from './providers/translation-engine';
import { TranslationEngineRegistry } from './providers/translation-engine.registry';
import { ProviderThrottledError } from './translation.errors';
import { TranslationService } from './translation.service';
import { TranslationJobService } from './translation-job.service';
import { TranslationAdminController } from './translation-admin.controller';
import { TranslationJobController } from './translation-job.controller';
import { TranslationController } from './translation.controller';
import { TranslationAdminService } from './translation-admin.service';

const p = {
  id: 2,
  type: 'openai-compatible',
  baseUrl: 'https://example.invalid/v1',
  model: 'test',
  maxConcurrency: 1,
  minDelayMs: 0,
} as TranslationProvider;
const engines = () => new TranslationEngineRegistry(new ProviderGate(), new OpenAiTranslationProvider(), new LibreTranslateProvider());
const user = { id: 23 } as RequestUser;
const items = (strings: string[]) => Response.json({ choices: [{ message: { content: JSON.stringify({ items: strings }) } }] });
describe('provider reliability', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  it('retries bad counts, then splits and preserves order', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(items([]))
      .mockResolvedValueOnce(items([]))
      .mockResolvedValueOnce(items(['A']))
      .mockResolvedValueOnce(items(['B']));
    vi.stubGlobal('fetch', fetch);
    const module = await Test.createTestingModule({ providers: [OpenAiTranslationProvider] }).compile();
    expect(await module.get(OpenAiTranslationProvider).translate(p, ['a', 'b'], 'vi')).toEqual(['A', 'B']);
    expect(fetch).toHaveBeenCalledTimes(4);
  });
  it.each([429, 503])('backs off and retries HTTP %i', async (status) => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status }))
        .mockResolvedValueOnce(items(['ok'])),
    );
    const result = engines().translate(p, ['a'], 'vi', { kind: 'job' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(await result).toEqual(['ok']);
  });
  it.each([
    [401, 'unauthorized'],
    [404, 'model_not_found'],
    [400, 'invalid_response'],
  ])('classifies HTTP %i as %s without exposing provider text', async (status, code) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('secret provider body', { status })));
    const error = await engines()
      .translate(p, ['a'], 'vi', { kind: 'interactive' })
      .catch((e) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(error.getResponse()).toMatchObject({ code });
    expect(JSON.stringify(error.getResponse())).not.toContain('secret');
  });
  it('classifies connection failures immediately and retries fetch aborts as timeouts', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    const connect = await engines()
      .translate(p, ['a'], 'vi', { kind: 'interactive' })
      .catch((e) => e);
    expect(connect.getResponse()).toMatchObject({ code: 'connect_failed' });
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('aborted', 'AbortError')));
    const timeout = engines()
      .translate(p, ['a'], 'vi', { kind: 'interactive' })
      .catch((e) => e);
    await vi.advanceTimersByTimeAsync(3000);
    expect((await timeout).getResponse()).toMatchObject({ code: 'timeout' });
  });
  it('turns exhausted backoff into ProviderThrottledError for jobs', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(new Response(null, { status: 429 })));
    vi.stubGlobal('fetch', fetch);
    const result = engines()
      .translate(p, ['a'], 'vi', { kind: 'job' })
      .catch((e) => e);
    await vi.advanceTimersByTimeAsync(1000 + 2000 + 4000 + 8000 + 16000);
    expect(await result).toBeInstanceOf(ProviderThrottledError);
    expect(fetch).toHaveBeenCalledTimes(6);
  });
  it('aborts a stalled body at 60 seconds as a retryable timeout', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn((_url, init) =>
        Promise.resolve({
          ok: true,
          json: () =>
            new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('timeout', 'AbortError')))),
        }),
      ),
    );
    const stalled = new OpenAiTranslationProvider().translate(p, ['a'], 'vi').catch((e) => e);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await stalled).toBeInstanceOf(RetryableProviderError);
  });
});
function fixture() {
  const rows = [{ hash: createHash('sha256').update('42:\0\0hello world').digest('hex'), text: 'cached' }];
  const cacheQuery = Object.assign(Promise.resolve(rows), { orderBy: () => Promise.resolve(rows) });
  const db = {
    select: vi.fn(() => ({ from: () => ({ where: () => cacheQuery }) })),
    insert: vi.fn(() => ({ values: () => ({ onConflictDoNothing: vi.fn().mockResolvedValue(undefined) }) })),
  };
  const books = { verifyFileAccess: vi.fn().mockResolvedValue({ bookId: 3 }) };
  const provider = { translate: vi.fn((_p, texts: string[]) => Promise.resolve(texts.map((t) => t.toUpperCase()))) };
  const admin = { resolve: vi.fn().mockResolvedValue(p) };
  const quota = { increment: vi.fn().mockResolvedValue({ isBlocked: false }) };
  return {
    service: new TranslationService(db as never, books as never, admin as never, provider as never, quota as never),
    db,
    books,
    admin,
    provider,
    quota,
  };
}
const dto = { bookFileId: 42, targetLang: 'vi', segments: ['hello  world', 'new', 'new'].map((text, i) => ({ id: String(i), text })) };
describe('reader translation', () => {
  it('checks access, reuses normalized cache entries, deduplicates misses and restores original IDs', async () => {
    const f = fixture();
    expect((await f.service.translateBatch(user, dto)).segments).toEqual([
      { id: '0', text: 'cached', cached: true },
      { id: '1', text: 'NEW', cached: false },
      { id: '2', text: 'NEW', cached: false },
    ]);
    expect(f.books.verifyFileAccess).toHaveBeenCalledWith(42, user);
    expect(f.provider.translate).toHaveBeenCalledWith(p, ['new'], 'vi', { source: undefined, kind: 'interactive' });
  });
  it('shows a rejected segment as source text and does not cache it', async () => {
    const f = fixture();
    const values = vi.fn(() => ({ onConflictDoNothing: vi.fn().mockResolvedValue(undefined) }));
    f.db.insert.mockReturnValue({ values } as never);
    f.provider.translate.mockResolvedValueOnce([null, 'DỊCH'] as never);
    const out = await f.service.translateBatch(user, {
      ...dto,
      segments: [
        { id: '0', text: 'x. Lc 1,35' },
        { id: '1', text: 'b' },
      ],
    });
    expect(out.segments).toEqual([
      { id: '0', text: 'x. Lc 1,35', cached: false },
      { id: '1', text: 'DỊCH', cached: false },
    ]);
    expect(values).toHaveBeenCalledWith([expect.objectContaining({ translatedText: 'DỊCH' })]);
  });
  it('rejects access before looking at cache or charging quota', async () => {
    const f = fixture();
    f.books.verifyFileAccess.mockRejectedValue(new ForbiddenException());
    await expect(f.service.translateBatch(user, dto)).rejects.toThrow(ForbiddenException);
    expect(f.db.select).not.toHaveBeenCalled();
    expect(f.quota.increment).not.toHaveBeenCalled();
  });
  it('lets an authorized read-only user reuse existing same-file translations without selecting or calling a provider', async () => {
    const f = fixture();
    const readerB = { id: 88 } as RequestUser;
    expect(await f.service.reuseBatch(readerB, dto)).toEqual({
      segments: [
        { id: '0', text: 'cached', cached: true },
        { id: '1', text: 'new', cached: false },
        { id: '2', text: 'new', cached: false },
      ],
    });
    expect(f.books.verifyFileAccess).toHaveBeenCalledWith(42, readerB);
    expect(f.admin.resolve).not.toHaveBeenCalled();
    expect(f.provider.translate).not.toHaveBeenCalled();
    expect(f.quota.increment).not.toHaveBeenCalled();
  });
  it('blocks an unauthorized reader before probing shared translation cache', async () => {
    const f = fixture();
    f.books.verifyFileAccess.mockRejectedValue(new ForbiddenException());
    await expect(f.service.reuseBatch({ id: 99 } as RequestUser, dto)).rejects.toBeInstanceOf(ForbiddenException);
    expect(f.db.select).not.toHaveBeenCalled();
    expect(f.provider.translate).not.toHaveBeenCalled();
  });
  it('applies per-user rate limits even for cached work', async () => {
    const f = fixture();
    f.quota.increment.mockResolvedValue({ isBlocked: true });
    await expect(f.service.translateBatch(user, dto)).rejects.toMatchObject({ status: 429 });
    expect(f.quota.increment.mock.calls[0][0]).toContain(String(user.id));
    expect(f.provider.translate).not.toHaveBeenCalled();
  });
  it('splits misses before exceeding 6000 characters or 20 entries', async () => {
    const f = fixture();
    await f.service.translateBatch(user, {
      ...dto,
      segments: Array.from({ length: 25 }, (_, i) => ({ id: String(i), text: 'x'.repeat(i < 2 ? 3500 : 8) + i })),
    });
    expect(f.provider.translate.mock.calls.every(([, texts]) => texts.length <= 20 && texts.join('').length <= 6000)).toBe(true);
    expect(f.provider.translate.mock.calls.length).toBeGreaterThan(2);
  });
  it('guards provider management and paid operations', () => {
    expect(Reflect.getMetadata(PERMISSION_KEY, TranslationAdminController)).toBe(Permission.ManageAppSettings);
    for (const method of [
      TranslationController.prototype.batch,
      TranslationJobController.prototype.create,
      TranslationJobController.prototype.remove,
    ])
      expect(Reflect.getMetadata(PERMISSION_KEY, method)).toBe(Permission.ReaderAiTranslate);
    expect(Reflect.getMetadata(PERMISSION_KEY, TranslationController.prototype.reuse)).toBeUndefined();
  });
  it('does not reveal a stored provider key on listing', async () => {
    const db = { select: () => ({ from: () => ({ orderBy: () => [{ ...p, apiKey: 'fixture' }] }) }) };
    const [result] = await new TranslationAdminService(db as never, {} as never).list();
    expect(result.hasApiKey).toBe(true);
    expect(result).not.toHaveProperty('apiKey');
  });
  it('rejects mismatched book/file routes for every job operation', async () => {
    const s = new TranslationJobService(
      {} as never,
      { verifyFileAccess: () => ({ bookId: 4 }) } as never,
      {} as never,
      {} as never,
      { appDataPath: '/unused' } as never,
    );
    for (const op of [
      () => s.list(3, 42, user),
      () => s.create(3, 42, user, 'vi'),
      () => s.estimate(3, 42, user, 'vi'),
      () => s.remove(3, 42, 1, user),
      () => s.download(3, 42, 1, user),
    ])
      await expect(op()).rejects.toBeInstanceOf(NotFoundException);
  });
  const jobRow = {
    id: 1,
    bookFileId: 42,
    targetLang: 'vi',
    providerId: 2,
    status: 'ready',
    sourceKey: 'old',
    totalSegments: 3,
    doneSegments: 3,
    attemptCount: 1,
    errorCode: null,
    lastError: null,
    sizeBytes: 9,
    requestedByUserId: 23,
    updatedAt: new Date(),
  };
  it('keeps old jobs visible with a stale flag when the source file changed', async () => {
    const db = { select: () => ({ from: () => ({ where: () => ({ orderBy: () => Promise.resolve([jobRow]) }) }) }) };
    const s = new TranslationJobService(
      db as never,
      { verifyFileAccess: () => ({ bookId: 3, fileHash: 'new' }) } as never,
      {} as never,
      {} as never,
      { appDataPath: '/unused' } as never,
    );
    expect(await s.list(3, 42, user)).toMatchObject([{ id: 1, stale: true }]);
  });
  it('shares the first AI translation job with another user who can read the same book', async () => {
    const db = { select: () => ({ from: () => ({ where: () => ({ orderBy: () => Promise.resolve([jobRow]) }) }) }) };
    const verifyFileAccess = vi.fn().mockResolvedValue({ bookId: 3, fileHash: 'old' });
    const s = new TranslationJobService(db as never, { verifyFileAccess } as never, {} as never, {} as never, { appDataPath: '/unused' } as never);
    const readerTwo = { id: 99 } as RequestUser;
    expect(await s.list(3, 42, readerTwo)).toMatchObject([{ id: 1, status: 'ready', stale: false }]);
    expect(verifyFileAccess).toHaveBeenCalledWith(42, readerTwo);
  });
  it('estimates from the same EPUB parser without creating a job', async () => {
    const file = { bookId: 3, role: 'content', format: 'EPUB', fileHash: 'hash', absolutePath: '/books/a.epub' };
    const epub = { estimate: vi.fn().mockResolvedValue({ totalSegments: 5, totalCharacters: 100 }) };
    const s = new TranslationJobService(
      {} as never,
      { verifyFileAccess: () => file } as never,
      {} as never,
      epub as never,
      { appDataPath: '/unused' } as never,
    );
    expect(await s.estimate(3, 42, user, 'vi')).toEqual({ targetLang: 'vi', totalSegments: 5, totalCharacters: 100 });
    expect(epub.estimate).toHaveBeenCalledWith('/books/a.epub');
  });
  it('refuses to delete a provider with unfinished jobs', async () => {
    const tx = {
      select: () => ({ from: () => ({ where: () => ({ limit: () => Promise.resolve([{ id: 1 }]) }) }) }),
      delete: vi.fn(),
    };
    const s = new TranslationAdminService({ transaction: (fn: (t: unknown) => Promise<void>) => fn(tx) } as never, {} as never);
    await expect(s.remove(2)).rejects.toMatchObject({ status: 409 });
    expect(tx.delete).not.toHaveBeenCalled();
  });
  it('deletes an unused provider inside the same transaction', async () => {
    const tx = {
      select: () => ({ from: () => ({ where: () => ({ limit: () => Promise.resolve([]) }) }) }),
      delete: () => ({ where: () => ({ returning: () => Promise.resolve([{ id: 2 }]) }) }),
    };
    const s = new TranslationAdminService({ transaction: (fn: (t: unknown) => Promise<void>) => fn(tx) } as never, {} as never);
    await expect(s.remove(2)).resolves.toBeUndefined();
  });
});
