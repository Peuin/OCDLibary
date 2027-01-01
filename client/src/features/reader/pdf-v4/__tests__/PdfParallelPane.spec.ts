import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reuseTranslationBatch, translateBatch } from '../../parallel/api/translation.api'
import { clearTranslationSessionCache } from '../../parallel/composables/useSectionTranslator'
import PdfParallelPane from '../components/PdfParallelPane.vue'

const { extractText, getPageTextRuns } = vi.hoisted(() => ({ extractText: vi.fn(), getPageTextRuns: vi.fn() }))
const document = { pages: [{}, {}], isEncrypted: false, isOwnerUnlocked: false, permissions: 0 }

vi.mock('@embedpdf/core/vue', () => ({
  useDocumentState: () => ref({ document }),
  useRegistry: () => ({ registry: ref({ getEngine: () => ({ extractText, getPageTextRuns }) }) }),
}))

vi.mock('../../parallel/api/translation.api', () => ({
  translateBatch: vi.fn<typeof translateBatch>(),
  reuseTranslationBatch: vi.fn<typeof reuseTranslationBatch>(),
}))

function mountPane(extra: { reuseOnly?: boolean } = {}) {
  return mount(PdfParallelPane, { props: { documentId: 'pdf', bookFileId: 9, page: 1, targetLang: 'vi', ...extra } })
}

describe('PdfParallelPane', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    clearTranslationSessionCache()
    document.isEncrypted = false
    getPageTextRuns.mockImplementation((pdfDocument, pdfPage) => {
      structuredClone([pdfDocument, pdfPage])
      return { toPromise: async () => ({ runs: [{ text: 'PDF text' }] }) }
    })
    extractText.mockImplementation((pdfDocument, [page]: number[]) => {
      structuredClone(pdfDocument)
      return { abort: vi.fn(), toPromise: async () => (page === 0 ? 'First page' : 'Second page') }
    })
  })

  it('translates the requested page and ignores an outstanding response after navigation', async () => {
    const translate = vi.mocked(translateBatch)
    let resolveFirst!: (value: Awaited<ReturnType<typeof translateBatch>>) => void
    const first = new Promise<Awaited<ReturnType<typeof translateBatch>>>((resolve) => {
      resolveFirst = resolve
    })
    translate.mockReturnValueOnce(first).mockImplementation(async ({ targetLang, segments }) => ({
      segments: segments.map(({ id, text }) => ({ id, text: `${targetLang}: ${text}`, cached: false })),
    }))

    const wrapper = mountPane()
    await flushPromises()
    expect(translate.mock.calls[0]?.[0]).toMatchObject({ bookFileId: 9, targetLang: 'vi', segments: [{ text: 'First page' }] })

    await wrapper.setProps({ page: 2 })
    await flushPromises()
    expect(translate.mock.calls[0]?.[1]?.aborted).toBe(true)
    expect(extractText).toHaveBeenLastCalledWith(expect.anything(), [1])
    expect(wrapper.text()).toContain('vi: Second page')

    resolveFirst({ segments: [{ id: '0.0', text: 'Stale translation', cached: false }] })
    await flushPromises()
    expect(wrapper.text()).not.toContain('Stale translation')

    await wrapper.setProps({ targetLang: 'fr' })
    await flushPromises()
    expect(wrapper.text()).toContain('fr: Second page')
    wrapper.unmount()
  })

  it('shows a shared translation to a reader without the AI permission and keeps unshared text as written', async () => {
    vi.mocked(reuseTranslationBatch).mockResolvedValueOnce({ segments: [{ id: '0.0', text: 'Trang đầu', cached: true }] })
    const wrapper = mountPane({ reuseOnly: true })
    await flushPromises()
    expect(wrapper.text()).toContain('Trang đầu')
    expect(wrapper.find('[data-testid="parallel-shared-missing"]').exists()).toBe(false)

    vi.mocked(reuseTranslationBatch).mockResolvedValueOnce({ segments: [{ id: '0.0', text: 'Second page', cached: false }] })
    await wrapper.setProps({ page: 2 })
    await flushPromises()
    expect(wrapper.text()).toContain('Second page')
    expect(translateBatch).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="parallel-shared-missing"]').exists()).toBe(true)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('retries extraction for the same page', async () => {
    getPageTextRuns.mockImplementationOnce(() => {
      throw new DOMException('Could not clone PDF document', 'DataCloneError')
    })
    vi.mocked(translateBatch).mockResolvedValue({ segments: [{ id: '0.0', text: 'Trang đầu', cached: false }] })

    const wrapper = mountPane()
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Could not extract text from this PDF page.')
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Trang đầu')
    wrapper.unmount()
  })

  it('does not request translations for pages without text', async () => {
    getPageTextRuns.mockReturnValue({ toPromise: async () => ({ runs: [] }) })
    const wrapper = mountPane()
    await flushPromises()
    expect(wrapper.text()).toContain('This page has no text to translate.')
    expect(extractText).not.toHaveBeenCalled()
    expect(translateBatch).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('respects an encrypted PDF’s copy restrictions', async () => {
    document.isEncrypted = true
    const wrapper = mountPane()
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('This PDF restricts text extraction.')
    expect(extractText).not.toHaveBeenCalled()
    expect(translateBatch).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
