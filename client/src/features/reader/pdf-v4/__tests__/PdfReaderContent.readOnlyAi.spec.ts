import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, ref, shallowRef } from 'vue'
import type { PdfReaderSettings } from '@bookorbit/types'

const permissions = vi.hoisted(() => ({ granted: new Set<string>() }))
const translation = vi.hoisted(() => ({
  getTranslationStatus: vi.fn<() => Promise<{ enabled: boolean; languages: { code: string; name: string }[] }>>(),
  getTranslationPreferences: vi.fn<() => Promise<{ targetLang: string; layout: 'split'; syncScroll: boolean }>>(),
  updateTranslationPreferences: vi.fn<(preferences: unknown) => Promise<unknown>>(),
  translateBatch: vi.fn<(request: unknown, signal?: AbortSignal) => Promise<unknown>>(),
  reuseTranslationBatch:
    vi.fn<
      (
        request: { segments: { id: string; text: string }[] },
        signal?: AbortSignal,
      ) => Promise<{ segments: { id: string; text: string; cached: boolean }[] }>
    >(),
}))
const engine = vi.hoisted(() => ({
  extractText: vi.fn<(doc: unknown, pages: number[]) => { abort: () => void; toPromise: () => Promise<string> }>(),
  getPageTextRuns: vi.fn<(doc: unknown, page: unknown) => { toPromise: () => Promise<{ runs: { text: string }[] }> }>(),
}))

vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: (name: string) => permissions.granted.has(name) }),
}))
vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user: ref({ id: 7 }) }) }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { bookId: '3', fileId: '12' }, query: {} }),
  useRouter: () => ({ back: vi.fn<() => void>(), push: vi.fn<() => Promise<void>>(), replace: vi.fn<() => Promise<void>>() }),
  RouterLink: defineComponent({
    setup:
      (_props, { slots }) =>
      () =>
        h('a', slots.default?.()),
  }),
}))
vi.mock('@/lib/api', () => ({
  api: vi.fn<(input: RequestInfo | URL) => Promise<Response>>(async (input) => {
    const url = String(input)
    if (url.includes('/translation-files')) return new Response(JSON.stringify({ items: [], canUpload: false, maxBytes: 0 }), { status: 200 })
    return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } })
  }),
  getValidToken: vi.fn<() => Promise<string>>(async () => 'token'),
}))
vi.mock('../../parallel/api/translation.api', () => translation)

// The translation-file pane pulls in a second PDFium engine; this spec covers the AI source only.
vi.mock('../../translation-file/components/TranslationFilePane.vue', () => ({
  default: defineComponent({ name: 'TranslationFilePane', render: () => null }),
}))

const pdfDocument = { pages: [{}, {}], isEncrypted: false, isOwnerUnlocked: false, permissions: 0 }
vi.mock('@embedpdf/core/vue', () => ({
  useDocumentState: () => ref({ document: pdfDocument, status: 'loaded' }),
  useRegistry: () => ({ registry: ref({ getEngine: () => engine }) }),
}))

function capability() {
  return { provides: shallowRef(null), state: ref({}) }
}
vi.mock('@embedpdf/plugin-annotation/vue', async (importOriginal) => ({ ...(await importOriginal<object>()), useAnnotationCapability: capability }))
vi.mock('@embedpdf/plugin-bookmark/vue', async (importOriginal) => ({ ...(await importOriginal<object>()), useBookmarkCapability: capability }))
vi.mock('@embedpdf/plugin-rotate/vue', async (importOriginal) => ({ ...(await importOriginal<object>()), useRotate: capability }))
vi.mock('@embedpdf/plugin-scroll/vue', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useScroll: () => ({ provides: shallowRef(null), state: ref({ currentPage: 1, totalPages: 2 }) }),
  useScrollCapability: capability,
}))
vi.mock('@embedpdf/plugin-selection/vue', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSelectionCapability: capability,
  useSelectionPlugin: () => ({ plugin: shallowRef(null) }),
}))
vi.mock('@embedpdf/plugin-pan/vue', async (importOriginal) => ({ ...(await importOriginal<object>()), usePan: capability }))
vi.mock('@embedpdf/plugin-interaction-manager/vue', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useInteractionManager: capability,
}))
vi.mock('@embedpdf/plugin-spread/vue', async (importOriginal) => ({ ...(await importOriginal<object>()), useSpread: capability }))
vi.mock('@embedpdf/plugin-zoom/vue', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useZoom: () => ({ provides: shallowRef(null), state: ref({ zoomLevel: 'fit-page', currentZoomLevel: 1 }) }),
}))
vi.mock('@embedpdf/plugin-document-manager/vue', () => ({
  DocumentContent: defineComponent({ name: 'DocumentContent', render: () => null }),
}))

