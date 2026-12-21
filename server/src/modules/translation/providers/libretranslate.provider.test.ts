import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TranslationProvider } from '../../../db/schema';
import { LIBRE_MAX_CHARS, LibreTranslateProvider } from './libretranslate.provider';
import { RetryableProviderError, TranslationProviderError } from './translation-engine';

const p = { id: 7, type: 'libretranslate', baseUrl: 'http://lt.invalid:5000/', apiKey: null, model: 'libretranslate' } as TranslationProvider;
const bodyOf = (init: RequestInit) => JSON.parse(init.body as string) as { q: string[]; [key: string]: unknown };
const ok = (translatedText: unknown) => Response.json({ translatedText });
const upper = () => vi.fn((_url: string, init: RequestInit) => Promise.resolve(ok(bodyOf(init).q.map((s) => s.toUpperCase()))));

describe('LibreTranslateProvider', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('sends q as an array with auto source and text format', async () => {
    const fetch = upper();
    vi.stubGlobal('fetch', fetch);
    expect(await new LibreTranslateProvider().translate(p, ['a', 'b'], 'vi')).toEqual(['A', 'B']);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('http://lt.invalid:5000/translate');
    expect(init).toMatchObject({ method: 'POST', redirect: 'error' });
    expect(bodyOf(init)).toEqual({ q: ['a', 'b'], source: 'auto', target: 'vi', format: 'text' });
  });

  it('passes api_key only when configured', async () => {
    const fetch = upper();
    vi.stubGlobal('fetch', fetch);
    await new LibreTranslateProvider().translate({ ...p, apiKey: 'k' }, ['a'], 'vi', 'en');
    expect(bodyOf(fetch.mock.calls[0][1])).toMatchObject({ source: 'en', api_key: 'k' });
  });

  it('keeps requests to at most 10 segments and 2000 characters', async () => {
    const fetch = upper();
    vi.stubGlobal('fetch', fetch);
    const texts = [...Array.from({ length: 23 }, (_, i) => `s${i}`), 'x'.repeat(1500), 'y'.repeat(1500)];
    const out = await new LibreTranslateProvider().translate(p, texts, 'vi');
    expect(out).toEqual(texts.map((t) => t.toUpperCase()));
    for (const [, init] of fetch.mock.calls) {
      const q = bodyOf(init).q;
      expect(q.length).toBeLessThanOrEqual(10);
      expect(q.length === 1 || q.join('').length <= LIBRE_MAX_CHARS).toBe(true);
    }
  });

  it('splits the batch in half when the answer has the wrong length', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(ok(['only one']))
      .mockResolvedValueOnce(ok(['A']))
      .mockResolvedValueOnce(ok(['B']));
    vi.stubGlobal('fetch', fetch);
    expect(await new LibreTranslateProvider().translate(p, ['a', 'b'], 'vi')).toEqual(['A', 'B']);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it.each([
    [403, TranslationProviderError, 'unauthorized'],
    [400, TranslationProviderError, 'invalid_response'],
    [429, RetryableProviderError, 'throttled'],
    [502, RetryableProviderError, 'throttled'],
    [500, TranslationProviderError, 'invalid_response'],
  ])('maps HTTP %i', async (status, type, code) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('provider detail', { status })));
    const error = await new LibreTranslateProvider().translate(p, ['a'], 'vi').catch((e) => e);
    expect(error).toBeInstanceOf(type);
    expect(error.code).toBe(code);
  });

  it('isolates the segment LibreTranslate rejects with 500 and keeps the rest of the batch', async () => {
    const fetch = vi.fn((_url: string, init: { body: string }) => {
      const q = (JSON.parse(init.body) as { q: string[] }).q;
      if (q.includes('x. Lc 1,35; Mc 1,24')) return Promise.resolve(new Response('crash', { status: 500 }));
      return Promise.resolve(Response.json({ translatedText: q.map((s) => `vi:${s}`) }));
    });
    vi.stubGlobal('fetch', fetch);
    const out = await new LibreTranslateProvider().translate(p, ['a', 'b', 'x. Lc 1,35; Mc 1,24', 'c'], 'vi');
    expect(out).toEqual(['vi:a', 'vi:b', null, 'vi:c']);
  });

  it('keeps rejected segments when the server still translates a probe', async () => {
    const fetch = vi.fn((_url: string, init: { body: string }) => {
      const q = (JSON.parse(init.body) as { q: string[] }).q;
      if (q[0] === 'Hello') return Promise.resolve(Response.json({ translatedText: ['Xin chào'] }));
      return Promise.resolve(new Response('crash', { status: 500 }));
    });
    vi.stubGlobal('fetch', fetch);
    expect(await new LibreTranslateProvider().translate(p, ['a', 'b'], 'vi')).toEqual([null, null]);
  });

  it('reads Retry-After on 429', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 429, headers: { 'Retry-After': '3' } })));
    const error = await new LibreTranslateProvider().translate(p, ['a'], 'vi').catch((e) => e);
    expect(error.retryAfterMs).toBe(3000);
  });

  it('maps network errors to connect_failed and a 60s stall to a retryable timeout', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    expect(await new LibreTranslateProvider().translate(p, ['a'], 'vi').catch((e) => e.code)).toBe('connect_failed');
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
      ),
    );
    const stalled = new LibreTranslateProvider().translate(p, ['a'], 'vi').catch((e) => e);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await stalled).toBeInstanceOf(RetryableProviderError);
  });

  it('reports language_not_loaded when vi is missing from /languages', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json([{ code: 'en', targets: ['fr'] }])));
    expect(await new LibreTranslateProvider().test(p).catch((e) => e.code)).toBe('language_not_loaded');
  });

  it('tests en to vi after checking languages', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(Response.json([{ code: 'en', targets: ['vi'] }]))
        .mockResolvedValueOnce(ok(['Xin chào thế giới'])),
    );
    expect(await new LibreTranslateProvider().test(p)).toBe('Xin chào thế giới');
  });
});
