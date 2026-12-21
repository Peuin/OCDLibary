import { afterEach, describe, expect, it, vi } from 'vitest';
import { INTERACTIVE_WAIT_MS, ProviderGate } from './provider-gate';
import { backoffDelay, withBackoff } from './provider-backoff';
import { parseRetryAfter, RetryableProviderError } from './translation-engine';

const provider = (maxConcurrency: number, minDelayMs = 0) => ({ id: 1, maxConcurrency, minDelayMs });

describe('ProviderGate', () => {
  afterEach(() => vi.useRealTimers());

  it('keeps the last slot for readers while a job runs, so readers never get 503', async () => {
    vi.useFakeTimers();
    const gate = new ProviderGate();
    const p = provider(2);
    const job = await gate.acquire(p, 'job');
    const secondJob = gate.acquire(p, 'job');
    const reader1 = await gate.acquire(p, 'interactive');
    const reader2 = gate.acquire(p, 'interactive');
    reader1();
    await expect(reader2).resolves.toBeTypeOf('function');
    let jobStarted = false;
    void secondJob.then(() => (jobStarted = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(jobStarted).toBe(false);
    job();
    await vi.advanceTimersByTimeAsync(0);
    expect(jobStarted).toBe(false);
    (await reader2)();
    await vi.advanceTimersByTimeAsync(0);
    expect(jobStarted).toBe(true);
  });

  it('lets a job use the only slot when maxConcurrency is 1', async () => {
    const gate = new ProviderGate();
    await expect(gate.acquire(provider(1), 'job')).resolves.toBeTypeOf('function');
  });

  it('serves waiting readers before waiting jobs', async () => {
    const gate = new ProviderGate();
    const p = provider(1);
    const order: string[] = [];
    const first = await gate.acquire(p, 'interactive');
    const job = gate.acquire(p, 'job').then((r) => (order.push('job'), r));
    const reader = gate.acquire(p, 'interactive').then((r) => (order.push('reader'), r));
    first();
    (await reader)();
    (await job)();
    expect(order).toEqual(['reader', 'job']);
  });

  it('spaces call starts by minDelayMs', async () => {
    vi.useFakeTimers();
    const gate = new ProviderGate();
    const p = provider(4, 2000);
    (await gate.acquire(p, 'job'))();
    let started = false;
    void gate.acquire(p, 'job').then(() => (started = true));
    await vi.advanceTimersByTimeAsync(1999);
    expect(started).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(started).toBe(true);
  });

  it('gives up on a reader after the interactive wait, never on a job', async () => {
    vi.useFakeTimers();
    const gate = new ProviderGate();
    const p = provider(1);
    const hold = await gate.acquire(p, 'interactive');
    const reader = gate.acquire(p, 'interactive').catch((e) => e);
    const job = gate.acquire(p, 'job');
    await vi.advanceTimersByTimeAsync(INTERACTIVE_WAIT_MS);
    expect(await reader).toMatchObject({ status: 503 });
    hold();
    await expect(job).resolves.toBeTypeOf('function');
  });

  it('removes an aborted waiter from the queue', async () => {
    const gate = new ProviderGate();
    const p = provider(1);
    const hold = await gate.acquire(p, 'job');
    const controller = new AbortController();
    const aborted = gate.acquire(p, 'job', controller.signal).catch((e) => e);
    controller.abort();
    expect(await aborted).toBeInstanceOf(Error);
    hold();
    await expect(gate.acquire(p, 'job')).resolves.toBeTypeOf('function');
  });
});

describe('backoff', () => {
  afterEach(() => vi.useRealTimers());

  it('uses 1s, 2s, 4s... capped at 30s, or Retry-After when given', () => {
    expect([0, 1, 2, 3, 4, 5].map((a) => backoffDelay(a))).toEqual([1000, 2000, 4000, 8000, 16000, 30000]);
    expect(backoffDelay(0, 3000)).toBe(3000);
    expect(backoffDelay(0, 120_000)).toBe(30_000);
  });

  it('parses Retry-After seconds and HTTP dates', () => {
    expect(parseRetryAfter('3')).toBe(3000);
    expect(parseRetryAfter(new Date(10_000).toUTCString(), 4000)).toBe(6000);
    expect(parseRetryAfter(null)).toBeUndefined();
  });

  it('waits exactly Retry-After before the next attempt', async () => {
    vi.useFakeTimers();
    const fn = vi.fn().mockRejectedValueOnce(new RetryableProviderError('throttled', 3000)).mockResolvedValueOnce('ok');
    const result = withBackoff(fn, { retries: 5 });
    await vi.advanceTimersByTimeAsync(2999);
    expect(fn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toBe('ok');
  });

  it('does not retry non-retryable errors', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('nope'));
    await expect(withBackoff(fn, { retries: 5 })).rejects.toThrow('nope');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
