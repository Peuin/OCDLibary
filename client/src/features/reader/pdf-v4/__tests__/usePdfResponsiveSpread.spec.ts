import { mount } from '@vue/test-utils'
import { defineComponent, ref, shallowRef } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SpreadMode, type SpreadScope } from '@embedpdf/plugin-spread'
import type { ScrollScope } from '@embedpdf/plugin-scroll'
import type { PdfReaderSettings } from '@bookorbit/types'
import { usePdfResponsiveSpread } from '../composables/usePdfResponsiveSpread'

let resizeCallback: (() => void) | null = null

class FakeResizeObserver {
  constructor(callback: () => void) {
    resizeCallback = callback
  }
  observe() {}
  disconnect() {}
}

function createSurface(width: number, height = 900) {
  const element = document.createElement('div')
  const size = { width, height }
  element.getBoundingClientRect = () => ({ ...size, top: 0, left: 0, right: size.width, bottom: size.height, x: 0, y: 0, toJSON: () => ({}) })
  return { element, size }
}

function setup(currentPage: number, width: number) {
  let mode = SpreadMode.None
  const spreadScope = {
    getSpreadMode: vi.fn(() => mode),
    setSpreadMode: vi.fn((next: SpreadMode) => {
      mode = next
    }),
  } as unknown as SpreadScope
  const scrollScope = {
    getCurrentPage: vi.fn(() => currentPage),
    scrollToPage: vi.fn(),
  } as unknown as ScrollScope
  const surfaceInfo = createSurface(width)
  const surface = ref<HTMLElement | null>(surfaceInfo.element)
  const preference = ref<PdfReaderSettings['spread']>('auto')
  const spread = shallowRef<SpreadScope | null>(spreadScope)
  const scroll = shallowRef<ScrollScope | null>(scrollScope)
  const wrapper = mount(
    defineComponent({
      setup() {
        usePdfResponsiveSpread(surface, preference, spread, scroll)
        return () => null
      },
    }),
  )
  return { wrapper, spreadScope, scrollScope, size: surfaceInfo.size }
}

describe('usePdfResponsiveSpread', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0)
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    resizeCallback = null
  })

  it('keeps the current page when the surface narrows from two pages to one', async () => {
    const { wrapper, spreadScope, scrollScope, size } = setup(37, 1440)
    expect(spreadScope.setSpreadMode).toHaveBeenLastCalledWith(SpreadMode.Odd)
    vi.mocked(scrollScope.scrollToPage).mockClear()

    size.width = 690
    resizeCallback?.()

    expect(spreadScope.setSpreadMode).toHaveBeenLastCalledWith(SpreadMode.None)
    expect(scrollScope.scrollToPage).toHaveBeenCalledWith({ pageNumber: 37, behavior: 'instant' })
    wrapper.unmount()
  })

  it('does not scroll when the spread mode stays the same', () => {
    const { wrapper, spreadScope, scrollScope } = setup(37, 1440)
    vi.mocked(spreadScope.setSpreadMode).mockClear()
    vi.mocked(scrollScope.scrollToPage).mockClear()

    resizeCallback?.()

    expect(spreadScope.setSpreadMode).not.toHaveBeenCalled()
    expect(scrollScope.scrollToPage).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('leaves the first page to the initial page restore', () => {
    const { wrapper, spreadScope, scrollScope } = setup(1, 1440)
    expect(spreadScope.setSpreadMode).toHaveBeenCalledWith(SpreadMode.Odd)
    expect(scrollScope.scrollToPage).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
