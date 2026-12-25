import type { BookCard } from "./book";

export const SCROLLER_TYPE = {
  RECENTLY_ADDED: "recently-added",
  CONTINUE_READING: "continue-reading",
  CONTINUE_LISTENING: "continue-listening",
  CONTINUE_PODCASTS: "continue-podcasts",
  WANT_TO_READ: "want-to-read",
  UP_NEXT_IN_SERIES: "up-next-in-series",
  RANDOM: "random",
  SMART_SCOPE: "smart-scope",
  FEATURED_SHELF: "featured-shelf",
} as const;

export type ScrollerType = (typeof SCROLLER_TYPE)[keyof typeof SCROLLER_TYPE];
export const SCROLLER_TYPES = Object.values(
  SCROLLER_TYPE,
) as ReadonlyArray<ScrollerType>;

/**
 * Shelves whose rows are books, which is every shelf `GET /dashboard/scrollers/:type` can serve.
 * Podcast shelves resolve through the podcast module's own cross-library endpoint instead, so the
 * dashboard route rejects them rather than reaching into podcast tables.
 */
export const BOOK_SCROLLER_TYPE = {
  RECENTLY_ADDED: SCROLLER_TYPE.RECENTLY_ADDED,
  CONTINUE_READING: SCROLLER_TYPE.CONTINUE_READING,
  CONTINUE_LISTENING: SCROLLER_TYPE.CONTINUE_LISTENING,
  WANT_TO_READ: SCROLLER_TYPE.WANT_TO_READ,
  UP_NEXT_IN_SERIES: SCROLLER_TYPE.UP_NEXT_IN_SERIES,
  RANDOM: SCROLLER_TYPE.RANDOM,
  SMART_SCOPE: SCROLLER_TYPE.SMART_SCOPE,
  FEATURED_SHELF: SCROLLER_TYPE.FEATURED_SHELF,
} as const;

export type BookScrollerType =
  (typeof BOOK_SCROLLER_TYPE)[keyof typeof BOOK_SCROLLER_TYPE];
export const BOOK_SCROLLER_TYPES = Object.values(
  BOOK_SCROLLER_TYPE,
) as ReadonlyArray<BookScrollerType>;

export const PODCAST_SCROLLER_TYPES = [
  SCROLLER_TYPE.CONTINUE_PODCASTS,
] as const;
export type PodcastScrollerType = (typeof PODCAST_SCROLLER_TYPES)[number];

export function isPodcastScrollerType(
  type: ScrollerType,
): type is PodcastScrollerType {
  return (PODCAST_SCROLLER_TYPES as ReadonlyArray<ScrollerType>).includes(type);
}

export const DASHBOARD_SCROLLER_BATCH_MAX = 8;

// The server rejects a larger per-shelf limit. Shared so the client can size a
// multi-row shelf without guessing the ceiling it will be validated against.
export const DASHBOARD_SCROLLER_MAX_LIMIT = 50;

/**
 * The single-shelf response for `GET /dashboard/scrollers/:type`.
 *
 * `total` is the size of the set the shelf speaks for, not how many books came back, so a shelf
 * capped at its limit can say what it is a window onto. What that set is belongs to the shelf:
 * the continue rows count what is in progress, `want-to-read` counts the list, and
 * `recently-added` counts this calendar month rather than the whole library, because how many
 * books you own is a different question and the library widget already answers it. Clients label
 * the figure per shelf for that reason.
 *
 * It is deliberately nullable: two shelves cannot answer it for a price worth paying, and no
 * number is better than a wrong one.
 * `up-next-in-series` would have to materialise its recursive CTE in full, and `random` would
 * anti-join the whole library to count a pool it only ever samples. Both send null, and a client
 * shows nothing rather than falling back to `books.length`, which is only the limit it asked for.
 *
 * The batch route deliberately does not carry this. Only the single-shelf route is asked for a
 * total today, and putting one on the batch would charge every shelf on the web dashboard for a
 * count query nothing there renders.
 */
export interface DashboardScrollerResponse {
  books: BookCard[];
  total: number | null;
}

