import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentIndexOrchestrator } from './content-index-orchestrator.service';

describe('ContentIndexOrchestrator', () => {
  let db: any;
  let tx: any;
  let service: ContentIndexOrchestrator;

  beforeEach(() => {
    tx = {
      execute: vi.fn().mockResolvedValue({ rows: [] }),
      update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })) })),
      delete: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })),
      insert: vi.fn(() => ({ values: vi.fn(() => ({ onConflictDoUpdate: vi.fn().mockResolvedValue([]) })) })),
    };
    db = {
      select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn().mockResolvedValue([{ key: 'content_search_enabled', value: 'true' }]) })) })),
      transaction: vi.fn((callback: (tx: any) => unknown) => callback(tx)),
      execute: vi.fn().mockResolvedValue({ rows: [] }),
      update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })) })),
      insert: vi.fn(() => ({ values: vi.fn(() => ({ onConflictDoUpdate: vi.fn().mockResolvedValue([]) })) })),
    };
    service = new ContentIndexOrchestrator(db);
  });

  it('resets claimed FTS work after a process restart', async () => {
    await service.resetAllProcessingOnBoot();
    expect(db.update).toHaveBeenCalledOnce();
  });

  it('persists pause and resume controls', async () => {
    await service.pause();
    await service.resume();
    expect(db.insert).toHaveBeenCalledTimes(2);
  });

  it('keeps feature enablement in the content_search_enabled app setting', async () => {
    await service.setEnabled(true);
    const values = db.insert.mock.results[0]?.value.values;
    expect(values).toHaveBeenCalledWith(expect.objectContaining({ key: 'content_search_enabled', value: 'true' }));
  });

  it('skips extraction for an unchanged file hash and extractor version', async () => {
    (service as any).enabled = true;
    tx.execute.mockResolvedValueOnce({
      rows: [{ bookFileId: 7, bookId: 3, libraryId: 2, fileHash: 'same', currentHash: 'same', extractorVersion: 1, attemptCount: 0 }],
    });
    await (service as any).pollOnce();
    expect(tx.delete).not.toHaveBeenCalled();
    expect(tx.update).toHaveBeenCalledOnce();
  });

  it('requeues failed extraction and persists bounded retry metadata', async () => {
    (service as any).enabled = true;
    tx.execute.mockResolvedValueOnce({
      rows: [
        {
          bookFileId: 8,
          bookId: 3,
          libraryId: 2,
          fileHash: 'old',
          currentHash: 'new',
          extractorVersion: 1,
          attemptCount: 0,
          absolutePath: '/missing/file.txt',
          format: 'txt',
        },
      ],
    });
    await (service as any).pollOnce();
    expect(db.execute).toHaveBeenCalledOnce();
    const statement = db.execute.mock.calls[0][0];
    expect(statement.queryChunks.map((part: any) => part.value ?? '').join(' ')).toContain("'pending'");
  });
});
