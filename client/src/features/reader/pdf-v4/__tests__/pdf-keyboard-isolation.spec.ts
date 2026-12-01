import { afterEach, describe, expect, it, vi, type Mock } from 'vitest'
import { mount } from '@vue/test-utils'
import { computed, defineComponent, h, onMounted, onUnmounted } from 'vue'
import { useReaderKeyboardShortcuts, type ShortcutHandlers } from '../../epub/composables/useReaderKeyboardShortcuts'
import { handlePdfLetterShortcut, type PdfLetterShortcutHandlers } from '../lib/pdf-keyboard-shortcuts'

type VoidMock = Mock<() => void>
type BoolMock = Mock<() => boolean>

function epubHandlers() {
  return {
    toggleSidebar: vi.fn<() => void>(),
    toggleSearch: vi.fn<() => void>(),
    toggleBookmark: vi.fn<() => void>(),
    toggleFullscreen: vi.fn<() => void>(),
    cycleFooterMode: vi.fn<() => void>(),
    closePanel: vi.fn<() => void>(),
    goToStart: vi.fn<() => void>(),
    goToEnd: vi.fn<() => void>(),
  } satisfies Record<keyof ShortcutHandlers, VoidMock>
}

function pdfHandlers() {
  return {
    toggleSidebar: vi.fn<() => void>(),
    toggleSearch: vi.fn<() => void>(),
    toggleBookmark: vi.fn<() => boolean>(() => true),
    toggleFullscreen: vi.fn<() => boolean>(() => true),
    toggleHelp: vi.fn<() => void>(),
  } satisfies Record<keyof PdfLetterShortcutHandlers, VoidMock | BoolMock>
}

/** Mirrors ReaderView (EPUB handler on document, guarded) + PdfReaderContent (PDF handler on window). */
function mountReader(format: 'pdf' | 'epub') {
  const epub = epubHandlers()
  const pdf = pdfHandlers()
  const Host = defineComponent({
    setup() {
      const { showHelpModal } = useReaderKeyboardShortcuts(epub, {
        enabled: computed(() => format !== 'pdf'),
      })
      const onKey = (event: KeyboardEvent) => {
        handlePdfLetterShortcut(event, pdf)
      }
      onMounted(() => {
        if (format === 'pdf') window.addEventListener('keydown', onKey)
      })
      onUnmounted(() => window.removeEventListener('keydown', onKey))
      return { showHelpModal }
    },
    render: () => h('div'),
  })
  const wrapper = mount(Host, { attachTo: document.body })
  return { wrapper, epub, pdf }
}

function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}

function totalCalls(handlers: Record<string, VoidMock | BoolMock>) {
  return Object.values(handlers).reduce((sum, fn) => sum + fn.mock.calls.length, 0)
}

describe('PDF keyboard isolation (SCRUM-105 FE-4)', () => {
  let cleanup: (() => void) | null = null

  afterEach(() => {
    cleanup?.()
    cleanup = null
  })

  it.each([
    ['t', 'toggleSidebar'],
    ['s', 'toggleSearch'],
    ['b', 'toggleBookmark'],
    ['f', 'toggleFullscreen'],
    ['?', 'toggleHelp'],
  ] as const)('in a PDF, "%s" runs exactly one handler (%s) and none of the EPUB ones', (key, handler) => {
    const { wrapper, epub, pdf } = mountReader('pdf')
    cleanup = () => wrapper.unmount()

    const event = press(key)

    expect(pdf[handler]).toHaveBeenCalledTimes(1)
    expect(totalCalls(pdf)).toBe(1)
    expect(totalCalls(epub)).toBe(0)
    expect((wrapper.vm as unknown as { showHelpModal: boolean }).showHelpModal).toBe(false)
    expect(event.defaultPrevented).toBe(true)
  })

  it.each(['Home', 'End', 'Escape', 'm'])('in a PDF, "%s" no longer reaches the EPUB handler', (key) => {
    const { wrapper, epub } = mountReader('pdf')
    cleanup = () => wrapper.unmount()

    press(key)

    expect(totalCalls(epub)).toBe(0)
  })

  it('in an EPUB, the EPUB shortcuts still run and the PDF handler is not attached', () => {
    const { wrapper, epub, pdf } = mountReader('epub')
    cleanup = () => wrapper.unmount()

    press('b')
    press('t')
    press('Home')

    expect(epub.toggleBookmark).toHaveBeenCalledTimes(1)
    expect(epub.toggleSidebar).toHaveBeenCalledTimes(1)
    expect(epub.goToStart).toHaveBeenCalledTimes(1)
    expect(totalCalls(pdf)).toBe(0)
  })

  it('defaults to enabled when no option is passed (EPUB callers unchanged)', () => {
    const epub = epubHandlers()
    const Host = defineComponent({
      setup() {
        useReaderKeyboardShortcuts(epub)
      },
      render: () => h('div'),
    })
    const wrapper = mount(Host, { attachTo: document.body })
    cleanup = () => wrapper.unmount()

    press('s')

    expect(epub.toggleSearch).toHaveBeenCalledTimes(1)
  })
})

describe('handlePdfLetterShortcut', () => {
  it('ignores modified keys so Ctrl/Cmd+F and copy keep their meaning', () => {
    const pdf = pdfHandlers()
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      const event = new KeyboardEvent('keydown', { key: 'f', cancelable: true, ...init })
      expect(handlePdfLetterShortcut(event, pdf)).toBe(false)
    }
    expect(totalCalls(pdf)).toBe(0)
  })

  it('ignores typing in a field', () => {
    const pdf = pdfHandlers()
    const input = document.createElement('input')
    document.body.appendChild(input)
    const event = new KeyboardEvent('keydown', { key: 's', bubbles: true, cancelable: true })
    input.addEventListener('keydown', (e) => handlePdfLetterShortcut(e, pdf))
    input.dispatchEvent(event)

    expect(totalCalls(pdf)).toBe(0)
    expect(event.defaultPrevented).toBe(false)
    input.remove()
  })

  it('leaves "b" and "f" alone when bookmarks or fullscreen are unavailable', () => {
    const pdf = pdfHandlers()
    pdf.toggleBookmark.mockReturnValue(false)
    pdf.toggleFullscreen.mockReturnValue(false)

    const b = new KeyboardEvent('keydown', { key: 'b', cancelable: true })
    const f = new KeyboardEvent('keydown', { key: 'f', cancelable: true })

    expect(handlePdfLetterShortcut(b, pdf)).toBe(false)
    expect(handlePdfLetterShortcut(f, pdf)).toBe(false)
    expect(b.defaultPrevented).toBe(false)
    expect(f.defaultPrevented).toBe(false)
  })
})
