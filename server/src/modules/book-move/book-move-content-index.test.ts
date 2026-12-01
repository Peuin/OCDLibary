import { describe, expect, it, vi } from 'vitest';
import { bookContentChunks, contentIndexState } from '../../db/schema';
import { BookMoveRepository } from './book-move.repository';

describe('BookMoveRepository content index updates', () => {
  it('updates cached chunk and queue library ids in the move transaction', async () => {
    const selected = { id: 11, libraryId: 1, status: 'present' };
    const update = vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue([]) })) }));
    const tx = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({ where: vi.fn(() => ({ for: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([selected]) })) })) })),
      })),
      update,
    };
    const db = { transaction: vi.fn((callback: (transaction: any) => unknown) => callback(tx)) };
    const repository = new BookMoveRepository(db as any);

    await repository.applyBookMove({
      bookId: 11,
      targetLibraryId: 8,
      targetFolderId: 22,
      targetFolderPathKey: '/new/book',
      fileUpdates: [],
      mergeDuplicateBookId: null,
    });

    expect(update.mock.calls.map(([table]) => table)).toContain(bookContentChunks);
    expect(update.mock.calls.map(([table]) => table)).toContain(contentIndexState);
  });
});
