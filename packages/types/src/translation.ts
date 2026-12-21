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

export type TranslationProviderType = "openai-compatible" | "libretranslate";

export interface TranslationProvider {
  id: number;
  name: string;
  type: TranslationProviderType;
  baseUrl: string;
  model: string;
  isDefault: boolean;
  maxConcurrency: number;
  minDelayMs: number;
  hasApiKey: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TranslationProviderInput {
  name: string;
  type?: TranslationProviderType;
  baseUrl: string;
  /** Required for openai-compatible; ignored for libretranslate. */
  model?: string;
  apiKey?: string;
  isDefault?: boolean;
  maxConcurrency?: number;
  minDelayMs?: number;
}

export interface TranslationProviderTestResult {
  ok: boolean;
  text?: string | null;
  error?: string | null;
  durationMs?: number | null;
}

export type BookTranslationJobStatus =
  "pending" | "processing" | "ready" | "failed" | "cancelled";

export type BookTranslationJobOrigin = "manual" | "auto";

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
  origin: BookTranslationJobOrigin;
  updatedAt: string;
  /** The source EPUB changed after this job ran; the artifact is no longer downloadable. */
  stale: boolean;
}

export interface TranslationJobEstimate {
  targetLang: string;
  totalSegments: number;
  totalCharacters: number;
}

export interface TranslationAutoSettings {
  enabled: boolean;
  targetLang: string;
  runAsUserId: number | null;
  queueLimit: number;
  enabledAt: string | null;
  cursorFileId: number;
  pendingAutoJobs: number;
}

export type TranslationAutoSettingsInput = Partial<
  Pick<
    TranslationAutoSettings,
    "enabled" | "targetLang" | "runAsUserId" | "queueLimit"
  >
>;

export interface TranslationBackfillResult {
  estimatedFiles: number;
}
