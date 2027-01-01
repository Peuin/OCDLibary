import { mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useVisibility } from '../../shared/composables/useVisibility'
import { reserveReaderHeaderSpace } from '../lib/reader-header-inset'

function mountVisibility() {
  let visibility!: ReturnType<typeof useVisibility>
  const wrapper = mount(
    defineComponent({
      setup() {
        visibility = useVisibility()
        return () => null
      },
    }),
  )
  const inset = (tapZonesOpen = false) =>
    reserveReaderHeaderSpace({ isPinned: visibility.isPinned.value, headerVisible: visibility.headerVisible.value, tapZonesOpen })
  return { wrapper, visibility, inset }
}

describe('reserveReaderHeaderSpace (EPUB reader header vs translation pane)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('reserves space under the header pinned by default', () => {
    const { wrapper, inset } = mountVisibility()
    expect(inset()).toBe(true)
    wrapper.unmount()
  })

  it('drops the space once unpinned, including while the header briefly shows, and restores it when pinned again', () => {
    const { wrapper, visibility, inset } = mountVisibility()
    visibility.togglePinned()
    expect(visibility.isPinned.value).toBe(false)
    expect(visibility.headerVisible.value).toBe(true)
    expect(inset()).toBe(false)

    vi.advanceTimersByTime(3000)
    expect(visibility.headerVisible.value).toBe(false)
    expect(inset()).toBe(false)

    visibility.togglePinned()
    expect(inset()).toBe(true)
    wrapper.unmount()
  })

  it('drops the space when overlays are hidden or the tap-zone guide hides the header', () => {
    const { wrapper, visibility, inset } = mountVisibility()
    expect(inset(true)).toBe(false)
    visibility.hideOverlays(true)
    expect(inset()).toBe(false)
    wrapper.unmount()
  })
})
