import { defineComponent, h } from 'vue'
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PdfReaderFooter from '../components/PdfReaderFooter.vue'

const passthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h('div', slots.default?.()),
})

function mountFooter(overrides: Record<string, unknown> = {}) {
  return mount(PdfReaderFooter, {
    props: {
      pageStart: 12,
      pageEnd: 12,
      totalPages: 200,
      percent: 6,
      canPrev: true,
      canNext: true,
      bookmarkAvailable: true,
      bookmarked: false,
      ...overrides,
    },
    global: { stubs: { Tooltip: passthrough, TooltipTrigger: passthrough, TooltipContent: passthrough } },
    attachTo: document.body,
  })
}

describe('PdfReaderFooter', () => {
  it('labels pages, not chapters, with the stored percentage', () => {
    const wrapper = mountFooter()

    expect(wrapper.get('[data-pdf-footer-page-label]').text()).toBe('Page 12/200 · 6%')
    wrapper.unmount()
  })

  it('shows a spread as a page range', () => {
    const wrapper = mountFooter({ pageStart: 12, pageEnd: 13, percent: 6.5 })

    expect(wrapper.get('[data-pdf-footer-page-label]').text()).toBe('Page 12–13/200 · 7%')
    wrapper.unmount()
  })

  it('gives the progress slider its own accessible name, distinct from zoom', () => {
    const wrapper = mountFooter()
    const slider = wrapper.get('input[type="range"]')

    expect(slider.attributes('aria-label')).toBe('Reading progress')
    expect(slider.attributes('aria-label')).not.toMatch(/zoom/i)
    expect(slider.attributes('aria-valuetext')).toBe('Page 12 of 200, 6%')
    expect((slider.element as HTMLInputElement).value).toBe('0.06')
    wrapper.unmount()
  })

  it('emits a 0–1 seek when the slider is released', async () => {
    const wrapper = mountFooter()
    const slider = wrapper.get('input[type="range"]')

    ;(slider.element as HTMLInputElement).value = '0.5'
    await slider.trigger('input')
    expect(wrapper.emitted('seek')).toBeUndefined()
    await slider.trigger('change')

    expect(wrapper.emitted('seek')).toEqual([[0.5]])
    wrapper.unmount()
  })

  it('hides the bookmark toggle until bookmarks have loaded', () => {
    const wrapper = mountFooter({ bookmarkAvailable: false })

    expect(wrapper.find('[data-pdf-bookmark-toggle]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows the bookmarked state and emits a toggle', async () => {
    const wrapper = mountFooter({ bookmarked: true })
    const toggle = wrapper.get('[data-pdf-bookmark-toggle]')

    expect(toggle.attributes('aria-label')).toBe('Remove bookmark from this page')
    expect(toggle.attributes('aria-pressed')).toBe('true')
    expect(toggle.classes()).toContain('!text-primary')
    await toggle.trigger('click')

    expect(wrapper.emitted('toggleBookmark')).toHaveLength(1)
    wrapper.unmount()
  })

  it('turns pages and disables the ends', async () => {
    const wrapper = mountFooter({ canPrev: false })

    expect(wrapper.get('button[aria-label="Previous page"]').attributes('disabled')).toBeDefined()
    await wrapper.get('button[aria-label="Next page"]').trigger('click')

    expect(wrapper.emitted('nextPage')).toHaveLength(1)
    expect(wrapper.emitted('previousPage')).toBeUndefined()
    wrapper.unmount()
  })

  it('jumps to a typed page, clamped to the document', async () => {
    const wrapper = mountFooter()

    await wrapper.get('[data-pdf-footer-page-label]').trigger('click')
    const input = wrapper.get('input[type="number"]')
    await input.setValue('999')
    await input.trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('goToPage')).toEqual([[200]])
    expect(wrapper.find('input[type="number"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('disables seeking while there are no pages', () => {
    const wrapper = mountFooter({ pageStart: 0, pageEnd: 0, totalPages: 0, percent: 0, canPrev: false, canNext: false })

    expect(wrapper.get('input[type="range"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-pdf-footer-page-label]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
})
