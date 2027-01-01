import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TranslationFilesSection from '../components/TranslationFilesSection.vue'
import type { TranslationFile, TranslationFileList } from '../api/translation-files.types'

const { push, listTranslationFiles, deleteTranslationFile, downloadTranslationFile, uploadTranslationFile } = vi.hoisted(() => ({
  push: vi.fn<(to: unknown) => Promise<void>>(),
  listTranslationFiles: vi.fn<(bookId: number) => Promise<TranslationFileList>>(),
  deleteTranslationFile: vi.fn<(bookId: number, id: string) => Promise<void>>(),
  downloadTranslationFile: vi.fn<(bookId: number, file: unknown) => Promise<void>>(),
  uploadTranslationFile: vi.fn<(...args: unknown[]) => { promise: Promise<TranslationFile>; abort: () => void }>(),
}))

vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn<() => void>(), error: vi.fn<() => void>() } }))
vi.mock('../api/translation-files.api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/translation-files.api')>()),
  listTranslationFiles,
  deleteTranslationFile,
  downloadTranslationFile,
  uploadTranslationFile,
}))

function file(overrides: Partial<TranslationFile> = {}): TranslationFile {
  return {
    id: 'f-1',
    bookId: 8,
    language: 'vi',
    label: 'Ấn bản 2024',
    originalName: 'ban-dich.pdf',
    format: 'pdf',
    sizeBytes: 824_100,
    createdAt: '2027-01-01T03:00:00Z',
    canDownload: true,
    canDelete: false,
    ...overrides,
  }
}

function mountSection(originals = [{ id: 21, format: 'epub' as const, name: 'book.epub' }]) {
  return mount(TranslationFilesSection, { props: { bookId: 8, originals, selectedFileId: null }, attachTo: document.body })
}

enableAutoUnmount(afterEach)

describe('TranslationFilesSection (Files tab)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('lists language, edition, format and size, with actions gated by the API flags', async () => {
    listTranslationFiles.mockResolvedValue({
      items: [file(), file({ id: 'f-2', language: 'en', label: null, format: 'epub', originalName: 'en.epub', canDownload: false, canDelete: true })],
      canUpload: false,
      maxBytes: 100 * 1024 * 1024,
    })
    const wrapper = mountSection()
    await flushPromises()

    expect(listTranslationFiles).toHaveBeenCalledWith(8, expect.any(AbortSignal))
    const rows = wrapper.findAll('[data-testid="translation-file-row"]')
    expect(rows).toHaveLength(2)
    // Sorted by language: English first, then Vietnamese.
    rows.reverse()
    expect(rows[0]!.text()).toContain('Ấn bản 2024')
    expect(rows[0]!.text()).toContain('PDF')
    expect(rows[0]!.text()).toMatch(/kb|mb/i)
    expect(rows[0]!.find('[data-testid="translation-file-download"]').exists()).toBe(true)
    expect(rows[0]!.find('[data-testid="translation-file-delete"]').exists()).toBe(false)
    expect(rows[1]!.find('[data-testid="translation-file-download"]').exists()).toBe(false)
    expect(rows[1]!.find('[data-testid="translation-file-delete"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="translation-files-attach"]').exists()).toBe(false)
  })

  it('shows the attach action and an empty state that invites an upload when allowed', async () => {
    listTranslationFiles.mockResolvedValue({ items: [], canUpload: true, maxBytes: 0 })
    const wrapper = mountSection()
    await flushPromises()
    expect(wrapper.find('[data-testid="translation-files-empty"]').text()).toContain('Attach a published EPUB or PDF')
    await wrapper.get('[data-testid="translation-files-attach"]').trigger('click')
    expect(document.body.querySelector('[data-testid="attach-translation-modal"]')).not.toBeNull()
    expect(document.body.textContent).toContain('Everyone who can read this book in the library')
  })

  it('opens the reader beside the original with the attachment preselected', async () => {
    listTranslationFiles.mockResolvedValue({ items: [file()], canUpload: false, maxBytes: 0 })
    const wrapper = mountSection()
    await flushPromises()
    await wrapper.get('[data-testid="translation-file-open"]').trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'reader', params: { bookId: 8, fileId: 21 }, query: { format: 'epub', translationFile: 'f-1' } })
  })

  it('disables reading side by side when the book has no EPUB/PDF original', async () => {
    listTranslationFiles.mockResolvedValue({ items: [file()], canUpload: false, maxBytes: 0 })
    const wrapper = mountSection([])
    await flushPromises()
    expect(wrapper.get('[data-testid="translation-file-open"]').attributes('disabled')).toBeDefined()
  })

  it('asks before deleting and removes the row after the server confirms', async () => {
    listTranslationFiles.mockResolvedValue({ items: [file({ canDelete: true })], canUpload: false, maxBytes: 0 })
    deleteTranslationFile.mockResolvedValue()
    const wrapper = mountSection()
    await flushPromises()
    await wrapper.get('[data-testid="translation-file-delete"]').trigger('click')
    await flushPromises()
    expect(deleteTranslationFile).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Delete this translation file?')

    const confirm = [...document.body.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Delete translation file' && !button.closest('li'),
    )
    confirm!.click()
    await flushPromises()
    expect(deleteTranslationFile).toHaveBeenCalledWith(8, 'f-1')
    expect(wrapper.findAll('[data-testid="translation-file-row"]')).toHaveLength(0)
  })

  it('downloads through the authenticated helper', async () => {
    listTranslationFiles.mockResolvedValue({ items: [file()], canUpload: false, maxBytes: 0 })
    downloadTranslationFile.mockResolvedValue()
    const wrapper = mountSection()
    await flushPromises()
    await wrapper.get('[data-testid="translation-file-download"]').trigger('click')
    await flushPromises()
    expect(downloadTranslationFile).toHaveBeenCalledWith(8, expect.objectContaining({ id: 'f-1' }))
  })

  it('explains a failed list load and retries', async () => {
    const { TranslationFileError } = await import('../api/translation-files.api')
    listTranslationFiles
      .mockRejectedValueOnce(new TranslationFileError('FORBIDDEN', 403))
      .mockResolvedValue({ items: [], canUpload: false, maxBytes: 0 })
    const wrapper = mountSection()
    await flushPromises()
    expect(wrapper.text()).toContain('You do not have permission')
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(listTranslationFiles).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-testid="translation-files-empty"]').exists()).toBe(true)
  })
})
