/**
 * Client mirror of the SCRUM-136 contract (design doc §5). Kept local so the client builds on its
 * own while the server side lands; switch to `@bookorbit/types` once both halves are merged.
 */
export type TranslationFileFormat = 'epub' | 'pdf'

export interface TranslationFile {
  id: string
  bookId: number
  /** BCP 47, normalised by the server. */
  language: string
  label: string | null
  originalName: string
  format: TranslationFileFormat
  sizeBytes: number
  createdAt: string
  canDownload: boolean
  canDelete: boolean
}

export interface TranslationFileList {
  items: TranslationFile[]
  canUpload: boolean
  maxBytes: number
}

/** Error codes the server answers with; anything else falls back to a generic message. */
export const TRANSLATION_FILE_ERROR_CODES = [
  'DUPLICATE',
  'TOO_LARGE',
  'FORMAT_MISMATCH',
  'INVALID_DOCUMENT',
  'PROTECTED_DOCUMENT',
  'FORBIDDEN',
  'NOT_FOUND',
  'NETWORK',
  'ABORTED',
] as const

export type TranslationFileErrorCode = (typeof TRANSLATION_FILE_ERROR_CODES)[number] | 'UNKNOWN'

/** One of the book's own files an attachment can be read beside. */
export interface ReadableOriginal {
  id: number
  format: TranslationFileFormat
  name: string
}
