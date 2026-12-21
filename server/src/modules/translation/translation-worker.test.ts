import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Permission } from '@bookorbit/types';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JOB_SLICE_MS, TranslationJobWorker } from './translation-job.worker';
import { DrmProtectedError, ProviderRemovedError, ProviderThrottledError } from './translation.errors';

const actor = { id: 5, isSuperuser: false, permissions: [Permission.ReaderAiTranslate] };
let root: string;

type Write = (...args: never[]) => Promise<number>;
function harness(failure: Error | Write, providerId: number | null, origin: 'manual' | 'auto' = 'manual') {
  const job = {
    origin,
    id: 1,
    bookFileId: 2,
    targetLang: 'vi',
    providerId,
    status: 'processing',
    sourceKey: 'hash',
    totalSegments: null,
    doneSegments: 0,
    attemptCount: 1,
    errorCode: null,
    lastError: null,
    sizeBytes: null,
    requestedByUserId: actor.id,
    updatedAt: new Date(),
  };
  const writes: Record<string, unknown>[] = [];
  const where = () => {
    const target: Record<string, unknown> = { returning: () => Promise.resolve([job]) };
    target.then = (resolve: (value: undefined) => void) => resolve(undefined);
    return target;
  };
  const update = () => ({ set: (values: Record<string, unknown>) => (writes.push(values), { where }) });
  const orderBy: unknown[][] = [];
  const tx = {
    execute: () => Promise.resolve({ rows: [{ locked: true }] }),
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: (...args: unknown[]) => (orderBy.push(args), { limit: () => ({ for: () => Promise.resolve([{ id: job.id }]) }) }),
        }),
      }),
    }),
    update,
  };
  const otherPending = { value: [{ id: 99 }] };
  const pendingFilters: SQL[] = [];
  const db = {
    transaction: (fn: (t: unknown) => Promise<void>) => fn(tx),
    update,
    select: () => ({
      from: () => ({ where: (filter: SQL) => (pendingFilters.push(filter), { limit: () => Promise.resolve(otherPending.value) }) }),
    }),
  };
  const admin = { current: () => Promise.resolve({ id: 3 }), resolve: () => Promise.resolve({ id: 3 }) };
  const service = { root, path: () => join(root, '2', 'vi-hash.epub') };
  const epub = {
    write: typeof failure === 'function' ? failure : () => Promise.reject(failure),
  };
  const auto = { enqueue: () => Promise.resolve() };
  const auth = { findActingUser: () => Promise.resolve(actor) };
  const books = { verifyFileAccess: () => Promise.resolve({ fileHash: 'hash', absolutePath: '/books/a.epub' }) };
  return {
    writes,
    orderBy,
    otherPending,
    pendingFilters,
    worker: new TranslationJobWorker(db as never, service as never, admin as never, epub as never, auth as never, books as never, auto as never),
  };
}

describe('translation job failure codes', () => {
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'forge-worker-'));
  });
  afterEach(async () => {
    vi.useRealTimers();
    await rm(root, { recursive: true, force: true });
  });
  it('claims manual jobs before automatic ones', async () => {
    const { worker, orderBy } = harness(new DrmProtectedError(), 3);
    await worker.runOnce();
    expect(new PgDialect().sqlToQuery(orderBy[0][0] as SQL).sql).toBe(`("book_translation_jobs"."origin" = 'auto')`);
  });
  it('requeues a throttled job without spending an attempt when it got further than last time', async () => {
    const write = async (...args: unknown[]) => {
      await (args[5] as (done: number, total?: number) => Promise<void>)(4, 10);
      throw new ProviderThrottledError();
    };
    const { worker, writes } = harness(write as never, 3);
    await worker.runOnce();
    expect(writes.at(-1)).toEqual({ status: 'pending', attemptCount: 0, errorCode: 'provider_throttled' });
  });
  it('spends an attempt when a throttled run makes no progress, so a broken provider cannot loop forever', async () => {
    const { worker, writes } = harness(new ProviderThrottledError(), 3);
    await worker.runOnce();
    expect(writes.at(-1)).toEqual({ status: 'pending', errorCode: 'provider_throttled' });
  });
  it('yields a long job to another pending job after the time slice', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const write = async (...args: unknown[]) => {
      const progress = args[5] as (done: number, total?: number) => Promise<void>;
      await progress(1, 10);
      vi.setSystemTime(Date.now() + JOB_SLICE_MS + 1);
      await progress(2, 10);
      return 10;
    };
    const { worker, writes } = harness(write as never, 3);
    await worker.runOnce();
    expect(writes.at(-1)).toEqual({ status: 'pending', attemptCount: 0, errorCode: null });
  });
  it.each([
    ['manual', true],
    ['auto', false],
  ] as const)('a %s job only yields to jobs that would be claimed before it', async (origin, onlyManual) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const write = async (...args: unknown[]) => {
      vi.setSystemTime(Date.now() + JOB_SLICE_MS + 1);
      await (args[5] as (done: number, total?: number) => Promise<void>)(2, 10);
      return 10;
    };
    const h = harness(write as never, 3, origin);
    await h.worker.runOnce();
    const query = new PgDialect().sqlToQuery(h.pendingFilters[0]);
    expect(query.sql.includes('"book_translation_jobs"."origin" = ')).toBe(onlyManual);
    expect(query.params.includes('manual')).toBe(onlyManual);
  });
  it('keeps going past the time slice when nothing else is waiting', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const write = async (...args: unknown[]) => {
      vi.setSystemTime(Date.now() + JOB_SLICE_MS + 1);
      await (args[5] as (done: number, total?: number) => Promise<void>)(2, 10);
      throw new DrmProtectedError();
    };
    const h = harness(write as never, 3);
    h.otherPending.value = [];
    await h.worker.runOnce();
    expect(h.writes.at(-1)).toMatchObject({ status: 'failed', errorCode: 'DRM_PROTECTED' });
  });
  it('maps an encrypted EPUB to DRM_PROTECTED and does not retry', async () => {
    const { worker, writes } = harness(new DrmProtectedError(), 3);
    await worker.runOnce();
    expect(writes.at(-1)).toMatchObject({ status: 'failed', errorCode: 'DRM_PROTECTED' });
  });
  it('maps a removed provider to PROVIDER_REMOVED and does not retry', async () => {
    const { worker, writes } = harness(new ProviderRemovedError(), null);
    await worker.runOnce();
    expect(writes.at(-1)).toMatchObject({ status: 'failed', errorCode: 'PROVIDER_REMOVED' });
  });
});