export interface DashboardScrollerBatchItem {
  id: string;
  type: BookScrollerType;
  limit: number;
  smartScopeId?: number;
  featuredShelfId?: number;
}

export interface DashboardScrollerBatchRequest {
  items: DashboardScrollerBatchItem[];
}

export interface DashboardScrollerBatchResult {
  id: string;
  books: BookCard[];
  failed: boolean;
}

export interface DashboardScrollerBatchResponse {
  items: DashboardScrollerBatchResult[];
}

export interface ScrollerConfig {
  id: string;
  type: ScrollerType;
  label: string;
  enabled: boolean;
  order: number;
  // Books per row. The shelf fetches `limit * rows`, capped at DASHBOARD_SCROLLER_MAX_LIMIT.
  limit: number;
  rows: number;
  smartScopeId?: number;
}

export const DASHBOARD_SHELF_LAYOUTS = ["wide", "two-columns"] as const;
export type DashboardShelfLayoutValue =
  (typeof DASHBOARD_SHELF_LAYOUTS)[number];

/**
 * Dashboard shelves an administrator builds for every user. A shelf has a free-form title, an
 * optional saint card at its head, and only the books someone added to it by hand.
 */
export const DASHBOARD_FEATURED_SHELF_MAX = 12;
export const DASHBOARD_FEATURED_SHELF_TITLE_MAX = 80;
export const DASHBOARD_FEATURED_SHELF_SAINT_NAME_MAX = 120;
export const DASHBOARD_FEATURED_SHELF_ROWS_MAX = 3;
export const DASHBOARD_FEATURED_SHELF_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const DASHBOARD_SHELF_BOOKS_MAX = 50;

export interface DashboardFeaturedShelf {
  id: number;
  title: string;
  /** Name shown under the portrait, or null for a portrait alone. */
  saintName: string | null;
  /** Versioned URL of the portrait (3:4), or null when none was attached. */
  imageUrl: string | null;
  /** Rows the books take in the shelf's "view all" layout. */
  rows: number;
  displayOrder: number;
  /**
   * The public book collection the shelf is linked to, or null. A linked shelf shows that
   * collection's books, and adding or removing a book on either side changes both.
   */
  collectionId: number | null;
}

export interface CreateDashboardFeaturedShelfRequest {
  title: string;
  saintName?: string;
  rows?: number;
  collectionId?: number | null;
}

export interface UpdateDashboardFeaturedShelfRequest {
  title?: string;
  /** An empty string clears the name. */
  saintName?: string;
  rows?: number;
  /** null unlinks the shelf; it keeps a copy of the collection's books as its own. */
  collectionId?: number | null;
}

export interface ReorderDashboardFeaturedShelvesRequest {
  ids: number[];
}

export interface AddDashboardShelfBooksRequest {
  bookIds: number[];
}

export interface AddDashboardShelfBooksResponse {
  added: number;
}

/** The shelf arrangement an administrator saved for users who have not customized their own. */
export interface DashboardDefaultLayout {
  scrollers: ScrollerConfig[];
  shelfLayout: DashboardShelfLayoutValue;
}

export interface DashboardSharedConfig {
  featuredShelves: DashboardFeaturedShelf[];
  defaultLayout: DashboardDefaultLayout | null;
}

export const WIDGET_TYPE = {
  READING_STREAK: "reading-streak",
  CURRENTLY_READING: "currently-reading",
  READING_GOAL: "reading-goal",
  READING_DNA: "reading-dna",
  MONTHLY_CHALLENGE: "monthly-challenge",
  HIGHLIGHT_OF_THE_DAY: "highlight-of-the-day",
  NEGLECTED_GEMS: "neglected-gems",
  READING_RHYTHM: "reading-rhythm",
  DIVERSITY_SCORE: "diversity-score",
  LIBRARY_OVERVIEW: "library-overview",
  YEAR_PROJECTION: "year-projection",
  LONG_WAIT: "long-wait",
  HOA_THIEN_LIEN: "hoa-thien-lien",
  IMAGES: "images",
} as const;

