import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Permission } from '@bookorbit/types';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TranslationJobWorker } from './translation-job.worker';
import { DrmProtectedError, ProviderRemovedError } from './translation.errors';

const actor = { id: 5, isSuperuser: false, permissions: [Permission.ReaderAiTranslate] };
let root: string;

function harness(failure: Error, providerId: number | null) {
  const job = {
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
  const tx = {
    execute: () => Promise.resolve({ rows: [{ locked: true }] }),
    select: () => ({
      from: () => ({ where: () => ({ orderBy: () => ({ limit: () => ({ for: () => Promise.resolve([{ id: job.id }]) }) }) }) }),
    }),
    update,
  };
  const db = { transaction: (fn: (t: unknown) => Promise<void>) => fn(tx), update };
  const admin = { current: () => Promise.resolve({ id: 3 }), resolve: () => Promise.resolve({ id: 3 }) };
  const service = { root, path: () => join(root, '2', 'vi-hash.epub') };
  const epub = {
    write: () => Promise.reject(failure),
  };
  const auth = { findActingUser: () => Promise.resolve(actor) };
  const books = { verifyFileAccess: () => Promise.resolve({ fileHash: 'hash', absolutePath: '/books/a.epub' }) };
  return {
    writes,
    worker: new TranslationJobWorker(db as never, service as never, admin as never, epub as never, auth as never, books as never),
  };
}

describe('translation job failure codes', () => {
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'forge-worker-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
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
