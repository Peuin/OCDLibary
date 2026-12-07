import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import type { TranslationProvider } from '../../../db/schema';
import { sanitizeLogValue } from '../../../common/utils/log-sanitize.utils';

export type TranslationErrorCode = 'unauthorized' | 'model_not_found' | 'timeout' | 'connect_failed' | 'invalid_response';

/** Safe classification used by the admin test endpoint; never carries provider text. */
export class TranslationProviderError extends Error {
  constructor(readonly code: TranslationErrorCode) {
    super(code);
    this.name = 'TranslationProviderError';
  }
}

@Injectable()
export class OpenAiTranslationProvider {
  private readonly logger = new Logger(OpenAiTranslationProvider.name);
  private readonly active = new Map<number, number>();

  async translate(p: TranslationProvider, texts: string[], target: string, source?: string): Promise<string[]> {
    // Bound concurrent calls across HTTP requests and the worker, not just within one batch.
    if ((this.active.get(p.id) ?? 0) >= p.maxConcurrency) throw new ServiceUnavailableException('Translation provider busy');
    this.active.set(p.id, (this.active.get(p.id) ?? 0) + 1);
    const start = Date.now();
    this.logger.log(`[translation.provider_call] [start] providerId=${p.id} segments=${texts.length} - translating`);
    try {
      const result = await this.chunk(p, texts, target, source);
      this.logger.log(`[translation.provider_call] [end] providerId=${p.id} durationMs=${Date.now() - start} segments=${texts.length} - translated`);
      return result;
    } catch (error) {
      const code = error instanceof TranslationProviderError ? error.code : this.classify(error);
      this.logger.warn(
        `[translation.provider_call] [fail] providerId=${p.id} durationMs=${Date.now() - start} errorClass=${sanitizeLogValue(code)} error="provider unavailable" - translation failed`,
      );
      throw new ServiceUnavailableException({ code, message: 'Translation provider unavailable' });
    } finally {
      const remaining = this.active.get(p.id)! - 1;
      if (remaining) this.active.set(p.id, remaining);
      else this.active.delete(p.id);
    }
  }
  private classify(error: unknown): TranslationErrorCode {
    if (error instanceof Error && error.name === 'AbortError') return 'timeout';
    if (error instanceof TypeError) return 'connect_failed';
    return 'invalid_response';
  }
  private async chunk(p: TranslationProvider, texts: string[], target: string, source?: string, jsonMode = true): Promise<string[]> {
    for (let i = 0; i < 2; i++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 60_000);
      try {
        let res: Response;
        try {
          res = await fetch(`${p.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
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
          throw new TranslationProviderError(aborted ? 'timeout' : 'connect_failed');
        }
        if (!res.ok) {
          await res.body?.cancel();
          if (jsonMode && (res.status === 400 || res.status === 422)) {
            jsonMode = false;
            i--;
            continue;
          }
          if (!i && (res.status === 429 || res.status >= 500)) {
            await sleep(500);
            continue;
          }
          throw new TranslationProviderError(
            res.status === 401 || res.status === 403
              ? 'unauthorized'
              : res.status === 404
                ? 'model_not_found'
                : res.status === 408 || res.status === 504
                  ? 'timeout'
                  : 'invalid_response',
          );
        }
        let envelope: { choices?: { message?: { content?: string } }[] };
        try {
          envelope = await res.json();
        } catch {
          throw new TranslationProviderError(controller.signal.aborted ? 'timeout' : 'invalid_response');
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
