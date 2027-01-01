import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AttachTranslationFileModal from '../components/AttachTranslationFileModal.vue'
import { TranslationFileError, resolveErrorCode } from '../api/translation-files.api'
import type { TranslationFile } from '../api/translation-files.types'
import { detectTranslationFormat, MAX_TRANSLATION_FILE_BYTES } from '../lib/file-validation'

type Upload = { promise: Promise<TranslationFile>; abort: () => void }
const { uploadTranslationFile } = vi.hoisted(() => ({
  uploadTranslationFile:
    vi.fn<(bookId: number, input: { file: File; language: string; label?: string | null }, onProgress?: (p: number) => void) => Upload>(),
}))

vi.mock('../api/translation-files.api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/translation-files.api')>()),
  uploadTranslationFile,
}))

const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])
const ZIP_BYTES = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14])

function makeFile(name: string, bytes: Uint8Array<ArrayBuffer>, size?: number): File {
  const file = new File([bytes], name)
  if (size !== undefined) Object.defineProperty(file, 'size', { value: size })
  return file
}

function mountModal(maxBytes = 50 * 1024 * 1024) {
  return mount(AttachTranslationFileModal, { props: { bookId: 8, maxBytes }, attachTo: document.body })
}

async function choose(file: File) {
  const input = document.body.querySelector<HTMLInputElement>('input[type="file"]')!
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  input.dispatchEvent(new Event('change'))
  await flushPromises()
}

function q<T extends Element = HTMLElement>(testId: string): T | null {
  return document.body.querySelector<T>(`[data-testid="${testId}"]`)
}

enableAutoUnmount(afterEach)

describe('AttachTranslationFileModal', () => {
  beforeEach(() => vi.clearAllMocks())

  it('requires a language, shows the sharing notice and the server limit', () => {
    mountModal()
    expect(q('attach-translation-sharing')?.textContent).toContain('Everyone who can read this book')
    expect(document.body.textContent).toContain('50 MB')
    expect(q<HTMLSelectElement>('attach-translation-language')?.required).toBe(true)
    expect(q<HTMLButtonElement>('attach-translation-submit')?.disabled).toBe(true)
  })

  it('never advertises more than 100 MiB even if the server says so', () => {
    mountModal(500 * 1024 * 1024)
    expect(document.body.textContent).toContain('100 MB')
  })

  it('rejects a file over the limit before uploading', async () => {
    mountModal(1024)
    await choose(makeFile('big.pdf', PDF_BYTES, 4096))
    expect(q('attach-translation-error')?.textContent).toContain('larger than')
    expect(uploadTranslationFile).not.toHaveBeenCalled()
  })

  it('rejects a file whose content does not match its extension', async () => {
    mountModal()
    await choose(makeFile('fake.epub', PDF_BYTES))
    expect(q('attach-translation-error')?.textContent).toContain('Only EPUB or PDF')
  })

  it('uploads with language and edition, reports progress and emits the created file', async () => {
    let resolveUpload!: (file: TranslationFile) => void
    let progress!: (value: number) => void
    uploadTranslationFile.mockImplementation((_bookId, _input, onProgress) => {
      progress = onProgress!
      return { promise: new Promise((resolve) => (resolveUpload = resolve)), abort: vi.fn<() => void>() }
    })
    const wrapper = mountModal()
    await choose(makeFile('ban-dich.epub', ZIP_BYTES))
    const label = q<HTMLInputElement>('attach-translation-label')!
    label.value = 'Ấn bản 2024'
    label.dispatchEvent(new Event('input'))
    q<HTMLButtonElement>('attach-translation-submit')!.click()
    await flushPromises()

    expect(uploadTranslationFile).toHaveBeenCalledWith(8, expect.objectContaining({ language: 'vi', label: 'Ấn bản 2024' }), expect.any(Function))
    progress(42)
    await flushPromises()
    expect(document.body.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('42')
    expect(q('attach-translation-cancel')).not.toBeNull()

    const created = { id: 'new' } as TranslationFile
    resolveUpload(created)
    await flushPromises()
    expect(wrapper.emitted('uploaded')?.[0]).toEqual([created])
  })

  it('shows the error for the server code and lets the user retry', async () => {
    uploadTranslationFile
      .mockImplementationOnce(() => ({ promise: Promise.reject(new TranslationFileError('DUPLICATE', 409)), abort: vi.fn<() => void>() }))
      .mockImplementationOnce(() => ({ promise: Promise.resolve({ id: 'ok' } as TranslationFile), abort: vi.fn<() => void>() }))
    const wrapper = mountModal()
    await choose(makeFile('a.pdf', PDF_BYTES))
    q<HTMLButtonElement>('attach-translation-submit')!.click()
    await flushPromises()
    expect(q('attach-translation-error')?.textContent).toContain('already attached')
    expect(q('attach-translation-submit')?.textContent).toContain('Try again')

    q<HTMLButtonElement>('attach-translation-submit')!.click()
    await flushPromises()
    expect(uploadTranslationFile).toHaveBeenCalledTimes(2)
    expect(wrapper.emitted('uploaded')).toHaveLength(1)
  })

  it('cancels a running upload without showing an error', async () => {
    const abort = vi.fn<() => void>()
    let rejectUpload!: (reason: unknown) => void
    uploadTranslationFile.mockReturnValue({ promise: new Promise((_, reject) => (rejectUpload = reject)), abort })
    mountModal()
    await choose(makeFile('a.pdf', PDF_BYTES))
    q<HTMLButtonElement>('attach-translation-submit')!.click()
    await flushPromises()
    q<HTMLButtonElement>('attach-translation-cancel')!.click()
    expect(abort).toHaveBeenCalled()
    rejectUpload(new TranslationFileError('ABORTED', 0))
    await flushPromises()
    expect(q('attach-translation-error')).toBeNull()
    expect(q<HTMLButtonElement>('attach-translation-submit')?.disabled).toBe(false)
  })
})

describe('upload helpers', () => {
  it('detects formats by signature, not by name alone', async () => {
    expect(await detectTranslationFormat(makeFile('a.pdf', PDF_BYTES))).toBe('pdf')
    expect(await detectTranslationFormat(makeFile('a.epub', ZIP_BYTES))).toBe('epub')
    expect(await detectTranslationFormat(makeFile('a.pdf', ZIP_BYTES))).toBeNull()
    expect(await detectTranslationFormat(makeFile('a.mobi', ZIP_BYTES))).toBeNull()
    expect(MAX_TRANSLATION_FILE_BYTES).toBe(104_857_600)
  })

  it('maps the server code first, then the HTTP status', () => {
    expect(resolveErrorCode(422, { code: 'PROTECTED_DOCUMENT', message: 'x' })).toBe('PROTECTED_DOCUMENT')
    expect(resolveErrorCode(422, { errorCode: 'INVALID_DOCUMENT' })).toBe('INVALID_DOCUMENT')
    expect(resolveErrorCode(422, null)).toBe('INVALID_DOCUMENT')
    expect(resolveErrorCode(413, { code: 'SOMETHING_NEW' })).toBe('TOO_LARGE')
    expect(resolveErrorCode(415, null)).toBe('FORMAT_MISMATCH')
    expect(resolveErrorCode(409, null)).toBe('DUPLICATE')
    expect(resolveErrorCode(403, null)).toBe('FORBIDDEN')
    expect(resolveErrorCode(500, null)).toBe('UNKNOWN')
  })
})