import ParallelReaderMenu from '../../parallel/ParallelReaderMenu.vue'
import { clearTranslationSessionCache } from '../../parallel/composables/useSectionTranslator'
import PdfReaderContent from '../components/PdfReaderContent.vue'

const SETTINGS: PdfReaderSettings = { scrollMode: 'page', spread: 'none', zoomMode: 'fit-page', customScale: 1, rotation: 0, pageTransition: 'flip' }
const LANGUAGES = [{ code: 'vi', name: 'Vietnamese' }]

const slotStub = (name: string, slots: string[]) =>
  defineComponent({
    name,
    setup: (_props, ctx) => () =>
      h(
        'div',
        slots.map((slot) => ctx.slots[slot]?.()),
      ),
  })

function mountContent(props: Record<string, unknown> = {}) {
  return mount(PdfReaderContent, {
    props: { documentId: 'pdf', bookId: 3, fileId: 12, initialPage: 1, settings: SETTINGS, ...props },
    global: {
      stubs: {
        ReaderChromeFrame: slotStub('ReaderChromeFrame', ['header', 'default']),
        PdfReaderHeader: slotStub('PdfReaderHeader', ['extraActions']),
        PdfReaderSidebar: true,
        PdfReaderFooter: true,
        PdfReaderSettingsPanel: true,
        PdfDocumentViewport: true,
        PdfSelectionPopup: true,
        InlineNoteComposer: true,
        SelectionLookup: true,
        NoteDialog: true,
        KeyboardShortcutsModal: true,
        TranslationSourceMenu: true,
        teleport: true,
      },
    },
  })
}

enableAutoUnmount(afterEach)
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('PdfReaderContent for a reader without the AI translation permission', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    vi.clearAllMocks()
    clearTranslationSessionCache()
    localStorage.clear()
    permissions.granted = new Set()
    translation.getTranslationStatus.mockResolvedValue({ enabled: true, languages: LANGUAGES })
    translation.getTranslationPreferences.mockResolvedValue({ targetLang: 'vi', layout: 'split', syncScroll: true })
    translation.updateTranslationPreferences.mockImplementation(async (preferences) => preferences)
    translation.reuseTranslationBatch.mockImplementation(async (request) => ({
      segments: request.segments.map((segment) => ({ id: segment.id, text: `Bản dịch: ${segment.text}`, cached: true })),
    }))
    engine.getPageTextRuns.mockImplementation(() => ({ toPromise: async () => ({ runs: [{ text: 'PDF text' }] }) }))
    engine.extractText.mockImplementation(() => ({ abort: vi.fn<() => void>(), toPromise: async () => 'First page' }))
  })

  it('loads the AI status, shows the AI menu in reuse mode and reads cached text without the provider endpoint', async () => {
    const wrapper = mountContent()
    await flushPromises()

    expect(translation.getTranslationStatus).toHaveBeenCalledTimes(1)
    const menu = wrapper.getComponent(ParallelReaderMenu)
    expect(menu.props('reuseOnly')).toBe(true)
    expect(wrapper.find('[data-testid="parallel-menu-trigger"]').exists()).toBe(true)

    menu.vm.$emit('toggle')
    await flushPromises()

    expect(translation.reuseTranslationBatch).toHaveBeenCalled()
    expect(translation.reuseTranslationBatch.mock.calls[0]?.[0]).toMatchObject({ bookFileId: 12, targetLang: 'vi' })
    expect(translation.translateBatch).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Bản dịch: First page')
  })

  it('keeps reading cached text while no AI provider is configured', async () => {
    translation.getTranslationStatus.mockResolvedValue({ enabled: false, languages: LANGUAGES })
    const wrapper = mountContent()
    await flushPromises()

    const menu = wrapper.getComponent(ParallelReaderMenu)
    expect(menu.props('providerEnabled')).toBe(false)
    menu.vm.$emit('toggle')
    await flushPromises()

    expect(translation.reuseTranslationBatch).toHaveBeenCalled()
    expect(translation.translateBatch).not.toHaveBeenCalled()
  })

  it('does not start the AI source in peek mode', async () => {
    mountContent({ peekMode: true })
    await flushPromises()
    expect(translation.getTranslationStatus).not.toHaveBeenCalled()
  })
})
