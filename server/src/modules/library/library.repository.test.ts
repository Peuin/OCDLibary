vi.mock('drizzle-orm', () => ({
  and: vi.fn((...clauses: unknown[]) => ({ op: 'and', clauses })),
  eq: vi.fn((left: unknown, right: unknown) => ({ op: 'eq', left, right })),
  getTableColumns: vi.fn(() => ({})),
  inArray: vi.fn((left: unknown, right: unknown[]) => ({ op: 'inArray', left, right })),
  isNotNull: vi.fn((value: unknown) => ({ op: 'isNotNull', value })),
  sql: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({ op: 'sql', text: strings.join(''), values })),
}));

import { books, libraries, libraryFolders, podcastLibrarySettings, userLibraryAccess } from '../../db/schema';
import { LIBRARY_BOOK_STATUS_PRESENT } from './library.constants';
import { LibraryRepository } from './library.repository';

describe('LibraryRepository', () => {
  const txUpdateWhere = vi.fn();
  const txUpdateSet = vi.fn();
  const txUpdate = vi.fn(() => ({ set: txUpdateSet }));
  const txInsert = vi.fn();
  const tx = {
    update: txUpdate,
    insert: txInsert,
  };

  const db = {
    update: vi.fn(),
    select: vi.fn(),
    insert: vi.fn(),
    transaction: vi.fn(),
    query: {
      userLibraryAccess: {
        findFirst: vi.fn(),
      },
    },
  };

  let repo: LibraryRepository;

  beforeEach(() => {
    vi.resetAllMocks();
    repo = new LibraryRepository(db as any);

    db.transaction.mockImplementation(async (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx));
    txUpdate.mockImplementation(() => ({ set: txUpdateSet }));
    txUpdateSet.mockReturnValue({ where: txUpdateWhere });
    txUpdateWhere.mockResolvedValue(undefined);
  });

  it('updateDisplayOrders updates each library order entry in one transaction', async () => {
    await repo.updateDisplayOrders([
      { id: 1, displayOrder: 5 },
      { id: 2, displayOrder: 6 },
    ]);

    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(txUpdate).toHaveBeenCalledTimes(2);
    expect(txUpdateSet).toHaveBeenNthCalledWith(1, { displayOrder: 5 });
    expect(txUpdateSet).toHaveBeenNthCalledWith(2, { displayOrder: 6 });
  });

  it('findAll counts only present books while retaining empty libraries', async () => {
    const orderBy = vi.fn().mockResolvedValue([]);
    const groupBy = vi.fn().mockReturnValue({ orderBy });
    const where = vi.fn().mockReturnValue({ groupBy });
    const leftJoin = vi.fn().mockReturnValue({ where });
    const from = vi.fn().mockReturnValue({ leftJoin });
    db.select.mockReturnValue({ from });

    await repo.findAll();

    expect(leftJoin).toHaveBeenCalledWith(books, {
      op: 'and',
      clauses: [
        { op: 'eq', left: books.libraryId, right: libraries.id },
        { op: 'eq', left: books.status, right: LIBRARY_BOOK_STATUS_PRESENT },
      ],
    });
    expect(where).toHaveBeenCalledWith({ op: 'eq', left: libraries.type, right: 'books' });
    expect(db.select.mock.calls[0][0]).not.toHaveProperty('accessLevel');
  });

  it('findAllForUser includes file rename eligibility and counts only present books', async () => {
    const orderBy = vi.fn().mockResolvedValue([]);
    const groupBy = vi.fn().mockReturnValue({ orderBy });
    const where = vi.fn().mockReturnValue({ groupBy });
    const leftJoin = vi.fn().mockReturnValue({ where });
    const innerJoin = vi.fn().mockReturnValue({ leftJoin });
    const from = vi.fn().mockReturnValue({ innerJoin });
    db.select.mockReturnValue({ from });

    await repo.findAllForUser(42);

    expect(db.select).toHaveBeenCalledWith(
      expect.objectContaining({
        fileRenameEnabled: libraries.fileRenameEnabled,
      }),
    );
    expect(leftJoin).toHaveBeenCalledWith(books, {
      op: 'and',
      clauses: [
        { op: 'eq', left: books.libraryId, right: libraries.id },
        { op: 'eq', left: books.status, right: LIBRARY_BOOK_STATUS_PRESENT },
      ],
    });
    expect(orderBy).toHaveBeenCalledWith(libraries.displayOrder, libraries.name);
    expect(where).toHaveBeenCalledWith({ op: 'eq', left: libraries.type, right: 'books' });
  });

  it('findAutoScanSchedules selects only libraries with a configured expression', async () => {
    const orderBy = vi.fn().mockResolvedValue([{ id: 4, autoScanCronExpression: '0 4 * * *' }]);
    const where = vi.fn().mockReturnValue({ orderBy });
    const from = vi.fn().mockReturnValue({ where });
    db.select.mockReturnValue({ from });

    await expect(repo.findAutoScanSchedules()).resolves.toEqual([{ id: 4, autoScanCronExpression: '0 4 * * *' }]);

    expect(db.select).toHaveBeenCalledWith({
      id: libraries.id,
      autoScanCronExpression: libraries.autoScanCronExpression,
    });
    expect(where).toHaveBeenCalledWith({ op: 'isNotNull', value: libraries.autoScanCronExpression });
    expect(orderBy).toHaveBeenCalledWith(libraries.id);
  });

  it('orders folders by creation time with an id tie-breaker', async () => {
    const byLibraryOrderBy = vi.fn().mockResolvedValue([]);
    const byLibraryWhere = vi.fn().mockReturnValue({ orderBy: byLibraryOrderBy });
    const byLibraryFrom = vi.fn().mockReturnValue({ where: byLibraryWhere });
    db.select.mockReturnValueOnce({ from: byLibraryFrom });

    await repo.findFoldersByLibrary(7);

    expect(byLibraryOrderBy).toHaveBeenCalledWith(libraryFolders.createdAt, libraryFolders.id);

    const allOrderBy = vi.fn().mockResolvedValue([]);
    const allFrom = vi.fn().mockReturnValue({ orderBy: allOrderBy });
    db.select.mockReturnValueOnce({ from: allFrom });

    await repo.findAllFolders();

    expect(allOrderBy).toHaveBeenCalledWith(libraryFolders.libraryId, libraryFolders.createdAt, libraryFolders.id);

    const scopedOrderBy = vi.fn().mockResolvedValue([]);
    const scopedWhere = vi.fn().mockReturnValue({ orderBy: scopedOrderBy });
    const scopedFrom = vi.fn().mockReturnValue({ where: scopedWhere });
    db.select.mockReturnValueOnce({ from: scopedFrom });

    await repo.findFoldersByLibraryIds([7, 8]);

    expect(scopedOrderBy).toHaveBeenCalledWith(libraryFolders.libraryId, libraryFolders.createdAt, libraryFolders.id);

    const pathsOrderBy = vi.fn().mockResolvedValue([]);
    const pathsInnerJoin = vi.fn().mockReturnValue({ orderBy: pathsOrderBy });
    const pathsFrom = vi.fn().mockReturnValue({ innerJoin: pathsInnerJoin });
    db.select.mockReturnValueOnce({ from: pathsFrom });

    await repo.findAllFolderPaths();

    expect(pathsOrderBy).toHaveBeenCalledWith(libraries.displayOrder, libraries.name, libraryFolders.createdAt, libraryFolders.id);
  });

  it('getStats aggregates counts, sizes, and format map', async () => {
    const countChain = {
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([{ count: 3 }]),
      }),
    };

    const formatChain = {
      from: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            groupBy: vi.fn().mockResolvedValue([
              { format: 'epub', count: 2, totalSize: '3000' },
              { format: 'pdf', count: 1, totalSize: '700' },
            ]),
          }),
        }),
      }),
    };

    db.select.mockReturnValueOnce(countChain as any).mockReturnValueOnce(formatChain as any);

    const stats = await repo.getStats(9);

    expect(stats).toEqual({
      totalBooks: 3,
      totalSizeBytes: 3700,
      formatCounts: { epub: 2, pdf: 1 },
    });
  });

  it('getStatsForLibraries aggregates every library in two queries', async () => {
    const countChain = {
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          groupBy: vi.fn().mockResolvedValue([
            { libraryId: 1, count: 3 },
            { libraryId: 2, count: 1 },
          ]),
        }),
      }),
    };

    const formatChain = {
      from: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            groupBy: vi.fn().mockResolvedValue([
              { libraryId: 1, format: 'epub', count: 2, totalSize: '3000' },
              { libraryId: 1, format: 'pdf', count: 1, totalSize: '700' },
              { libraryId: 2, format: 'cbz', count: 1, totalSize: '500' },
            ]),
          }),
        }),
      }),
    };

    db.select.mockReturnValueOnce(countChain as any).mockReturnValueOnce(formatChain as any);

    const stats = await repo.getStatsForLibraries([1, 2, 3]);

    expect(db.select).toHaveBeenCalledTimes(2);
    expect(stats.get(1)).toEqual({ totalBooks: 3, totalSizeBytes: 3700, formatCounts: { epub: 2, pdf: 1 } });
    expect(stats.get(2)).toEqual({ totalBooks: 1, totalSizeBytes: 500, formatCounts: { cbz: 1 } });
    // A library with no present books still gets an entry, so the caller never has to guess.
    expect(stats.get(3)).toEqual({ totalBooks: 0, totalSizeBytes: 0, formatCounts: {} });
  });

  it('getStatsForLibraries issues no query for an empty id list', async () => {
    await expect(repo.getStatsForLibraries([])).resolves.toEqual(new Map());
    expect(db.select).not.toHaveBeenCalled();
  });

  function mockCreateInsertChains(options: { accessError?: Error; libraryType?: 'books' | 'podcasts' } = {}) {
    const libraryType = options.libraryType ?? 'podcasts';
    const libraryReturning = vi.fn().mockResolvedValue([{ id: 3, name: 'Main', type: libraryType }]);
    const libraryValues = vi.fn().mockReturnValue({ returning: libraryReturning });
    const accessConflict = options.accessError ? vi.fn().mockRejectedValue(options.accessError) : vi.fn().mockResolvedValue(undefined);
    const accessValues = vi.fn().mockReturnValue({ onConflictDoUpdate: accessConflict });
    const folderReturning = vi.fn().mockResolvedValue([{ id: 9, libraryId: 3, path: '/books', role: 'downloads' }]);
    const folderValues = vi.fn().mockReturnValue({ returning: folderReturning });
    const settingsConflict = vi.fn().mockResolvedValue(undefined);
    const settingsValues = vi.fn().mockReturnValue({ onConflictDoNothing: settingsConflict });

    txInsert.mockImplementation((table: unknown) => {
      if (table === libraries) return { values: libraryValues };
      if (table === userLibraryAccess) return { values: accessValues };
      if (table === libraryFolders) return { values: folderValues };
      if (table === podcastLibrarySettings) return { values: settingsValues };
      throw new Error('unexpected table');
    });

    return { libraryReturning, libraryValues, accessConflict, accessValues, folderReturning, folderValues, settingsConflict, settingsValues };
  }

  it('createWithOwnerAccess writes the library, owner access, folders, and podcast settings in one transaction', async () => {
    const chains = mockCreateInsertChains();

    const result = await repo.createWithOwnerAccess({ name: 'Main', type: 'podcasts' }, 7, [{ path: '/books', role: 'downloads' }]);

    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(txInsert).toHaveBeenNthCalledWith(1, libraries);
    expect(txInsert).toHaveBeenNthCalledWith(2, userLibraryAccess);
    expect(txInsert).toHaveBeenNthCalledWith(3, libraryFolders);
    expect(txInsert).toHaveBeenNthCalledWith(4, podcastLibrarySettings);
    expect(chains.libraryValues).toHaveBeenCalledWith({ name: 'Main', type: 'podcasts' });
    expect(chains.accessValues).toHaveBeenCalledWith({ libraryId: 3, userId: 7, accessLevel: 'owner' });
    expect(chains.accessConflict).toHaveBeenCalledWith({
      target: [userLibraryAccess.libraryId, userLibraryAccess.userId],
      set: { accessLevel: 'owner' },
    });
    expect(chains.folderValues).toHaveBeenCalledWith([{ libraryId: 3, path: '/books', role: 'downloads' }]);
    expect(chains.settingsValues).toHaveBeenCalledWith({ libraryId: 3 });
    expect(result).toEqual({
      library: { id: 3, name: 'Main', type: 'podcasts' },
      folders: [{ id: 9, libraryId: 3, path: '/books', role: 'downloads' }],
    });
    expect(db.insert).not.toHaveBeenCalled();
  });

  it('createWithOwnerAccess does not write podcast settings for a book library', async () => {
    mockCreateInsertChains({ libraryType: 'books' });

    await repo.createWithOwnerAccess({ name: 'Main', type: 'books' }, 7, [{ path: '/books', role: 'downloads' }]);

    expect(txInsert).toHaveBeenCalledTimes(3);
    expect(txInsert).not.toHaveBeenCalledWith(podcastLibrarySettings);
  });

  it('createWithOwnerAccess aborts the single transaction when owner access fails', async () => {
    mockCreateInsertChains({ accessError: new Error('owner grant failed') });

    await expect(repo.createWithOwnerAccess({ name: 'Main' }, 7, [{ path: '/books', role: 'downloads' }])).rejects.toThrow('owner grant failed');

    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(txInsert).toHaveBeenCalledTimes(2);
    expect(txInsert).not.toHaveBeenCalledWith(libraryFolders);
    expect(txInsert).not.toHaveBeenCalledWith(podcastLibrarySettings);
    expect(db.insert).not.toHaveBeenCalled();
  });

  it('grantAccess upserts the user library access row', async () => {
    const onConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
    const values = vi.fn().mockReturnValue({ onConflictDoUpdate });
    db.insert.mockReturnValue({ values });

    await repo.grantAccess(3, 7, 'owner');

    expect(values).toHaveBeenCalledWith({ libraryId: 3, userId: 7, accessLevel: 'owner' });
    expect(onConflictDoUpdate).toHaveBeenCalledWith({
      target: [userLibraryAccess.libraryId, userLibraryAccess.userId],
      set: { accessLevel: 'owner' },
    });
  });

  it('hasUserAccess returns false when no access row exists', async () => {
    (db.query.userLibraryAccess.findFirst as vi.Mock).mockResolvedValue(undefined);

    await expect(repo.hasUserAccess(1, 2)).resolves.toBe(false);
  });

  it('getStats throws when totalSizeBytes exceeds safe integer range', async () => {
    const countChain = {
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue([{ count: 1 }]),
      }),
    };

    const formatChain = {
      from: vi.fn().mockReturnValue({
        innerJoin: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            groupBy: vi.fn().mockResolvedValue([{ format: 'epub', count: 1, totalSize: '9007199254740992' }]),
          }),
        }),
      }),
    };

    db.select.mockReturnValueOnce(countChain as any).mockReturnValueOnce(formatChain as any);

    await expect(repo.getStats(9)).rejects.toThrow('totalSizeBytes exceeds Number.MAX_SAFE_INTEGER');
  });
});
