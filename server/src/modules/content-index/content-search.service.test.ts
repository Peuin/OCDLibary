import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestUser } from '../../common/types/request-user';
import { ContentSearchService, sanitizeHeadline } from './content-search.service';

const user = {
  id: 12,
  isSuperuser: false,
  permissions: [],
  contentFilters: { includeTagIds: [], includeGenreIds: [], excludeTagIds: [], excludeGenreIds: [] },
} as unknown as RequestUser;
function candidate(overrides: Record<string, unknown> = {}) {
  return {
    chunkId: 1,
    bookFileId: 10,
    bookId: 5,
    libraryId: 2,
    seq: 0,
    spineIndex: 1,
    charOffset: 20,
    pageIndex: null,
    charCount: 25,
    text: 'Bà ngoại kể chuyện',
    title: 'Test title',
    authors: ['Author'],
    format: 'epub',
    rankFold: 0.1,
    exactMatch: false,
    ...overrides,
  };
}

describe('ContentSearchService', () => {
  let db: any;
  let libraryService: any;
  let embeddings: any;
  let orchestrator: any;
  let service: ContentSearchService;

  beforeEach(() => {
    db = { execute: vi.fn().mockResolvedValue({ rows: [] }), transaction: vi.fn() };
    libraryService = { findAccessibleLibraryIds: vi.fn().mockResolvedValue([2]) };
    embeddings = { healthcheck: vi.fn().mockResolvedValue(true), embedQuery: vi.fn().mockResolvedValue(Array(384).fill(0.1)) };
    orchestrator = { isEnabled: vi.fn().mockReturnValue(true), refreshConfig: vi.fn().mockResolvedValue(undefined) };
    service = new ContentSearchService(db, libraryService, embeddings, orchestrator);
  });

  it('normalizes NFC and executes real keyword search with snippet only after selecting a page', async () => {
    db.execute
      .mockResolvedValueOnce({ rows: [candidate({ exactMatch: true })] })
      .mockResolvedValueOnce({ rows: [{ id: 1, snippet: '<mark>Bà ngoại</mark> kể' }] });
    const result = await service.search(user, 'Ba\u0300 ngoa\u0323i', 'keyword', undefined, 1, 20);
    expect(result.query).toBe('Bà ngoại'.normalize('NFC'));
    expect(result.items[0]).toMatchObject({ bookId: 5, title: 'Test title', authors: ['Author'] });
    expect(result.items[0]?.hits[0]?.snippet).toBe('<mark>Bà ngoại</mark> kể');
    const query = db.execute.mock.calls[0]?.[0];
    expect(query.queryChunks.map((part: any) => part.value ?? '').join(' ')).toContain('bookorbit_unaccent');
  });

  it('ranks exact-diacritic matches above folded-only matches and uses RRF for hybrid lists', () => {
    const exact = candidate({ chunkId: 1, exactMatch: true, rankFold: 0.1 });
    const folded = candidate({ chunkId: 2, exactMatch: false, rankFold: 0.9 });
    const results = (service as any).rankHybrid([folded, exact], [folded], true);
    expect(results[0].candidate.chunkId).toBe(1);
    expect(results[0].score).toBeGreaterThan(results[1].score);
    expect((service as any).keywordScore(exact, true)).toBeGreaterThan((service as any).keywordScore(folded, true));
  });

  it('falls back to keyword results and marks degraded when the sidecar is unavailable', async () => {
    embeddings.healthcheck.mockResolvedValue(false);
    db.execute.mockResolvedValueOnce({ rows: [candidate()] }).mockResolvedValueOnce({ rows: [{ id: 1, snippet: 'match' }] });
    const result = await service.search(user, 'long thuong', 'hybrid', undefined, 1, 20);
    expect(result).toMatchObject({ mode: 'keyword', degraded: true, totalBooks: 1 });
    expect(embeddings.embedQuery).not.toHaveBeenCalled();
  });

  it('does not query or count a library the user cannot access', async () => {
    const result = await service.search(user, 'private text', 'keyword', 999, 1, 20);
    expect(result.items).toEqual([]);
    expect(db.execute).not.toHaveBeenCalled();
  });

  it('escapes script and all non-mark HTML while keeping safe mark tags', () => {
    expect(sanitizeHeadline('plain <script>alert(1)</script><mark onclick="x">hit</mark><mark>safe</mark>')).toBe(
      'plain &lt;script&gt;alert(1)&lt;/script&gt;&lt;mark onclick="x"&gt;hit</mark><mark>safe</mark>',
    );
  });
});
