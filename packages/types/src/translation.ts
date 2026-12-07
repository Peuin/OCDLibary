export type ParallelLayout = "split" | "tabs" | "interleaved";

export interface TranslationLanguage {
  code: string;
  name: string;
}

export interface TranslationStatus {
  enabled: boolean;
  languages: TranslationLanguage[];
}

export interface TranslationPreferences {
  targetLang: string;
  layout: ParallelLayout;
  syncScroll: boolean;
}

export interface TranslationSegmentInput {
  id: string;
  text: string;
}

export interface TranslationBatchRequest {
  bookFileId: number;
  targetLang: string;
  sourceLang?: string;
  segments: TranslationSegmentInput[];
}

export interface TranslationSegmentResult {
  id: string;
  text: string;
  cached: boolean;
}

export interface TranslationBatchResponse {
  segments: TranslationSegmentResult[];
}

export interface TranslationProvider {
  id: number;
  name: string;
  type: "openai-compatible";
  baseUrl: string;
  model: string;
  isDefault: boolean;
  maxConcurrency: number;
  hasApiKey: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TranslationProviderInput {
  name: string;
  baseUrl: string;
  model: string;
  apiKey?: string;
  isDefault?: boolean;
  maxConcurrency?: number;
}

export interface TranslationProviderTestResult {
  ok: boolean;
  text?: string | null;
  error?: string | null;
  durationMs?: number | null;
}

export type BookTranslationJobStatus =
  "pending" | "processing" | "ready" | "failed" | "cancelled";

export interface BookTranslationJob {
  id: number;
  bookFileId: number;
  targetLang: string;
  providerId: number | null;
  status: BookTranslationJobStatus;
  totalSegments: number | null;
  doneSegments: number;
  errorCode: string | null;
  lastError: string | null;
  sizeBytes: number | null;
  updatedAt: string;
  /** The source EPUB changed after this job ran; the artifact is no longer downloadable. */
  stale: boolean;
}

export interface TranslationJobEstimate {
  targetLang: string;
  totalSegments: number;
  totalCharacters: number;
}
