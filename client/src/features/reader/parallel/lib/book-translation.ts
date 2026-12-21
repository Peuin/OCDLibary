import type { BookTranslationJob, BookTranslationJobStatus } from '../api/translation.api'

const ACTIVE_STATUSES: readonly BookTranslationJobStatus[] = ['pending', 'processing']

/** Rough characters on a printed page; enough to warn about cost, not to bill by. */
const CHARS_PER_PAGE = 1800
/**
 * Text compresses well and EPUBs often carry images, so file size is only a weak signal. This
 * ratio errs on the high side so the warning never undersells the cost.
 */
const CHARS_PER_EPUB_BYTE = 1.5

export function isActiveJob(job: Pick<BookTranslationJob, 'status'>): boolean {
  return ACTIVE_STATUSES.includes(job.status)
}

/** A job whose result is unusable, so the same language can be requested again. */
export function isRetryableJob(job: Pick<BookTranslationJob, 'status'> & Partial<Pick<BookTranslationJob, 'stale'>>): boolean {
  return job.status === 'failed' || job.status === 'cancelled' || job.stale === true
}

/** Ready and still built from the current file, so it can be opened and downloaded. */
export function isReadableJob(job: Pick<BookTranslationJob, 'status'> & Partial<Pick<BookTranslationJob, 'stale'>>): boolean {
  return job.status === 'ready' && job.stale !== true
}

export function hasActiveJob(jobs: readonly Pick<BookTranslationJob, 'status'>[]): boolean {
  return jobs.some(isActiveJob)
}

/** Whole-number percent, or null while the worker has not counted the segments yet. */
export function jobProgressPercent(job: Pick<BookTranslationJob, 'doneSegments' | 'totalSegments' | 'status'>): number | null {
  if (job.status === 'ready') return 100
  if (!job.totalSegments || job.totalSegments <= 0) return null
  return Math.min(100, Math.max(0, Math.floor((job.doneSegments / job.totalSegments) * 100)))
}

export interface CharacterEstimate {
  characters: number
  basis: 'pages' | 'fileSize'
}

export function estimateBookCharacters(input: { pageCount?: number | null; sizeBytes?: number | null }): CharacterEstimate | null {
  if (input.pageCount && input.pageCount > 0) return { characters: Math.round(input.pageCount * CHARS_PER_PAGE), basis: 'pages' }
  if (input.sizeBytes && input.sizeBytes > 0) return { characters: Math.round(input.sizeBytes * CHARS_PER_EPUB_BYTE), basis: 'fileSize' }
  return null
}

/**
 * Languages the user can start a job for. The server keeps one job per file and language, so a
 * language is taken while its job runs or is ready; a failed or cancelled one can be retried.
 */
export function availableJobLanguages<T extends { code: string }>(
  languages: readonly T[],
  jobs: readonly (Pick<BookTranslationJob, 'targetLang' | 'status'> & Partial<Pick<BookTranslationJob, 'stale'>>)[],
): T[] {
  const taken = new Set(jobs.filter((job) => !isRetryableJob(job)).map((job) => job.targetLang))
  return languages.filter((language) => !taken.has(language.code))
}
