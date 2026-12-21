import { Injectable } from '@nestjs/common';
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

/** Self-hosted LibreTranslate (CPU, slower than an LLM), so requests stay small. */
@Injectable()
export class LibreTranslateProvider implements TranslationEngine {
  async translate(p: TranslationProvider, texts: string[], target: string, source?: string): Promise<string[]> {
    const out: string[] = [];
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
    return out;
  }

  async test(p: TranslationProvider) {
    const languages = await this.request<{ code?: string; targets?: string[] }[]>(p, '/languages', { method: 'GET' });
    if (!Array.isArray(languages) || !languages.some((l) => l?.code === 'vi' || l?.targets?.includes('vi')))
      throw new TranslationProviderError('language_not_loaded');
    const [text] = await this.translate(p, ['Hello world'], 'vi', 'en');
    return text;
  }

  private async chunk(p: TranslationProvider, texts: string[], target: string, source?: string): Promise<string[]> {
    const body = await this.request<{ translatedText?: unknown }>(p, '/translate', {
      method: 'POST',
      body: JSON.stringify({ q: texts, source: source ?? 'auto', target, format: 'text', ...(p.apiKey ? { api_key: p.apiKey } : {}) }),
    });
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
