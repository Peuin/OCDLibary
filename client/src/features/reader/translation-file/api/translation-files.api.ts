import { api, getValidToken } from '@/lib/api'
import { fileNameFromContentDisposition, triggerBlobDownload } from '@/lib/download'
import {
  TRANSLATION_FILE_ERROR_CODES,
  type TranslationFile,
  type TranslationFileErrorCode,
  type TranslationFileList,
} from './translation-files.types'

export function translationFilesBase(bookId: number): string {
  return `/api/v1/books/${bookId}/translation-files`
}

export function translationFileServeUrl(bookId: number, id: string): string {
  return `${translationFilesBase(bookId)}/${encodeURIComponent(id)}/serve`
}

export function translationFileDownloadUrl(bookId: number, id: string): string {
  return `${translationFilesBase(bookId)}/${encodeURIComponent(id)}/download`
}

/** A failed translation-file request, carrying the server's stable `code` for the UI to translate. */
export class TranslationFileError extends Error {
  readonly code: TranslationFileErrorCode
  readonly status: number

  constructor(code: TranslationFileErrorCode, status: number, message?: string) {
    super(message ?? code)
    this.name = 'TranslationFileError'
    this.code = code
    this.status = status
  }
}

const KNOWN_CODES = new Set<string>(TRANSLATION_FILE_ERROR_CODES)

function knownCode(value: unknown): TranslationFileErrorCode | null {
  return typeof value === 'string' && KNOWN_CODES.has(value) ? (value as TranslationFileErrorCode) : null
}

/**
 * Reads the app-wide `errorCode` that `HttpExceptionFilter` keeps, then a bare `code`, then the
 * HTTP status. A 422 without a code stays INVALID_DOCUMENT: PROTECTED_DOCUMENT shares that status,
 * so only the server's code can tell the two apart.
 */
export function resolveErrorCode(status: number, body: unknown): TranslationFileErrorCode {
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : null
  const code = knownCode(record?.errorCode) ?? knownCode(record?.code)
  if (code) return code
  if (status === 409) return 'DUPLICATE'
  if (status === 413) return 'TOO_LARGE'
  if (status === 415) return 'FORMAT_MISMATCH'
  if (status === 422) return 'INVALID_DOCUMENT'
  if (status === 401 || status === 403) return 'FORBIDDEN'
  if (status === 404) return 'NOT_FOUND'
  if (status === 0) return 'NETWORK'
  return 'UNKNOWN'
}

async function failure(response: Response): Promise<TranslationFileError> {
  const body = (await response.json().catch(() => null)) as unknown
  return new TranslationFileError(resolveErrorCode(response.status, body), response.status)
}

export async function listTranslationFiles(bookId: number, signal?: AbortSignal): Promise<TranslationFileList> {
  const response = await api(translationFilesBase(bookId), { signal })
  if (!response.ok) throw await failure(response)
  const data = (await response.json()) as Partial<TranslationFileList>
  return {
    items: Array.isArray(data.items) ? data.items : [],
    canUpload: data.canUpload === true,
    maxBytes: typeof data.maxBytes === 'number' && data.maxBytes > 0 ? data.maxBytes : 0,
  }
}

export async function deleteTranslationFile(bookId: number, id: string): Promise<void> {
  const response = await api(`${translationFilesBase(bookId)}/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (!response.ok) throw await failure(response)
}

/** Fetches the whole file through the authenticated transport; never a public or cached URL. */
export async function fetchTranslationFile(bookId: number, id: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const response = await api(translationFileServeUrl(bookId, id), { signal, cache: 'no-store' })
  if (!response.ok) throw await failure(response)
  return response.arrayBuffer()
}

export async function downloadTranslationFile(bookId: number, file: Pick<TranslationFile, 'id' | 'originalName'>): Promise<void> {
  const response = await api(translationFileDownloadUrl(bookId, file.id))
  if (!response.ok) throw await failure(response)
  const blob = await response.blob()
  triggerBlobDownload(blob, fileNameFromContentDisposition(response.headers.get('Content-Disposition'), file.originalName))
}

export interface UploadTranslationFileInput {
  file: File
  language: string
  label?: string | null
}

export interface UploadHandle {
  promise: Promise<TranslationFile>
  abort: () => void
}

/**
 * Multipart upload with progress. Fields go first and the file last, as the contract asks, so the
 * server can reject a bad language before it streams the body.
 */
export function uploadTranslationFile(bookId: number, input: UploadTranslationFileInput, onProgress?: (percent: number) => void): UploadHandle {
  const xhr = new XMLHttpRequest()
  let aborted = false
  const promise = (async () => {
    const token = await getValidToken()
    if (aborted) throw new TranslationFileError('ABORTED', 0)
    const form = new FormData()
    form.append('language', input.language)
    const label = input.label?.trim()
    if (label) form.append('label', label)
    form.append('file', input.file)

    return new Promise<TranslationFile>((resolve, reject) => {
      xhr.open('POST', translationFilesBase(bookId))
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)))
      }
      xhr.onload = () => {
        let body: unknown = null
        try {
          body = JSON.parse(xhr.responseText)
        } catch {
          body = null
        }
        if (xhr.status === 201 || xhr.status === 200) {
          onProgress?.(100)
          resolve(body as TranslationFile)
        } else reject(new TranslationFileError(resolveErrorCode(xhr.status, body), xhr.status))
      }
      xhr.onerror = () => reject(new TranslationFileError('NETWORK', 0))
      xhr.onabort = () => reject(new TranslationFileError('ABORTED', 0))
      xhr.send(form)
    })
  })()
  return {
    promise,
    abort: () => {
      aborted = true
      xhr.abort()
    },
  }
}