export type WidgetType = (typeof WIDGET_TYPE)[keyof typeof WIDGET_TYPE];
export const WIDGET_TYPES = Object.values(
  WIDGET_TYPE,
) as ReadonlyArray<WidgetType>;

export interface WidgetConfig {
  id: string;
  type: WidgetType;
  enabled: boolean;
  order: number;
}

export interface DashboardConfig {
  readingGoal?: number;
  widgets?: WidgetConfig[];
  /** Limits dashboard shelves and book-derived widgets to these accessible libraries. Omitted means all accessible libraries. */
  libraryIds?: number[];
}

export interface ReadingGoalWidgetData {
  goalBooks: number | null;
  completedBooks: number;
  year: number;
}

export interface CurrentlyReadingBook {
  bookId: number;
  title: string | null;
  authors: string[];
  progress: number;
  hasCover: boolean;
  /** The book's primary file, whatever its format. */
  fileId: number | null;
  fileFormat: string | null;
  /**
   * The three ways a book can be resumed, resolved per book so a client can offer them without a
   * detail request each. The iOS home hero is the caller: one book, three possible modes, and the
   * primary file alone cannot say which exist. An audiobook-primary book still reports its best
   * readable file here, which is why this is not simply `fileId` again.
   */
  readFileId: number | null;
  readFileFormat: string | null;
  /** The EPUB carrying media overlays, when the book has one. Null means no read-along. */
  readAlongFileId: number | null;
  hasAudio: boolean;
}

export interface CurrentlyReadingWidgetData {
  books: CurrentlyReadingBook[];
}

export interface ReadingStreakWidgetData {
  currentStreak: number;
  longestStreak: number;
  lastSevenDays: boolean[];
}

export interface LibraryOverviewWidgetData {
  totalBooks: number;
  totalAuthors: number;
  totalSeries: number;
  totalStorageBytes: number;
  booksAddedThisYear: number;
}

export interface HighlightOfTheDayWidgetData {
  text: string;
  note: string | null;
  bookTitle: string | null;
  bookId: number;
  hasCover: boolean;
  chapterTitle: string | null;
  createdAt: string;
}

export type ChallengeType =
  | "short-read"
  | "genre-explorer"
  | "finish-oldest"
  | "streak-builder"
  | "new-author"
  | "page-milestone";

export interface MonthlyChallengeWidgetData {
  challengeType: ChallengeType;
  title: string;
  description: string;
  progress: number;
  target: number;
  completed: boolean;
  month: number;
  year: number;
}

export interface YearProjectionWidgetData {
  projectedBooks: number;
  projectedPages: number;
  projectedHours: number;
  booksCompletedYtd: number;
  daysRemaining: number;
  trend: "up" | "down" | "stable";
}

export interface NeglectedGem {
  bookId: number;
  title: string | null;
  hasCover: boolean;
  rating: number;
  waitingDays: number;
  genre: string | null;
}

export interface NeglectedGemsWidgetData {
  gems: NeglectedGem[];
}

export interface ReadingDnaWidgetData {
  archetype: string;
  lengthScore: number;
  varietyScore: number;
  rhythmScore: number;
  timeScore: number;
  speedScore: number;
  lengthLabel: string;
  varietyLabel: string;
  rhythmLabel: string;
  timeLabel: string;
  speedLabel: string;
  booksAnalyzed: number;
}

export interface LongWaitWidgetData {
  bookId: number;
  title: string | null;
  hasCover: boolean;
  addedAt: string;
  waitingDays: number;
  pageCount: number | null;
  genre: string | null;
  fileId: number | null;
  fileFormat: string | null;
}

export interface DiversityScoreWidgetData {
  score: number;
  label: string;
  genreScore: number;
  authorScore: number;
  eraScore: number;
  languageScore: number;
  booksAnalyzed: number;
}

export interface ReadingRhythmDay {
  date: string;
  readingSeconds: number;
}

export interface ReadingRhythmWidgetData {
  days: ReadingRhythmDay[];
  consistencyPercent: number;
  avgSecondsPerDay: number;
  activeDays: number;
  totalDays: number;
}

