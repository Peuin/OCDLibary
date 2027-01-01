import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { api, getValidToken } = vi.hoisted(() => ({
  api: vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>(),
  getValidToken: vi.fn<() => Promise<string | null>>(),
}))
vi.mock('@/lib/api', () => ({ api, getValidToken }))

import { TranslationFileError, deleteTranslationFile, resolveErrorCode, uploadTranslationFile } from '../api/translation-files.api'

/** The body `HttpExceptionFilter` sends: it keeps `errorCode` and drops any other field the thrower set. */
function filterBody(statusCode: number, errorCode?: string) {
  return {
    statusCode,
    message: 'rejected',
    path: '/api/v1/books/8/translation-files',
    timestamp: '2027-01-01T00:00:00.000Z',
    requestId: 'req-1',
    ...(errorCode ? { errorCode } : {}),
  }
}

const SERVER_CODES = [
  ['DUPLICATE', 409],
  ['TOO_LARGE', 413],
  ['FORMAT_MISMATCH', 415],
  ['INVALID_DOCUMENT', 422],
  ['PROTECTED_DOCUMENT', 422],
] as const

class FakeXhr {
  static last: FakeXhr | null = null
  status = 0
  responseText = ''
  upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null
  sent: FormData | null = null
  headers: Record<string, string> = {}
  constructor() {
    FakeXhr.last = this
  }
  open() {}
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value
  }
  send(body: FormData) {
    this.sent = body
  }
  abort() {
    this.onabort?.()
  }
  respond(status: number, body: unknown) {
    this.status = status
    this.responseText = JSON.stringify(body)
    this.onload?.()
  }
}

async function flushMicrotasks() {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

describe('translation file API errors', () => {
  beforeEach(() => {
    FakeXhr.last = null
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    getValidToken.mockResolvedValue('token')
    api.mockReset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each(SERVER_CODES)('keeps the server errorCode %s (HTTP %i) through the exception filter body', (code, status) => {
    expect(resolveErrorCode(status, filterBody(status, code))).toBe(code)
  })

  it('tells a protected PDF from a broken one only by the server code, since both are 422', () => {
    expect(resolveErrorCode(422, filterBody(422, 'PROTECTED_DOCUMENT'))).toBe('PROTECTED_DOCUMENT')
    expect(resolveErrorCode(422, filterBody(422, 'INVALID_DOCUMENT'))).toBe('INVALID_DOCUMENT')
    expect(resolveErrorCode(422, filterBody(422))).toBe('INVALID_DOCUMENT')
  })

  it('prefers errorCode over a bare code, then falls back to code, then to the status', () => {
    expect(resolveErrorCode(422, { errorCode: 'PROTECTED_DOCUMENT', code: 'INVALID_DOCUMENT' })).toBe('PROTECTED_DOCUMENT')
    expect(resolveErrorCode(422, { errorCode: 'SOMETHING_NEW', code: 'PROTECTED_DOCUMENT' })).toBe('PROTECTED_DOCUMENT')
    expect(resolveErrorCode(415, { errorCode: 'SOMETHING_NEW' })).toBe('FORMAT_MISMATCH')
    expect(resolveErrorCode(409, filterBody(409))).toBe('DUPLICATE')
    expect(resolveErrorCode(413, filterBody(413))).toBe('TOO_LARGE')
    expect(resolveErrorCode(403, filterBody(403))).toBe('FORBIDDEN')
    expect(resolveErrorCode(404, filterBody(404))).toBe('NOT_FOUND')
    expect(resolveErrorCode(500, filterBody(500))).toBe('UNKNOWN')
  })

  it.each(SERVER_CODES)('rejects an upload with %s when the server answers %i', async (code, status) => {
    const handle = uploadTranslationFile(8, { file: new File(['%PDF-'], 'vi.pdf'), language: 'vi', label: ' 2024 ' })
    await flushMicrotasks()
    const xhr = FakeXhr.last
    expect(xhr).not.toBeNull()
    xhr?.respond(status, filterBody(status, code))
    const error = await handle.promise.catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(TranslationFileError)
    expect(error).toMatchObject({ code, status })
  })

  it('sends language, label and then the file, with the bearer token', async () => {
    const handle = uploadTranslationFile(8, { file: new File(['%PDF-'], 'vi.pdf'), language: 'vi', label: ' 2024 ' })
    await flushMicrotasks()
    const xhr = FakeXhr.last
    expect([...(xhr?.sent?.keys() ?? [])]).toEqual(['language', 'label', 'file'])
    expect(xhr?.sent?.get('label')).toBe('2024')
    expect(xhr?.headers.Authorization).toBe('Bearer token')
    xhr?.respond(201, { id: 'a' })
    await expect(handle.promise).resolves.toEqual({ id: 'a' })
  })

  it('reads errorCode on fetch-based calls too', async () => {
    api.mockResolvedValue(new Response(JSON.stringify(filterBody(403)), { status: 403 }))
    await expect(deleteTranslationFile(8, 'a')).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 })
  })
})
