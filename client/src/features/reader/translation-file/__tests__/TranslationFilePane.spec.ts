import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, onMounted } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TranslationFilePane from '../components/TranslationFilePane.vue'
import type { TranslationFile, TranslationFileFormat } from '../api/translation-files.types'
import type { SecondaryTarget } from '../lib/translation-sync-coordinator'
import { loadAlignment, type AlignmentKey } from '../lib/alignment-storage'

// The real renderers pull in Foliate and the PDFium WASM; the pane is tested against stand-ins.
vi.mock('../components/PdfTranslationView.vue', () => ({ default: { name: 'PdfTranslationView', render: () => null } }))
vi.mock('../components/EpubTranslationView.vue', () => ({ default: { name: 'EpubTranslationView', render: () => null } }))

const seek = vi.fn<(target: SecondaryTarget) => void>()
const goToOutline = vi.fn<(entry: unknown) => void>()

/** Stands in for the Foliate/PDFium renderers: reports ready, a position and a TOC. */
function fakeView(kind: 'epub' | 'pdf') {
  return defineComponent({
    emits: ['ready', 'relocate', 'outline', 'loading', 'failed'],
    setup(_props, { emit }) {
      onMounted(() => {
        emit('loading', false)
        emit('ready', { seek, prev: vi.fn<() => void>(), next: vi.fn<() => void>(), goToOutline })
        emit('relocate', kind === 'pdf' ? { page: 1, total: 120 } : { fraction: 0 })
        emit('outline', [{ label: 'Chương 1', level: 0, fraction: 0.1, target: kind === 'pdf' ? 3 : 'c1.xhtml' }])
      })
      return () => h('div', { 'data-testid': `fake-${kind}` })
    },
  })
}

function file(format: TranslationFileFormat): TranslationFile {
  return {
    id: `t-${format}`,
    bookId: 8,
    language: 'vi',
    label: 'Ấn bản 2024',
    originalName: `vi.${format}`,
    format,
    sizeBytes: 1,
    createdAt: '2027-01-01T00:00:00Z',
    canDownload: true,
    canDelete: false,
  }
}

const key = (attachmentId: string): AlignmentKey => ({ userId: 1, bookId: 8, sourceFileId: 21, attachmentId })

function mountPane(originalFormat: TranslationFileFormat, format: TranslationFileFormat, extra: Record<string, unknown> = {}) {
  return mount(TranslationFilePane, {
    props: {
      bookId: 8,
      file: file(format),
      originalFormat,
      initialPrimary: originalFormat === 'pdf' ? { page: 5, total: 100 } : { fraction: 0.3 },
      alignmentKey: key(`t-${format}`),
      layout: 'split',
      splitRatio: 0.5,
      visible: true,
      ...extra,
    },
    global: { stubs: { EpubTranslationView: fakeView('epub'), PdfTranslationView: fakeView('pdf') } },
    attachTo: document.body,
  })
}

enableAutoUnmount(afterEach)