/** Maps each widget to the payload its endpoint returns, so the batch stays type-safe per widget. */
export interface WidgetDataByType {
  "reading-streak": ReadingStreakWidgetData;
  "currently-reading": CurrentlyReadingWidgetData;
  "reading-goal": ReadingGoalWidgetData;
  "reading-dna": ReadingDnaWidgetData;
  "monthly-challenge": MonthlyChallengeWidgetData;
  "highlight-of-the-day": HighlightOfTheDayWidgetData | null;
  "neglected-gems": NeglectedGemsWidgetData;
  "reading-rhythm": ReadingRhythmWidgetData;
  "diversity-score": DiversityScoreWidgetData;
  "library-overview": LibraryOverviewWidgetData;
  "year-projection": YearProjectionWidgetData;
  "long-wait": LongWaitWidgetData | null;
}

/** Widgets served by the batch endpoint. The image widgets rotate on their own schedule, so they load themselves. */
export type DataWidgetType = keyof WidgetDataByType;
export const DATA_WIDGET_TYPES = WIDGET_TYPES.filter(
  (type): type is DataWidgetType =>
    type !== WIDGET_TYPE.HOA_THIEN_LIEN && type !== WIDGET_TYPE.IMAGES,
);

export const DASHBOARD_WIDGET_BATCH_MAX = DATA_WIDGET_TYPES.length;

export interface DashboardWidgetBatchRequest {
  widgets: DataWidgetType[];
}

export interface DashboardWidgetBatchResult<
  T extends DataWidgetType = DataWidgetType,
> {
  type: T;
  data: WidgetDataByType[T] | null;
  // One widget that throws must not cost the other eleven their data.
  failed: boolean;
}

export interface DashboardWidgetBatchResponse {
  items: DashboardWidgetBatchResult[];
}

export const DASHBOARD_QUOTE_TEXT_MAX = 1000;
export const DASHBOARD_QUOTE_SOURCE_MAX = 120;
export const DASHBOARD_QUOTE_PAGE_SIZE_MAX = 100;
export const DASHBOARD_QUOTE_IMPORT_MAX_BYTES = 1024 * 1024;
export const DASHBOARD_QUOTE_IMPORT_MAX_ROWS = 5000;

export const DASHBOARD_QUOTE_EFFECTS = ["fade", "slide", "none"] as const;
export const DASHBOARD_QUOTE_INTERVALS = [
  0, 5, 10, 15, 30, 60, 120, 300,
] as const;

export interface DashboardQuoteRotation {
  effect: (typeof DASHBOARD_QUOTE_EFFECTS)[number];
  intervalSeconds: (typeof DASHBOARD_QUOTE_INTERVALS)[number];
}

export const DEFAULT_DASHBOARD_QUOTE_ROTATION: DashboardQuoteRotation = {
  effect: "fade",
  intervalSeconds: 0,
};

export interface DashboardQuote {
  id: number;
  text: string;
  source: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardQuoteDisplay {
  id: number;
  text: string;
  source: string;
}

export interface DashboardRandomQuoteResponse {
  quote: DashboardQuoteDisplay | null;
}

export interface DashboardQuotePage {
  items: DashboardQuote[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CreateDashboardQuoteRequest {
  text: string;
  source?: string;
  enabled?: boolean;
}

export interface UpdateDashboardQuoteRequest {
  text?: string;
  source?: string;
  enabled?: boolean;
}

export const DASHBOARD_QUOTE_IMPORT_ERROR_CODES = [
  "empty_text",
  "missing_source",
  "text_too_long",
  "source_too_long",
  "unclosed_quote",
  "too_many_columns",
  "invalid_enabled",
] as const;

export type DashboardQuoteImportErrorCode =
  (typeof DASHBOARD_QUOTE_IMPORT_ERROR_CODES)[number];

export interface DashboardQuoteImportLineError {
  /** 1-based line in the uploaded file where the bad row starts. */
  line: number;
  code: DashboardQuoteImportErrorCode;
}

export interface DashboardQuoteImportResult {
  imported: number;
  skippedDuplicates: number;
  errors: DashboardQuoteImportLineError[];
}
