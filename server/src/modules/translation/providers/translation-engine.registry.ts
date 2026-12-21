import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type { TranslationProvider } from '../../../db/schema';
import { sanitizeLogValue } from '../../../common/utils/log-sanitize.utils';
import { ProviderThrottledError } from '../translation.errors';
import { LibreTranslateProvider } from './libretranslate.provider';
import { OpenAiTranslationProvider } from './openai-compatible-translation.provider';
import { BackoffExhaustedError, INTERACTIVE_RETRIES, JOB_RETRIES, withBackoff } from './provider-backoff';
import { ProviderGate, type GateKind } from './provider-gate';
import { TranslationProviderError, type TranslationEngine } from './translation-engine';

export interface TranslateOptions {
  source?: string;
  kind: GateKind;
  signal?: AbortSignal;
}

/**
 * Single entry point for provider calls: picks the adapter by type, then applies the shared gate,
 * backoff, logging and safe error mapping so every adapter behaves the same under load.
 */
@Injectable()
export class TranslationEngineRegistry {
  private readonly logger = new Logger(TranslationEngineRegistry.name);
  constructor(
    private readonly gate: ProviderGate,
    private readonly openai: OpenAiTranslationProvider,
    private readonly libre: LibreTranslateProvider,
  ) {}

  for(p: Pick<TranslationProvider, 'type'>): TranslationEngine {
    return p.type === 'libretranslate' ? this.libre : this.openai;
  }

  translate(p: TranslationProvider, texts: string[], target: string, opts: TranslateOptions): Promise<(string | null)[]> {
    return this.call(p, texts.length, opts, () => this.for(p).translate(p, texts, target, opts.source));
  }

  test(p: TranslationProvider): Promise<string> {
    return this.call(p, 1, { kind: 'interactive' }, () => this.for(p).test(p));
  }

  private async call<T>(p: TranslationProvider, segments: number, opts: TranslateOptions, fn: () => Promise<T>): Promise<T> {
    const start = Date.now();
    this.logger.log(`[translation.provider_call] [start] providerId=${p.id} type=${p.type} kind=${opts.kind} segments=${segments} - translating`);
    try {
      const result = await withBackoff(
        async () => {
          const release = await this.gate.acquire(p, opts.kind, opts.signal);
          try {
            return await fn();
          } finally {
            release();
          }
        },
        {
          retries: opts.kind === 'job' ? JOB_RETRIES : INTERACTIVE_RETRIES,
          signal: opts.signal,
          onRetry: (attempt, waitMs, error) =>
            this.logger.warn(
              `[translation.provider_backoff] [fail] providerId=${p.id} attempt=${attempt} waitMs=${waitMs} errorClass=${sanitizeLogValue(error.code)} - provider busy, backing off`,
            ),
        },
      );
      this.logger.log(
        `[translation.provider_call] [end] providerId=${p.id} type=${p.type} durationMs=${Date.now() - start} segments=${segments} - translated`,
      );
      return result;
    } catch (error) {
      const code =
        error instanceof BackoffExhaustedError
          ? error.last.code
          : error instanceof TranslationProviderError
            ? error.code
            : error instanceof ServiceUnavailableException
              ? 'busy'
              : 'invalid_response';
      this.logger.warn(
        `[translation.provider_call] [fail] providerId=${p.id} type=${p.type} durationMs=${Date.now() - start} errorClass=${sanitizeLogValue(code)} error="provider unavailable" - translation failed`,
      );
      if (error instanceof BackoffExhaustedError && opts.kind === 'job') throw new ProviderThrottledError();
      if (error instanceof ServiceUnavailableException) throw error;
      if (error instanceof Error && error.name === 'AbortError') throw error;
      throw new ServiceUnavailableException({ code, message: 'Translation provider unavailable' });
    }
  }
}