describe('TranslationFilePane', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
  })

  it('PDF + PDF: lock, align, ±1 offset and percentage mode, remembered for the session', async () => {
    const wrapper = mountPane('pdf', 'pdf')
    await flushPromises()
    expect(wrapper.attributes('data-sync-kind')).toBe('pdf-pdf')
    expect(wrapper.get('[data-testid="translation-lock"]').attributes('aria-pressed')).toBe('true')
    expect(seek).toHaveBeenCalledWith({ kind: 'page', page: 5 })

    await wrapper.get('[data-testid="translation-offset-minus"]').trigger('click')
    expect(wrapper.get('[data-testid="translation-offset"]').text()).toBe('-1')
    expect(seek).toHaveBeenLastCalledWith({ kind: 'page', page: 4 })
    expect(wrapper.find('[data-testid="translation-reset"]').exists()).toBe(true)

    await wrapper.get('[data-testid="translation-ratio-mode"]').trigger('click')
    expect(wrapper.get('[data-testid="translation-ratio-mode"]').attributes('aria-pressed')).toBe('true')
    expect(loadAlignment(key('t-pdf'))).toMatchObject({ pdfMode: 'ratio', offset: 0 })
    expect(wrapper.find('[data-testid="translation-same-percent"]').exists()).toBe(false)
  })

  it('EPUB + EPUB: shows "Ước lượng" when chapters cannot be matched', async () => {
    const wrapper = mountPane('epub', 'epub', { primaryOutline: [{ label: 'Preface', level: 0, fraction: 0 }] })
    await flushPromises()
    expect(wrapper.attributes('data-sync-kind')).toBe('epub-epub')
    expect(wrapper.find('[data-testid="translation-estimated"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="translation-align-here"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="translation-offset-minus"]').exists()).toBe(false)
  })

  it.each([
    ['epub', 'pdf'],
    ['pdf', 'epub'],
  ] as const)('cross %s + %s: no lock, one-shot "Đến cùng %%"', async (originalFormat, format) => {
    const wrapper = mountPane(originalFormat, format)
    await flushPromises()
    expect(wrapper.attributes('data-sync-kind')).toBe('cross')
    expect(wrapper.find('[data-testid="translation-lock"]').exists()).toBe(false)
    seek.mockClear()
    await wrapper.get('[data-testid="translation-same-percent"]').trigger('click')
    expect(seek).toHaveBeenCalledTimes(1)
  })

  it('choosing a translation TOC entry unlocks and navigates the translation only', async () => {
    const wrapper = mountPane('pdf', 'pdf')
    await flushPromises()
    await wrapper.get('[data-testid="translation-toc"]').trigger('click')
    await flushPromises()
    const entry = [...document.body.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Chương 1')!
    entry.click()
    await flushPromises()
    expect(goToOutline).toHaveBeenCalledWith(expect.objectContaining({ target: 3 }))
    expect(wrapper.get('[data-testid="translation-lock"]').attributes('aria-pressed')).toBe('false')
  })

  it('follows the original through notifyPrimary', async () => {
    const wrapper = mountPane('pdf', 'pdf')
    await flushPromises()
    ;(wrapper.vm as unknown as { notifyPrimary: (loc: unknown, options?: unknown) => void }).notifyPrimary(
      { page: 40, total: 100 },
      { immediate: true },
    )
    expect(seek).toHaveBeenLastCalledWith({ kind: 'page', page: 40 })
  })

  it('reports a renderer failure to the host instead of falling back to AI', async () => {
    const failing = defineComponent({
      emits: ['failed', 'loading', 'ready'],
      setup(_props, { emit }) {
        onMounted(() => emit('failed', 'UNSAFE'))
        return () => h('div')
      },
    })
    const wrapper = mount(TranslationFilePane, {
      props: { bookId: 8, file: file('epub'), originalFormat: 'epub', alignmentKey: key('t-epub'), layout: 'tabs', splitRatio: 0.5, visible: true },
      global: { stubs: { EpubTranslationView: failing } },
    })
    await flushPromises()
    expect(wrapper.emitted('failed')).toEqual([['UNSAFE']])
  })

  it('EPUB reader: starts below a pinned header and returns flush to the top when unpinned', async () => {
    const wrapper = mountPane('epub', 'epub', { headerInset: true })
    await flushPromises()
    expect(wrapper.attributes('data-header-inset')).toBe('true')
    expect(wrapper.classes()).toEqual(expect.arrayContaining(['top-10', 'sm:top-11']))
    expect(wrapper.classes()).not.toContain('top-0')
    expect(wrapper.find('[role="toolbar"]').exists()).toBe(true)

    await wrapper.setProps({ headerInset: false })
    expect(wrapper.attributes('data-header-inset')).toBeUndefined()
    expect(wrapper.classes()).toContain('top-0')
    expect(wrapper.classes()).not.toContain('top-10')
    expect(wrapper.classes()).not.toContain('sm:top-11')
  })

  it('PDF reader (flex column): ignores the header inset because its header sits above in the flow', async () => {
    const wrapper = mountPane('pdf', 'pdf', { placement: 'flex', headerInset: true })
    await flushPromises()
    expect(wrapper.attributes('data-header-inset')).toBeUndefined()
    expect(wrapper.classes()).not.toContain('top-10')
  })
})
