import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentIndexOrchestrator } from './content-index-orchestrator.service';
import { CONTENT_EMBED_MODEL, EmbeddingClient } from './embedding-client.service';
import { EmbedWorker } from './embed-worker.service';

const vec = () => Array.from({ length: 384 }, () => 0.25);

describe('EmbedWorker', () => {
  let db: any;
  let tx: any;
  let client: any;
  let orchestrator: any;
  let worker: EmbedWorker;

  beforeEach(() => {
    tx = { execute: vi.fn().mockResolvedValue({ rows: [] }) };
    db = {
      transaction: vi.fn((callback: (tx: any) => unknown) => callback(tx)),
      execute: vi.fn().mockResolvedValue({ rows: [] }),
    };
    client = { embedPassages: vi.fn().mockResolvedValue([vec()]), healthcheck: vi.fn().mockResolvedValue(true) };
    orchestrator = {
      isEnabled: vi.fn().mockReturnValue(true),
      isPaused: vi.fn().mockReturnValue(false),
      refreshConfig: vi.fn().mockResolvedValue(undefined),
      notifyProgress: vi.fn().mockResolvedValue(undefined),
    };
    worker = new EmbedWorker(db, client as EmbeddingClient, orchestrator as ContentIndexOrchestrator);
  });

  it('resumes at embedded_count and commits each batch count with its vectors', async () => {
    tx.execute.mockResolvedValueOnce({ rows: [{ bookFileId: 9, embeddedCount: 2, chunkCount: 3, embedModel: CONTENT_EMBED_MODEL }] });
    db.execute.mockResolvedValueOnce({ rows: [{ id: 103, text: 'remaining passage' }] }).mockResolvedValueOnce({ rows: [] });
    await expect(worker.runOnce()).resolves.toBe('done');
    expect(client.embedPassages).toHaveBeenCalledWith(['remaining passage']);
    expect(db.transaction).toHaveBeenCalledTimes(2);
    expect(db.execute).toHaveBeenCalledTimes(3);
  });

  it('clears old vectors and restarts from zero when the model changes', async () => {
    tx.execute.mockResolvedValueOnce({ rows: [{ bookFileId: 4, embeddedCount: 7, chunkCount: 1, embedModel: 'old-model' }] });
    db.execute.mockResolvedValueOnce({ rows: [{ id: 44, text: 're-embed me' }] }).mockResolvedValueOnce({ rows: [] });
    await expect(worker.runOnce()).resolves.toBe('done');
    expect(tx.execute).toHaveBeenCalledTimes(5); // claim/reset plus atomic vector/count writes
    expect(client.embedPassages).toHaveBeenCalledWith(['re-embed me']);
  });

  it('backs off from one minute and retries without losing the pending file', async () => {
    tx.execute.mockResolvedValueOnce({ rows: [{ bookFileId: 5, embeddedCount: 0, chunkCount: 1, embedModel: null }] });
    db.execute.mockResolvedValueOnce({ rows: [{ id: 50, text: 'retry passage' }] });
    client.embedPassages.mockRejectedValueOnce(new Error('sidecar offline'));
    await expect(worker.runOnce(1_000)).resolves.toBe('failed');
    const retryStatement = db.execute.mock.calls[1]?.[0];
    expect(retryStatement.queryChunks.map((part: any) => part.value ?? '').join(' ')).toContain("'pending'");
    await expect(worker.runOnce(30_000)).resolves.toBe('idle');
    tx.execute.mockResolvedValueOnce({ rows: [{ bookFileId: 5, embeddedCount: 0, chunkCount: 1, embedModel: null }] });
    db.execute.mockResolvedValueOnce({ rows: [{ id: 50, text: 'retry passage' }] }).mockResolvedValueOnce({ rows: [] });
    await expect(worker.runOnce(61_001)).resolves.toBe('done');
  });

  it('recovers processing rows at boot and respects pause state', async () => {
    await worker.resetProcessingOnBoot();
    expect(db.execute).toHaveBeenCalledOnce();
    orchestrator.isPaused.mockReturnValue(true);
    await expect(worker.runOnce()).resolves.toBe('paused');
    expect(db.transaction).not.toHaveBeenCalled();
  });
});
