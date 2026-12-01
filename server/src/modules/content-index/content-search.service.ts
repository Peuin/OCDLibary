import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { sql, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { buildContentFilterClauses } from '../../common/utils/content-filter-sql.utils';
import { DB } from '../../db';
import * as schema from '../../db/schema';
import { LibraryService } from '../library/library.service';
import type { RequestUser } from '../../common/types/request-user';
import { EmbeddingClient } from './embedding-client.service';
import { ContentIndexOrchestrator } from './content-index-orchestrator.service';

type Db = NodePgDatabase<typeof schema>;
type Candidate = {
  chunkId: number;
  bookFileId: number;
  bookId: number;
  libraryId: number;
  seq: number;
  spineIndex: number | null;
  charOffset: number | null;
  pageIndex: number | null;
  charCount: number;
  text: string;
  title: string;
  authors: string[];
  format: string;
  rankFold: number;
  exactMatch: boolean;
};
type BookGroup = { first: Candidate; score: number; chunks: Candidate[] };
const MAX_CANDIDATES = 5000;
const MAX_VECTOR_CANDIDATES = 200;
const MAX_HITS_PER_BOOK = 3;
const MAX_PAGE_SIZE = 100;

@Injectable()
export class ContentSearchService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly libraryService: LibraryService,
    private readonly embeddings: EmbeddingClient,
    private readonly orchestrator: ContentIndexOrchestrator,
  ) {}

  async search(user: RequestUser, q: string, mode: 'keyword' | 'hybrid', libraryId: number | undefined, page: number, pageSize: number) {
    const query = typeof q === 'string' ? q.normalize('NFC').trim() : '';
    if (query.length < 2 || query.length > 200) throw new BadRequestException('q must be 2-200 characters');
    if (!['keyword', 'hybrid'].includes(mode)) throw new BadRequestException('mode must be keyword or hybrid');
    if (!Number.isInteger(page) || page < 1) throw new BadRequestException('page must be a positive integer');
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE)
      throw new BadRequestException(`pageSize must be between 1 and ${MAX_PAGE_SIZE}`);
    await this.orchestrator.refreshConfig();
    if (!this.orchestrator.isEnabled()) return this.emptyResponse(query, mode, page, pageSize);

    const accessible = await this.libraryService.findAccessibleLibraryIds(user);
    const libraryIds = libraryId === undefined ? accessible : accessible.includes(libraryId) ? [libraryId] : [];
    if (!libraryIds.length) return this.emptyResponse(query, mode, page, pageSize);

    const filterClauses = user.contentFilters ? buildContentFilterClauses(user.contentFilters, this.db) : [];
    const filterSql = filterClauses.length ? sql`and ${sql.join(filterClauses, sql` and `)}` : sql``;
    const hasDiacritics = /\p{Diacritic}/u.test(query.normalize('NFD'));
    const keywordCandidates = await this.fetchKeywordCandidates(query, libraryIds, filterSql, hasDiacritics);
    const totalIsCapped = keywordCandidates.length > MAX_CANDIDATES;
    const keywordTop = keywordCandidates.slice(0, MAX_CANDIDATES);
    let effectiveMode: 'keyword' | 'hybrid' = mode;
    let degraded = false;
    let vectorCandidates: Candidate[] = [];
    if (mode === 'hybrid') {
      try {
        if (!(await this.embeddings.healthcheck())) throw new Error('embedding_sidecar_unavailable');
        const vector = await this.embeddings.embedQuery(query);
        vectorCandidates = await this.fetchVectorCandidates(vector, libraryIds, filterSql);
      } catch {
        effectiveMode = 'keyword';
        degraded = true;
      }
    }

    const ranked =
      effectiveMode === 'hybrid'
        ? this.rankHybrid(keywordTop, vectorCandidates, hasDiacritics)
        : keywordTop.map((candidate) => ({ candidate, score: this.keywordScore(candidate, hasDiacritics) }));
    const groups = this.groupByFile(ranked);
    const totalBooks = groups.length;
    const currentPage = groups.slice((page - 1) * pageSize, page * pageSize);
    const pageCandidates = currentPage.flatMap((group) => group.chunks);
    const snippets = await this.createSnippets(pageCandidates, query);
    const items = currentPage.map(({ first, score, chunks }) => ({
      bookId: first.bookId,
      bookFileId: first.bookFileId,
      title: first.title,
      authors: first.authors ?? [],
      format: first.format,
      score,
      hits: chunks.map((chunk) => ({
        chunkId: chunk.chunkId,
        snippet: sanitizeHeadline(snippets.get(chunk.chunkId) ?? chunk.text),
        location:
          chunk.format.toLowerCase() === 'pdf'
            ? { type: 'pdf', pageIndex: chunk.pageIndex ?? 0, charIndex: chunk.charOffset ?? 0, charCount: chunk.charCount }
            : chunk.format.toLowerCase() === 'txt'
              ? { type: 'txt', charOffset: chunk.charOffset ?? 0, quote: chunk.text.slice(0, 160) }
              : { type: 'epub', spineIndex: chunk.spineIndex ?? 0, charOffset: chunk.charOffset ?? 0, quote: chunk.text.slice(0, 160) },
      })),
    }));
    return { query, mode: effectiveMode, degraded, page, pageSize, totalBooks, totalIsCapped, items };
  }

  private async fetchKeywordCandidates(query: string, libraryIds: number[], filters: SQL, hasDiacritics: boolean): Promise<Candidate[]> {
    const result = await this.db.execute<Candidate>(sql`
      select c.id as "chunkId", c.book_file_id as "bookFileId", c.book_id as "bookId", c.library_id as "libraryId",
             c.seq, c.spine_index as "spineIndex", c.char_offset as "charOffset", c.page_index as "pageIndex",
             c.char_count as "charCount", c.text, coalesce(bm.title, '') as title,
             coalesce((select array_agg(a.name order by ba.display_order, ba.author_id)
                       from book_authors ba join authors a on a.id = ba.author_id where ba.book_id = books.id), '{}'::text[]) as authors,
             coalesce(bf.format, '') as format,
             ts_rank_cd(c.tsv_fold, phraseto_tsquery('simple', bookorbit_unaccent(lower(${query}))))::float8 as "rankFold",
             (c.tsv_exact @@ phraseto_tsquery('simple', lower(${query}))) as "exactMatch"
      from book_content_chunks c
      join books on books.id = c.book_id
      join book_files bf on bf.id = c.book_file_id
      left join book_metadata bm on bm.book_id = books.id
      where c.library_id = any(${libraryIds}::integer[])
        and c.tsv_fold @@ phraseto_tsquery('simple', bookorbit_unaccent(lower(${query})))
        ${filters}
      order by ${hasDiacritics ? sql`(c.tsv_exact @@ phraseto_tsquery('simple', lower(${query}))) desc,` : sql``}
               ts_rank_cd(c.tsv_fold, phraseto_tsquery('simple', bookorbit_unaccent(lower(${query})))) desc,
               c.book_file_id, c.seq
      limit ${MAX_CANDIDATES + 1}
    `);
    return result.rows.map((row) => ({ ...row, chunkId: Number(row.chunkId) }));
  }

  private async fetchVectorCandidates(vector: number[], libraryIds: number[], filters: SQL): Promise<Candidate[]> {
    const encoded = `[${vector.join(',')}]`;
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`set local hnsw.ef_search = 60`);
      const result = await tx.execute<Candidate>(sql`
        select c.id as "chunkId", c.book_file_id as "bookFileId", c.book_id as "bookId", c.library_id as "libraryId",
               c.seq, c.spine_index as "spineIndex", c.char_offset as "charOffset", c.page_index as "pageIndex",
               c.char_count as "charCount", c.text, coalesce(bm.title, '') as title,
               coalesce((select array_agg(a.name order by ba.display_order, ba.author_id)
                         from book_authors ba join authors a on a.id = ba.author_id where ba.book_id = books.id), '{}'::text[]) as authors,
               coalesce(bf.format, '') as format, 0::float8 as "rankFold",
               false as "exactMatch", (bce.embedding <=> ${encoded}::halfvec)::float8 as distance
        from book_content_embeddings bce
        join book_content_chunks c on c.id = bce.chunk_id
        join books on books.id = c.book_id
        join book_files bf on bf.id = c.book_file_id
        left join book_metadata bm on bm.book_id = books.id
        where c.library_id = any(${libraryIds}::integer[])
          ${filters}
        order by bce.embedding <=> ${encoded}::halfvec
        limit ${MAX_VECTOR_CANDIDATES}
      `);
      return result.rows.map((row) => ({ ...row, chunkId: Number(row.chunkId) }));
    });
  }

  private keywordScore(candidate: Candidate, hasDiacritics: boolean): number {
    return candidate.rankFold + (hasDiacritics && candidate.exactMatch ? 1 : 0);
  }

  private rankHybrid(keyword: Candidate[], vector: Candidate[], hasDiacritics: boolean): Array<{ candidate: Candidate; score: number }> {
    const scores = new Map<number, number>();
    for (const list of [keyword, vector]) {
      list.forEach((candidate, index) => scores.set(candidate.chunkId, (scores.get(candidate.chunkId) ?? 0) + 1 / (60 + index + 1)));
    }
    for (const candidate of keyword) {
      if (hasDiacritics && candidate.exactMatch) scores.set(candidate.chunkId, (scores.get(candidate.chunkId) ?? 0) + 1);
    }
    const byId = new Map([...keyword, ...vector].map((candidate) => [candidate.chunkId, candidate]));
    return [...scores].map(([id, score]) => ({ candidate: byId.get(id)!, score })).sort((a, b) => b.score - a.score);
  }

  private groupByFile(ranked: Array<{ candidate: Candidate; score: number }>): BookGroup[] {
    const grouped = new Map<number, BookGroup>();
    for (const { candidate, score } of ranked) {
      const group = grouped.get(candidate.bookFileId);
      if (!group) grouped.set(candidate.bookFileId, { first: candidate, score, chunks: [candidate] });
      else {
        if (group.chunks.length < MAX_HITS_PER_BOOK) group.chunks.push(candidate);
        if (score > group.score) {
          group.score = score;
          group.first = candidate;
        }
      }
    }
    return [...grouped.values()].sort((a, b) => b.score - a.score || a.first.bookFileId - b.first.bookFileId);
  }

  private async createSnippets(candidates: Candidate[], query: string): Promise<Map<number, string>> {
    if (!candidates.length) return new Map();
    const ids = [...new Set(candidates.map((candidate) => candidate.chunkId))];
    const result = await this.db.execute<{ id: number; snippet: string }>(sql`
      select id, ts_headline('simple', text,
        phraseto_tsquery('simple', bookorbit_unaccent(lower(${query}))),
        'StartSel=<mark>, StopSel=</mark>, MaxFragments=2, MinWords=8, MaxWords=24') as snippet
      from book_content_chunks where id = any(${ids}::bigint[])
    `);
    return new Map(result.rows.map((row) => [Number(row.id), row.snippet]));
  }

  private emptyResponse(query: string, mode: 'keyword' | 'hybrid', page: number, pageSize: number) {
    return { query, mode, degraded: false, page, pageSize, totalBooks: 0, totalIsCapped: false, items: [] };
  }
}

export function sanitizeHeadline(value: string): string {
  return value.replace(/<[^>]*>/g, (tag) => {
    if (/^<mark\s*>$/i.test(tag)) return '<mark>';
    if (/^<\/mark\s*>$/i.test(tag)) return '</mark>';
    return tag.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  });
}
