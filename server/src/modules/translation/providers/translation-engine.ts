import type { TranslationProvider } from '../../../db/schema';

export type TranslationErrorCode =
  'unauthorized' | 'model_not_found' | 'timeout' | 'connect_failed' | 'invalid_response' | 'throttled' | 'busy' | 'language_not_loaded';

/** Safe classification used by the admin test endpoint; never carries provider text. */
export class TranslationProviderError extends Error {
  constructor(readonly code: TranslationErrorCode) {
    super(code);
    this.name = 'TranslationProviderError';
  }
}

/** 429, 5xx or timeout: the call may succeed later, so the caller backs off instead of failing. */
export class RetryableProviderError extends TranslationProviderError {
  constructor(
    code: 'throttled' | 'timeout',
    readonly retryAfterMs?: number,
  ) {
    super(code);
    this.name = 'RetryableProviderError';
  }
}

export interface TranslationEngine {
  /**
   * One entry per input. `null` means the provider rejected that segment on its own while it still
   * works for others; the caller shows the source text and must not cache it.
   */
  translate(p: TranslationProvider, texts: string[], target: string, source?: string): Promise<(string | null)[]>;
  /** Returns a sample translation, or throws TranslationProviderError with a safe code. */
  test(p: TranslationProvider): Promise<string>;
}

export const PROVIDER_TIMEOUT_MS = 60_000;

export function baseUrlOf(p: TranslationProvider) {
  return p.baseUrl.replace(/\/+$/, '');
}

/** Accepts both delta-seconds and HTTP-date forms of Retry-After. */
export function parseRetryAfter(header: string | null, now = Date.now()): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(header);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

export function retryableStatus(res: Response) {
  if (res.status === 429) return new RetryableProviderError('throttled', parseRetryAfter(res.headers.get('retry-after')));
  if (res.status >= 500 && res.status !== 501) return new RetryableProviderError(res.status === 504 ? 'timeout' : 'throttled');
  if (res.status === 408) return new RetryableProviderError('timeout');
  return null;
}
