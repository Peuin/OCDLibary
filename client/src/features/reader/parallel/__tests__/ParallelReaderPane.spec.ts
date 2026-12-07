import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import type { RelocateDetail } from '../../epub/composables/useFoliate'
import * as translationApi from '../api/translation.api'
import ParallelReaderPane from '../ParallelReaderPane.vue'
import { clearTranslationSessionCache } from '../composables/useSectionTranslator'
import type { ParallelPosition } from '../lib/parallel-sync'

type ChapterLoad = (doc: Document, viewEl: HTMLElement, sectionIndex?: number) => void

const foliateMock = vi.hoisted(() => ({
  open: vi.fn<(...args: unknown[]) => Promise<void>>(),
  goTo: vi.fn<(target: string | number) => unknown>(),
  renderer: { setAttribute: () => {}, removeAttribute: () => {} },
  onChapterLoad: null as ChapterLoad | null,
  onRelocate: null as ((detail: RelocateDetail) => void) | null,
  canNavigate: null as (() => boolean) | null,
  view: {
    goTo: vi.fn<(target: string | number) => unknown>(),
    goToFraction: vi.fn<(fraction: number) => unknown>(),
    next: vi.fn<() => unknown>(),
    prev: vi.fn<() => unknown>(),
    lastLocation: null as { location?: { current: number; total: number } } | null,
    // Stands in for foliate's CFI builder: names the block the range starts at and its offset.
    getCFI: vi.fn<(index: number, range: Range) => string | null>((index, range) => {
      const node = range.startContainer as Element
      const position = Array.from(node.parentElement?.children ?? []).indexOf(node)
      return `block:${index}:${node.nodeName.toLowerCase()}[${position}]:${range.startOffset}`
    }),
  },
}))

vi.mock('../../epub/composables/useFoliate', () => ({
  useFoliate: (
    _container: unknown,
    onRelocate: (detail: RelocateDetail) => void,
    _onApplyStyles: unknown,
    _onMiddleTap: unknown,
    onChapterLoad: ChapterLoad,
    canNavigate: () => boolean,
  ) => {
    foliateMock.onChapterLoad = onChapterLoad
    foliateMock.onRelocate = onRelocate
    foliateMock.canNavigate = canNavigate
    return {
      loading: ref(false),
      error: ref(null),
      view: ref(foliateMock.view),
      open: foliateMock.open,
      goTo: foliateMock.goTo,
      getRenderer: () => foliateMock.renderer,
    }
  },
}))

vi.mock('vue-sonner', () => ({ toast: { error: vi.fn<(message: string) => void>() } }))

function mountPane(props: Record<string, unknown> = {}) {
  return mount(ParallelReaderPane, {
    props: {
      bookId: 3,
      fileId: 12,
      initialCfi: 'epubcfi(/6/4!/4/2)',
      targetLang: 'vi',
      layout: 'split',
      splitRatio: 0.5,
      visible: true,
      background: 'white',
      applyStyles: vi.fn<(renderer: unknown) => void>(),
      ...props,
    },
  })
}

