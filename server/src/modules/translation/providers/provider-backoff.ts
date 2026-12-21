import { RetryableProviderError } from './translation-engine';

export const BACKOFF_BASE_MS = 1000;
export const BACKOFF_MAX_MS = 30_000;
export const JOB_RETRIES = 5;
export const INTERACTIVE_RETRIES = 2;

export class BackoffExhaustedError extends Error {
  constructor(readonly last: RetryableProviderError) {
    super('Translation provider backoff exhausted');
    this.name = 'BackoffExhaustedError';
  }
}

const abortReason = (signal?: AbortSignal) => (signal?.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError'));

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(abortReason(signal));
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortReason(signal));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function backoffDelay(attempt: number, retryAfterMs?: number) {
  const exponential = BACKOFF_BASE_MS * 2 ** attempt;
  return Math.min(BACKOFF_MAX_MS, retryAfterMs ?? exponential);
}

/** Retries only RetryableProviderError (429, 5xx, timeout) with exponential delays or Retry-After. */
export async function withBackoff<T>(
  fn: () => Promise<T>,
  opts: { retries: number; signal?: AbortSignal; onRetry?: (attempt: number, waitMs: number, error: RetryableProviderError) => void },
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (!(error instanceof RetryableProviderError)) throw error;
      if (attempt >= opts.retries) throw new BackoffExhaustedError(error);
      const waitMs = backoffDelay(attempt, error.retryAfterMs);
      opts.onRetry?.(attempt + 1, waitMs, error);
      await sleep(waitMs, opts.signal);
    }
  }
}
