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

@Injectable()
export class OpenAiTranslationProvider implements TranslationEngine {
  translate(p: TranslationProvider, texts: string[], target: string, source?: string): Promise<string[]> {
    return this.chunk(p, texts, target, source);
  }
  async test(p: TranslationProvider) {
    const [text] = await this.translate(p, ['Hello world'], 'vi');
    return text;
  }
  private async chunk(p: TranslationProvider, texts: string[], target: string, source?: string, jsonMode = true): Promise<string[]> {
    for (let i = 0; i < 2; i++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
      try {
        let res: Response;
        try {
          res = await fetch(`${baseUrlOf(p)}/chat/completions`, {
            method: 'POST',
            redirect: 'error',
            signal: controller.signal,
            headers: { 'Content-Type': 'application/json', ...(p.apiKey ? { Authorization: `Bearer ${p.apiKey}` } : {}) },
            body: JSON.stringify({
              model: p.model,
              ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
              messages: [
                {
                  role: 'system',
                  content: `Translate each input string ${source ? 'from ' + source + ' ' : ''}into ${target}. Preserve tone and names. Return only a JSON object with "items", an array of translated strings in the same order and length.`,
                },
                { role: 'user', content: JSON.stringify(texts) },
              ],
            }),
          });
        } catch (error) {
          const aborted = controller.signal.aborted || (error instanceof Error && error.name === 'AbortError');
          throw aborted ? new RetryableProviderError('timeout') : new TranslationProviderError('connect_failed');
        }
        if (!res.ok) {
          await res.body?.cancel();
          if (jsonMode && (res.status === 400 || res.status === 422)) {
            jsonMode = false;
            i--;
            continue;
          }
          const retryable = retryableStatus(res);
          if (retryable) throw retryable;
          throw new TranslationProviderError(
            res.status === 401 || res.status === 403 ? 'unauthorized' : res.status === 404 ? 'model_not_found' : 'invalid_response',
          );
        }
        let envelope: { choices?: { message?: { content?: string } }[] };
        try {
          envelope = await res.json();
        } catch {
          if (controller.signal.aborted) throw new RetryableProviderError('timeout');
          throw new TranslationProviderError('invalid_response');
        }
        try {
          const items = JSON.parse(envelope?.choices?.[0]?.message?.content ?? '')?.items;
          if (Array.isArray(items) && items.length === texts.length && items.every((s) => typeof s === 'string' && s.trim() && s.length <= 32_000))
            return items;
        } catch {
          /* Retry malformed model output, never pair partial results with source IDs. */
        }
      } finally {
        clearTimeout(timer);
      }
    }
    if (texts.length < 2) throw new TranslationProviderError('invalid_response');
    const mid = Math.ceil(texts.length / 2);
    return [
      ...(await this.chunk(p, texts.slice(0, mid), target, source, jsonMode)),
      ...(await this.chunk(p, texts.slice(mid), target, source, jsonMode)),
    ];
  }
}
