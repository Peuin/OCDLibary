export type ContentSearchMode = "keyword" | "hybrid";
export interface ContentSearchPdfLocation {
    type: "pdf";
    pageIndex: number;
    charIndex: number;
    charCount: number;
}
export interface ContentSearchEpubLocation {
    type: "epub";
    spineIndex: number;
    charOffset: number;
    quote: string;
}
export interface ContentSearchTextLocation {
    type: "txt";
    charOffset: number;
    quote?: string;
}
export type ContentSearchLocation = ContentSearchPdfLocation | ContentSearchEpubLocation | ContentSearchTextLocation;
export interface ContentSearchHit {
    chunkId: number;
    snippet: string;
    location: ContentSearchLocation;
}
export interface ContentSearchItem {
    bookId: number;
    bookFileId: number;
    title: string;
    authors: string[];
    format: string;
    score: number;
    hits: ContentSearchHit[];
}
export interface ContentSearchResponse {
    query: string;
    mode: ContentSearchMode;
    degraded: boolean;
    page: number;
    pageSize: number;
    totalBooks: number;
    totalIsCapped: boolean;
    items: ContentSearchItem[];
}
export type ContentIndexFileStatus = "pending" | "processing" | "indexed" | "failed" | "unsupported" | "skipped";
export type ContentIndexEmbedStatus = "pending" | "processing" | "indexed" | "failed" | "skipped";
export type ContentIndexStatusCounts = Record<ContentIndexFileStatus, number>;
export type ContentIndexEmbedStatusCounts = Record<ContentIndexEmbedStatus, number>;
export interface ContentIndexStatusResponse {
    libraryId: number | null;
    enabled: boolean;
    paused: boolean;
    counts: Partial<ContentIndexStatusCounts>;
    embedCounts: Partial<ContentIndexEmbedStatusCounts>;
    totalFiles: number;
    processedFiles: number;
    progressPercent: number;
    updatedAt?: string | null;
}
export interface ContentIndexFileItem {
    bookFileId: number;
    bookId: number;
    libraryId: number;
    title: string;
    authors: string[];
    format: string;
    status: ContentIndexFileStatus;
    embedStatus: ContentIndexEmbedStatus;
    reason?: string | null;
    lastError?: string | null;
    attemptCount: number;
    chunkCount: number;
    updatedAt?: string | null;
}
export interface ContentIndexFilesResponse {
    page: number;
    pageSize: number;
    total: number;
    items: ContentIndexFileItem[];
}
//# sourceMappingURL=content-search.d.ts.map