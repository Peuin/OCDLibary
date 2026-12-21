import { Injectable, Logger } from '@nestjs/common';
import type { TranslationProvider } from '../../../db/schema';
import {
  baseUrlOf,
  PROVIDER_TIMEOUT_MS,
  RetryableProviderError,
  retryableStatus,
  TranslationProviderError,
  type TranslationEngine,
} from './translation-engine';

export const LIBRE_MAX_SEGMENTS = 10;
export const LIBRE_MAX_CHARS = 2000;
export const LIBRE_MODEL = 'libretranslate';
const PROBE_TEXT = 'Hello';

/**
 * LibreTranslate answers 500 when its sentence splitter crashes on one input (dense citations such as
 * "x. Lc 1,35; Mc 1,24" in Vietnamese), so a 500 is about the text, not the server being busy.
 */
class SegmentRejectedError extends Error {}

/** Self-hosted LibreTranslate (CPU, slower than an LLM), so requests stay small. */
@Injectable()
export class LibreTranslateProvider implements TranslationEngine {
  private readonly logger = new Logger(LibreTranslateProvider.name);

  async translate(p: TranslationProvider, texts: string[], target: string, source?: string): Promise<(string | null)[]> {
    const out: (string | null)[] = [];
    for (let i = 0; i < texts.length;) {
      const group: string[] = [];
      let chars = 0;
      // A single segment over the char budget still goes alone: splitting it would break sentences.
      while (i < texts.length && group.length < LIBRE_MAX_SEGMENTS && (!group.length || chars + texts[i].length <= LIBRE_MAX_CHARS)) {
        chars += texts[i].length;
        group.push(texts[i++]);
      }
      out.push(...(await this.chunk(p, group, target, source)));
    }
    const rejected = out.filter((t) => t === null).length;
    if (rejected === out.length && (await this.chunk(p, [PROBE_TEXT], target)).every((t) => t === null))
      throw new TranslationProviderError('invalid_response');
    if (rejected)
      this.logger.warn(
        `[translation.provider_segment] [fail] providerId=${p.id} segments=${texts.length} rejected=${rejected} errorClass=rejected - segments kept untranslated`,
      );
    return out;
  }

  async test(p: TranslationProvider) {
    const languages = await this.request<{ code?: string; targets?: string[] }[]>(p, '/languages', { method: 'GET' });
    if (!Array.isArray(languages) || !languages.some((l) => l?.code === 'vi' || l?.targets?.includes('vi')))
      throw new TranslationProviderError('language_not_loaded');
    const [text] = await this.translate(p, ['Hello world'], 'vi', 'en');
    if (!text) throw new TranslationProviderError('invalid_response');
    return text;
  }

  private async chunk(p: TranslationProvider, texts: string[], target: string, source?: string): Promise<(string | null)[]> {
    let body: { translatedText?: unknown };
    try {
      body = await this.request<{ translatedText?: unknown }>(p, '/translate', {
        method: 'POST',
        body: JSON.stringify({ q: texts, source: source ?? 'auto', target, format: 'text', ...(p.apiKey ? { api_key: p.apiKey } : {}) }),
      });
    } catch (error) {
      if (!(error instanceof SegmentRejectedError)) throw error;
      if (texts.length === 1) return [null];
      body = {};
    }
    const items = body?.translatedText;
    if (Array.isArray(items) && items.length === texts.length && items.every((s) => typeof s === 'string')) {
      if (items.every((s: string) => s.trim())) return items as string[];
      // An empty answer for one segment means "nothing to translate"; keep the source rather than fail the book.
      if (texts.length === 1) return texts;
    }
    if (texts.length < 2) throw new TranslationProviderError('invalid_response');
    const mid = Math.ceil(texts.length / 2);
    return [...(await this.chunk(p, texts.slice(0, mid), target, source)), ...(await this.chunk(p, texts.slice(mid), target, source))];
  }

  private async request<T>(p: TranslationProvider, path: string, init: { method: string; body?: string }): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
    try {
      let res: Response;
      try {
        res = await fetch(`${baseUrlOf(p)}${path}`, {
          ...init,
          redirect: 'error',
          signal: controller.signal,
          headers: init.body ? { 'Content-Type': 'application/json' } : undefined,
        });
      } catch (error) {
        const aborted = controller.signal.aborted || (error instanceof Error && error.name === 'AbortError');
        throw aborted ? new RetryableProviderError('timeout') : new TranslationProviderError('connect_failed');
      }
      if (!res.ok) {
        await res.body?.cancel();
        if (res.status === 500) throw new SegmentRejectedError();
        const retryable = retryableStatus(res);
        if (retryable) throw retryable;
        throw new TranslationProviderError(res.status === 401 || res.status === 403 ? 'unauthorized' : 'invalid_response');
      }
      try {
        return (await res.json()) as T;
      } catch {
        if (controller.signal.aborted) throw new RetryableProviderError('timeout');
        throw new TranslationProviderError('invalid_response');
      }
    } finally {
      clearTimeout(timer);
    }
  }
}
