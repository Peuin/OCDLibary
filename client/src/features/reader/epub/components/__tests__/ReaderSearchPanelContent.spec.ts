import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ReaderSearchPanelContent from '../ReaderSearchPanelContent.vue'
import { MIN_SEARCH_QUERY_LENGTH } from '../../composables/useSearch'

const dynamicScrollerStub = {
  props: ['items'],
  template:
    '<div data-testid="epub-search-results"><template v-for="(item, index) in items" :key="item.id"><slot :item="item" :index="index" :active="true" /></template></div>',
}

const globalStubs = {
  stubs: {
    DynamicScroller: dynamicScrollerStub,
    DynamicScrollerItem: { template: '<div><slot /></div>' },
  },
}

function mountPanel(props: Record<string, unknown> = {}) {
  return mount(ReaderSearchPanelContent, {
    props: {
      results: [],
      isSearching: false,
      ...props,
    },
    global: globalStubs,
  })
}

const result = {
  cfi: 'epubcfi(/6/4)',
  sectionTitle: 'Chapter 1',
  excerpt: { pre: 'A ', match: 'dragon', post: ' appears' },
}

describe('ReaderSearchPanelContent', () => {
  it('debounces search input and emits trimmed query', async () => {
    vi.useFakeTimers()
    const wrapper = mountPanel()

    await wrapper.get('input').setValue('  dragons  ')
    vi.advanceTimersByTime(599)
    expect(wrapper.emitted('search')).toBeUndefined()
    vi.advanceTimersByTime(1)
    expect(wrapper.emitted('search')?.[0]).toEqual(['dragons'])

    vi.useRealTimers()
  })

  it('requires minimum query length before searching', async () => {
    vi.useFakeTimers()
    const wrapper = mountPanel()

    await wrapper.get('input').setValue('x'.repeat(MIN_SEARCH_QUERY_LENGTH - 1))
    vi.advanceTimersByTime(700)

    expect(wrapper.emitted('search')).toBeUndefined()
    expect(wrapper.emitted('clear')?.length).toBe(1)
    expect(wrapper.text()).toContain(`Type at least ${MIN_SEARCH_QUERY_LENGTH} characters`)
    vi.useRealTimers()
  })

  it('emits clear when input becomes empty and when clear button is clicked', async () => {
    const wrapper = mountPanel()

    await wrapper.get('input').setValue('abc')
    await wrapper.get('input').setValue('')
    expect(wrapper.emitted('clear')?.length).toBe(1)

    await wrapper.get('input').setValue('again')
    await wrapper.get('button[class*="size-6"]').trigger('click')
    expect(wrapper.emitted('clear')?.length).toBe(3)
  })

  it('keeps a single clear button and hides the native search cancel button', () => {
    const wrapper = mountPanel({ initialQuery: 'dragons' })

    // Exactly one dismiss button: the in-input clear icon. The sidebar header owns the close button.
    expect(wrapper.findAll('button')).toHaveLength(1)
    expect(wrapper.find('button[aria-label="Clear search"]').exists()).toBe(true)
    expect(wrapper.find('button.viewer-btn').exists()).toBe(false)

    const input = wrapper.get('input')
    expect(input.classes()).toContain('[&::-webkit-search-cancel-button]:hidden')
  })

  it('syncs the input from initialQuery without emitting a second search', async () => {
    vi.useFakeTimers()
    const wrapper = mountPanel()
    await wrapper.get('input').setValue('first')
    vi.advanceTimersByTime(700)
    expect(wrapper.emitted('search')?.[0]).toEqual(['first'])

    await wrapper.setProps({ initialQuery: 'dragons' })
    vi.advanceTimersByTime(700)

    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('dragons')
    expect(wrapper.emitted('search')).toHaveLength(1)

    vi.useRealTimers()
  })

  it('emits navigate from a result and respects the navigation lock', async () => {
    const wrapper = mountPanel({ initialQuery: 'dragons', results: [result] })

    await wrapper.get('[data-testid="epub-search-result"]').trigger('click')
    expect(wrapper.emitted('navigate')?.[0]).toEqual(['epubcfi(/6/4)'])

    await wrapper.setProps({ navigationLocked: true })
    await wrapper.get('[data-testid="epub-search-result"]').trigger('click')
    expect(wrapper.emitted('navigate')).toHaveLength(1)
  })
})