describe('ParallelReaderPane', () => {
  beforeEach(() => {
    clearTranslationSessionCache()
    foliateMock.open.mockReset().mockResolvedValue()
    foliateMock.goTo.mockReset()
    foliateMock.view.goTo.mockReset()
    foliateMock.view.goToFraction.mockReset()
    foliateMock.view.next.mockReset()
    foliateMock.view.prev.mockReset()
    foliateMock.view.lastLocation = { location: { current: 1, total: 10 } }
    foliateMock.view.getCFI.mockClear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('opens the same file at the original position and hands its controls to the reader', async () => {
    const wrapper = mountPane()
    await flushPromises()

    expect(foliateMock.open).toHaveBeenCalledWith(3, 12, 'epub', { cfi: 'epubcfi(/6/4!/4/2)', fixedLayoutSpread: undefined })
    const ready = wrapper.emitted('ready')![0]![0] as { goTo: (pos: ParallelPosition) => unknown }
    await ready.goTo({ fraction: 0.4 })
    expect(foliateMock.view.goToFraction).toHaveBeenCalledWith(0.4)
    expect(foliateMock.view.next).toHaveBeenCalled()
    await ready.goTo({ cfi: 'epubcfi(/6/6)' })
    expect(foliateMock.view.goTo).toHaveBeenCalledWith('epubcfi(/6/6)')

    wrapper.unmount()
    expect(wrapper.emitted('ready')!.at(-1)).toEqual([null])
  })

  it('translates each loaded section in place', async () => {
    vi.spyOn(translationApi, 'translateBatch').mockImplementation(async (request) => ({
      segments: request.segments.map((segment) => ({ id: segment.id, text: `vi:${segment.text}`, cached: false })),
    }))
    mountPane()
    await flushPromises()
    const doc = new DOMParser().parseFromString('<html><head></head><body><p>Hello</p></body></html>', 'text/html')

    foliateMock.onChapterLoad!(doc, document.createElement('div'), 0)
    await flushPromises()

    expect(doc.querySelector('p')!.textContent).toBe('vi:Hello')
    expect(doc.getElementById('bo-parallel-pane-style')).not.toBeNull()
  })

  it('leaves page keys to the original view', async () => {
    const wrapper = mountPane()
    await flushPromises()
    expect(foliateMock.canNavigate!()).toBe(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(foliateMock.canNavigate!()).toBe(false)
    wrapper.unmount()
  })

  it('reopens in the new language at the last position', async () => {
    const wrapper = mountPane()
    await flushPromises()
    await wrapper.setProps({ targetLang: 'fr' })
    await flushPromises()

    expect(foliateMock.open).toHaveBeenCalledTimes(2)
    expect(foliateMock.open.mock.calls[1]).toEqual([3, 12, 'epub', { cfi: 'epubcfi(/6/4!/4/2)', fixedLayoutSpread: undefined }])
  })

  it('resizes the columns from the keyboard on the divider', async () => {
    const wrapper = mountPane({ splitRatio: 0.5 })
    await wrapper.find('[role="separator"]').trigger('keydown', { key: 'ArrowRight' })
    await wrapper.find('[role="separator"]').trigger('keydown', { key: 'ArrowLeft' })
    expect(wrapper.emitted('update:splitRatio')).toEqual([[0.52], [0.48]])
  })

  it('has no divider and covers the reader in tabs mode', () => {
    const wrapper = mountPane({ layout: 'tabs', visible: false })
    expect(wrapper.find('[role="separator"]').exists()).toBe(false)
    expect(wrapper.classes()).toContain('invisible')
    expect(wrapper.attributes('aria-hidden')).toBe('true')
  })

  it('restyles itself when the reader settings change', async () => {
    const applyStyles = vi.fn<(renderer: unknown) => void>()
    const wrapper = mountPane({ applyStyles, styleKey: 'a' })
    await flushPromises()
    applyStyles.mockClear()

    await wrapper.setProps({ styleKey: 'b' })
    expect(applyStyles).toHaveBeenCalledWith(foliateMock.renderer)
  })

  it('rebuilds at its position when the reader changes flow or spread', async () => {
    const wrapper = mountPane({ reopenKey: 'paginated|auto', fixedLayoutSpread: 'auto' })
    await flushPromises()
    foliateMock.onRelocate!({ cfi: 'epubcfi(/6/10)' })

    await wrapper.setProps({ reopenKey: 'scrolled|none', fixedLayoutSpread: 'none' })
    await flushPromises()
    expect(foliateMock.open).toHaveBeenLastCalledWith(3, 12, 'epub', { cfi: 'epubcfi(/6/10)', fixedLayoutSpread: 'none' })
  })

  describe('re-anchoring after the translation reflows the section', () => {
    let frame: HTMLIFrameElement

    function translateTo(text: (source: string) => string) {
      vi.spyOn(translationApi, 'translateBatch').mockImplementation(async (request) => ({
        segments: request.segments.map((segment) => ({ id: segment.id, text: text(segment.text), cached: false })),
      }))
    }

    async function showSection(html: string) {
      const wrapper = mountPane()
      await flushPromises()
      foliateMock.goTo.mockImplementation(() => {
        // The relocate a re-anchor causes must not be echoed to the original.
        foliateMock.onRelocate!({ cfi: 'epubcfi(/6/8!/4/2)', index: 3 })
        return Promise.resolve()
      })
      frame = document.createElement('iframe')
      document.body.append(frame)
      const doc = frame.contentDocument!
      doc.body.innerHTML = html
      return { wrapper, doc }
    }

    function relocateInside(doc: Document, node: Node, offset: number, cfi: string) {
      const range = doc.createRange()
      range.setStart(node, offset)
      range.collapse(true)
      foliateMock.onRelocate!({ cfi, range, index: 3 })
    }

    beforeEach(() => {
      vi.useFakeTimers()
    })

    afterEach(() => {
      frame?.remove()
      vi.useRealTimers()
    })

    it('goes to the start of the block it was showing when the translation is shorter than the source', async () => {
      translateTo((source) => (source.startsWith('A long') ? 'Ngắn.' : `vi:${source}`))
      const { wrapper, doc } = await showSection('<p>Intro.</p><p>A long source paragraph that the translation will shorten.</p>')
      const paragraph = doc.querySelectorAll('p')[1]!
      relocateInside(doc, paragraph.firstChild!, 40, 'epubcfi(/6/8!/4/4/1:40)')
      const relocatesBefore = wrapper.emitted('relocate')!.length

      foliateMock.onChapterLoad!(doc, document.createElement('div'), 3)
      await vi.advanceTimersByTimeAsync(300)

      expect(paragraph.textContent).toBe('Ngắn.')
      expect(foliateMock.goTo).toHaveBeenCalledTimes(1)
      expect(foliateMock.goTo).toHaveBeenCalledWith('block:3:p[1]:0')
      expect(foliateMock.goTo).not.toHaveBeenCalledWith('epubcfi(/6/8!/4/4/1:40)')
      const range = foliateMock.view.getCFI.mock.calls[0]![1]
      expect(range.startContainer).toBe(paragraph)
      expect(range.collapsed).toBe(true)
      expect(wrapper.emitted('relocate')!.length).toBe(relocatesBefore)
    })

    it('anchors to the segment when the translation flattens its inline markup', async () => {
      translateTo(() => 'Trước nhấn sau')
      const { doc } = await showSection('<p>Before <em>stressed</em> after</p>')
      const paragraph = doc.querySelector('p')!
      const emphasised = doc.querySelector('em')!.firstChild!
      relocateInside(doc, emphasised, 3, 'epubcfi(/6/8!/4/2/2/1:3)')

      foliateMock.onChapterLoad!(doc, document.createElement('div'), 3)
      await vi.advanceTimersByTimeAsync(300)

      expect(doc.querySelector('em')).toBeNull()
      expect(emphasised.isConnected).toBe(false)
      expect(foliateMock.goTo).toHaveBeenCalledTimes(1)
      expect(foliateMock.goTo).toHaveBeenCalledWith('block:3:p[0]:0')
      expect(foliateMock.view.getCFI.mock.calls[0]![1].startContainer).toBe(paragraph)
    })

    it('does not move when it has no block to anchor to', async () => {
      translateTo((source) => `vi:${source}`)
      const { doc } = await showSection('<p>Hello</p>')
      foliateMock.onRelocate!({ cfi: 'epubcfi(/6/8!/4/2/1:2)', index: 3 })

      foliateMock.onChapterLoad!(doc, document.createElement('div'), 3)
      await vi.advanceTimersByTimeAsync(300)

      expect(doc.querySelector('p')!.textContent).toBe('vi:Hello')
      expect(foliateMock.goTo).not.toHaveBeenCalled()
    })
  })
})
