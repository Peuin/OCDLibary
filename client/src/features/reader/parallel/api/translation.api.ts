import { apiJson, apiSend, jsonBody } from '@/lib/api-json'

import type {
  BookTranslationJob,
  TranslationAutoSettings,
  TranslationAutoSettingsInput,
  TranslationBackfillResult,
  TranslationBatchRequest,
  TranslationBatchResponse,
  TranslationJobEstimate,
  TranslationPreferences,
  TranslationProvider,
  TranslationProviderInput,
  TranslationProviderTestResult,
  TranslationStatus,
} from '@bookorbit/types'

export type {
  BookTranslationJob,
  BookTranslationJobOrigin,
  BookTranslationJobStatus,
  ParallelLayout,
  TranslationAutoSettings,
  TranslationAutoSettingsInput,
  TranslationBackfillResult,
  TranslationBatchRequest,
  TranslationBatchResponse,
  TranslationJobEstimate,
  TranslationLanguage,
  TranslationPreferences,
  TranslationProvider,
  TranslationProviderInput,
  TranslationProviderTestResult,
  TranslationProviderType,
  TranslationSegmentInput,
  TranslationSegmentResult,
  TranslationStatus,
} from '@bookorbit/types'

const BASE = '/api/v1/translation'
const ADMIN_BASE = '/api/v1/admin/translation/providers'
const AUTO_BASE = '/api/v1/admin/translation/auto-settings'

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

/**
 * Shared AI translations only: the server answers from its cache for this book file and never calls
 * the provider, so a reader with book access but without the AI permission may use it. Text with no
 * shared translation comes back unchanged with `cached: false`.
 */
export function reuseTranslationBatch(request: TranslationBatchRequest, signal?: AbortSignal): Promise<TranslationBatchResponse> {
  return apiJson<TranslationBatchResponse>(`${BASE}/batch/reuse`, { ...jsonBody('POST', request), signal }, 'reader.parallel.errors.translateFailed')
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

export function getTranslationAutoSettings(): Promise<TranslationAutoSettings> {
  return apiJson<TranslationAutoSettings>(AUTO_BASE, undefined, 'settings.admin.translation.auto.loadFailed')
}

export function updateTranslationAutoSettings(input: TranslationAutoSettingsInput): Promise<TranslationAutoSettings> {
  return apiJson<TranslationAutoSettings>(AUTO_BASE, jsonBody('PATCH', input), 'settings.admin.translation.auto.saveFailed')
}

export function estimateTranslationBackfill(): Promise<TranslationBackfillResult> {
  return apiJson<TranslationBackfillResult>(`${AUTO_BASE}/backfill/estimate`, undefined, 'settings.admin.translation.auto.backfillFailed')
}

export function backfillTranslationLibrary(): Promise<TranslationBackfillResult> {
  return apiJson<TranslationBackfillResult>(`${AUTO_BASE}/backfill`, { method: 'POST' }, 'settings.admin.translation.auto.backfillFailed')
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
