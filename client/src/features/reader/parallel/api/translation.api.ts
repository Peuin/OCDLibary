import { apiJson, apiSend, jsonBody } from '@/lib/api-json'

// Mirrors the contract in docs/plans/reader-parallel-translation-plan.md (sections 4.3 and 4.4).
// Move these to @bookorbit/types once the server module lands, so both sides share one definition.

export type ParallelLayout = 'split' | 'tabs' | 'interleaved'

export interface TranslationLanguage {
  code: string
  name: string
}

export interface TranslationStatus {
  enabled: boolean
  languages: TranslationLanguage[]
}

export interface TranslationPreferences {
  targetLang: string
  layout: ParallelLayout
  syncScroll: boolean
}

export interface TranslationSegmentInput {
  id: string
  text: string
}

export interface TranslationBatchRequest {
  bookFileId: number
  targetLang: string
  sourceLang?: string
  segments: TranslationSegmentInput[]
}

export interface TranslationSegmentResult {
  id: string
  text: string
  cached: boolean
}

export interface TranslationBatchResponse {
  segments: TranslationSegmentResult[]
}

export interface TranslationProvider {
  id: number
  name: string
  type: 'openai-compatible'
  baseUrl: string
  model: string
  isDefault: boolean
  maxConcurrency: number
  hasApiKey: boolean
  createdAt: string
  updatedAt: string
}

export interface TranslationProviderInput {
  name: string
  baseUrl: string
  model: string
  apiKey?: string
  isDefault?: boolean
  maxConcurrency?: number
}

export interface TranslationProviderTestResult {
  ok: boolean
  text?: string | null
  error?: string | null
  durationMs?: number | null
}

export type BookTranslationJobStatus = 'pending' | 'processing' | 'ready' | 'failed' | 'cancelled'

export interface BookTranslationJob {
  id: number
  bookFileId: number
  targetLang: string
  providerId: number | null
  status: BookTranslationJobStatus
  totalSegments: number | null
  doneSegments: number
  errorCode: string | null
  lastError: string | null
  sizeBytes: number | null
  updatedAt: string
  /** The source EPUB changed after the job ran, so its file can no longer be read or downloaded. */
  stale?: boolean
}

export interface TranslationJobEstimate {
  targetLang: string
  totalSegments: number
  totalCharacters: number
}

const BASE = '/api/v1/translation'
const ADMIN_BASE = '/api/v1/admin/translation/providers'

export function getTranslationStatus(): Promise<TranslationStatus> {
  return apiJson<TranslationStatus>(`${BASE}/status`, undefined, 'reader.parallel.errors.statusFailed')
}

export function getTranslationPreferences(): Promise<TranslationPreferences> {
  return apiJson<TranslationPreferences>(`${BASE}/preferences`, undefined, 'reader.parallel.errors.preferencesFailed')
}

export function updateTranslationPreferences(preferences: TranslationPreferences): Promise<TranslationPreferences> {
  return apiJson<TranslationPreferences>(`${BASE}/preferences`, jsonBody('PUT', preferences), 'reader.parallel.errors.preferencesFailed')
}

export function translateBatch(request: TranslationBatchRequest, signal?: AbortSignal): Promise<TranslationBatchResponse> {
  return apiJson<TranslationBatchResponse>(`${BASE}/batch`, { ...jsonBody('POST', request), signal }, 'reader.parallel.errors.translateFailed')
}

export function listTranslationProviders(): Promise<TranslationProvider[]> {
  return apiJson<TranslationProvider[]>(ADMIN_BASE, undefined, 'settings.admin.translation.loadFailed')
}

export function createTranslationProvider(input: TranslationProviderInput): Promise<TranslationProvider> {
  return apiJson<TranslationProvider>(ADMIN_BASE, jsonBody('POST', input), 'settings.admin.translation.saveFailed')
}

export function updateTranslationProvider(id: number, input: Partial<TranslationProviderInput>): Promise<TranslationProvider> {
  return apiJson<TranslationProvider>(`${ADMIN_BASE}/${id}`, jsonBody('PATCH', input), 'settings.admin.translation.saveFailed')
}

export function deleteTranslationProvider(id: number): Promise<void> {
  return apiSend(`${ADMIN_BASE}/${id}`, { method: 'DELETE' }, 'settings.admin.translation.deleteFailed')
}

export function testTranslationProvider(id: number): Promise<TranslationProviderTestResult> {
  return apiJson<TranslationProviderTestResult>(`${ADMIN_BASE}/${id}/test`, { method: 'POST' }, 'settings.admin.translation.testFailed')
}

function jobsPath(bookId: number, fileId: number): string {
  return `/api/v1/books/${bookId}/files/${fileId}/translations`
}

export function listBookTranslationJobs(bookId: number, fileId: number): Promise<BookTranslationJob[]> {
  return apiJson<BookTranslationJob[]>(jobsPath(bookId, fileId), undefined, 'reader.bookTranslations.errors.loadFailed')
}

export function createBookTranslationJob(bookId: number, fileId: number, targetLang: string): Promise<BookTranslationJob> {
  return apiJson<BookTranslationJob>(jobsPath(bookId, fileId), jsonBody('POST', { targetLang }), 'reader.bookTranslations.errors.createFailed')
}

export function estimateBookTranslation(bookId: number, fileId: number, targetLang: string): Promise<TranslationJobEstimate> {
  return apiJson<TranslationJobEstimate>(
    `${jobsPath(bookId, fileId)}/estimate`,
    jsonBody('POST', { targetLang }),
    'reader.bookTranslations.errors.estimateFailed',
  )
}

export function deleteBookTranslationJob(bookId: number, fileId: number, jobId: number): Promise<void> {
  return apiSend(`${jobsPath(bookId, fileId)}/${jobId}`, { method: 'DELETE' }, 'reader.bookTranslations.errors.deleteFailed')
}

export function bookTranslationDownloadUrl(bookId: number, fileId: number, jobId: number): string {
  return `${jobsPath(bookId, fileId)}/${jobId}/download`
}
