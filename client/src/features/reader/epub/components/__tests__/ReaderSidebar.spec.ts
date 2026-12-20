import { mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ReaderSidebar from '../ReaderSidebar.vue'
import type { EpubSidebarTab } from '../../utils'

const passthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h('div', slots.default?.()),
})

const sheetStub = defineComponent({
  props: { open: { type: Boolean, default: false } },
  setup:
    (props, { slots }) =>
    () =>
      props.open ? h('div', { 'data-testid': 'bottom-sheet' }, slots.default?.()) : null,
})

const dynamicScrollerStub = {
  props: ['items'],
  template:
    '<div data-testid="epub-search-results"><template v-for="(item, index) in items" :key="item.id"><slot :item="item" :index="index" :active="true" /></template></div>',
}

describe('ReaderSidebar', () => {
  const scrollIntoView = vi.fn<() => void>()

  beforeEach(() => {
    scrollIntoView.mockClear()
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    })
  })

  const global = {
    stubs: {
      Tooltip: passthrough,
      TooltipTrigger: passthrough,
      TooltipContent: passthrough,
      ReaderBottomSheet: sheetStub,
      DynamicScroller: dynamicScrollerStub,
      DynamicScrollerItem: { template: '<div><slot /></div>' },
    },
  }

  async function flushScrollWatcher() {
    await nextTick()
    await nextTick()
  }

  function makeBaseProps() {
    return {
      open: true,
      layout: 'dock' as const,
      activeTab: 'chapters' as const,
      chapters: [],
      bookmarks: [],
      annotations: [],
      currentCfi: null,
      locationMetaByCfi: {},
      activeHref: '',
      expandedHrefs: new Set<string>(),
      pinned: false,
      searchResults: [],
      isSearching: false,
      searchQuery: '',
    }
  }

  function mountSidebar(props: Record<string, unknown> = {}) {
    const wrapper = mount(ReaderSidebar, {
      props: {
        ...makeBaseProps(),
        // The tab is controlled, so the harness plays the parent role ReaderView does.
        'onUpdate:activeTab': (tab: EpubSidebarTab) => void wrapper.setProps({ activeTab: tab }),
        ...props,
      },
      global,
    })
    return wrapper
  }

  async function openTab(wrapper: VueWrapper, label: string) {
    await wrapper.get(`button[aria-label="${label}"]`).trigger('click')
    await flushScrollWatcher()
  }

  it('keeps the icon rail visible while closed and opens the requested tab', async () => {
    const wrapper = mountSidebar({ open: false })

    expect(wrapper.find('[role="tablist"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="epub-sidebar-panel"]').exists()).toBe(false)

    await wrapper.get('button[aria-label="Search"]').trigger('click')
    expect(wrapper.emitted('update:activeTab')?.[0]).toEqual(['search'])

    await wrapper.setProps({ open: true })
    expect(wrapper.find('[data-testid="epub-sidebar-panel"]').exists()).toBe(true)
    expect(wrapper.get('input[type="search"]').attributes('placeholder')).toContain('Search in book')
  })

  it('navigates chapters and emits expand toggle from TOC rows', async () => {
    const wrapper = mountSidebar({
      chapters: [
        {
          label: 'Chapter 1',
          href: 'ch1.xhtml#start',
          subitems: [{ label: 'Section 1.1', href: 'ch1.xhtml#sec-1' }],
        },
      ],
      activeHref: 'ch1.xhtml#start',
    })

    const chapterButton = wrapper.findAll('button').find((btn) => btn.text().includes('Chapter 1'))
    await chapterButton?.trigger('click')

    expect(wrapper.emitted('navigateChapter')?.[0]).toEqual(['ch1.xhtml#start'])

    const chevronToggle = wrapper.find('li span.shrink-0')
    await chevronToggle.trigger('click')

    expect(wrapper.emitted('toggleExpand')?.[0]).toEqual(['ch1.xhtml#start'])
  })

  it('scrolls the active TOC chapter into view when the active href changes', async () => {
    const wrapper = mountSidebar({
      chapters: Array.from({ length: 20 }, (_, index) => ({
        label: `Chapter ${index + 1}`,
        href: `ch${index + 1}.xhtml#start`,
      })),
      activeHref: 'ch1.xhtml#start',
    })

    await flushScrollWatcher()
    scrollIntoView.mockClear()

    await wrapper.setProps({ activeHref: 'ch18.xhtml#start' })
    await flushScrollWatcher()

    expect(wrapper.find('[data-reader-active-row="chapter"]').text()).toContain('Chapter 18')
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center', inline: 'nearest' })
  })

  it('marks only the active subitem and navigates with its fragment intact', async () => {
    const wrapper = mountSidebar({
      chapters: [
        {
          label: 'Chapter',
          href: 'ch.xhtml',
          subitems: [
            { label: 'One', href: 'ch.xhtml#one' },
            { label: 'Two', href: 'ch.xhtml#two' },
          ],
        },
      ],
      expandedHrefs: new Set(['ch.xhtml']),
      activeHref: 'ch.xhtml#two',
    })
    expect(wrapper.findAll('[data-reader-active-row="chapter"]')).toHaveLength(1)
    expect(wrapper.get('[data-reader-active-row="chapter"]').text()).toBe('Two')
    const button = wrapper.findAll('button').find((item) => item.text() === 'One')!
    await button.trigger('click')
    expect(wrapper.emitted('navigateChapter')?.[0]).toEqual(['ch.xhtml#one'])
  })

  it('shows pin state and emits togglePinned from the sidebar header', async () => {
    const wrapper = mountSidebar()

    await wrapper.get('button[aria-label="Pin sidebar"]').trigger('click')

    expect(wrapper.emitted('togglePinned')).toHaveLength(1)

    await wrapper.setProps({ pinned: true })

    const pinButton = wrapper.get('button[aria-label="Unpin sidebar"]')
    expect(pinButton.attributes('aria-pressed')).toBe('true')

    await pinButton.trigger('click')
    expect(wrapper.emitted('togglePinned')).toHaveLength(2)
  })

  it('only closes from the backdrop while unpinned in overlay layout', async () => {
    const wrapper = mountSidebar({ layout: 'overlay' })

    await wrapper.find('[data-reader-sidebar-backdrop]').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)

    await wrapper.setProps({ pinned: true })
    expect(wrapper.find('[data-reader-sidebar-backdrop]').exists()).toBe(false)

    await wrapper.get('button[aria-label="Close sidebar"]').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(2)
  })

  it('has no backdrop in dock layout so the docked panel never covers the page', () => {
    const wrapper = mountSidebar({ layout: 'dock' })

    expect(wrapper.find('[data-reader-sidebar-backdrop]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="epub-sidebar-panel"]').classes()).not.toContain('shadow-2xl')
  })

  it('navigates and deletes bookmark/annotation entries from sidebar tabs', async () => {
    const wrapper = mountSidebar({
      currentCfi: 'epubcfi(/6/7)',
      bookmarks: [
        {
          id: 1,
          bookId: 1,
          cfi: 'epubcfi(/6/2)',
          title: 'Mark',
          createdAt: '2026-02-14T12:00:00.000Z',
        },
        {
          id: 2,
          bookId: 1,
          cfi: 'epubcfi(/6/8)',
          title: 'Later mark',
          createdAt: '2026-02-15T12:00:00.000Z',
        },
      ],
      annotations: [
        {
          id: 9,
          bookId: 1,
          cfi: 'epubcfi(/6/8)',
          jumpFileId: 101,
          pageno: null,
          text: 'Highlight text',
          color: '#FACC15',
          style: 'highlight',
          note: 'note',
          chapterTitle: 'Intro',
          origin: 'web',
          positionStatus: 'exact',
          chapterIndex: null,
          highlightedAt: '2026-02-14T12:00:00.000Z',
          createdAt: '2026-02-14T12:00:00.000Z',
        },
        {
          id: 10,
          bookId: 1,
          cfi: 'epubcfi(/6/12)',
          jumpFileId: 101,
          pageno: null,
          text: 'Second highlight',
          color: '#38BDF8',
          style: 'underline',
          note: null,
          chapterTitle: null,
          origin: 'web',
          positionStatus: 'exact',
          chapterIndex: null,
          highlightedAt: '2026-02-15T12:00:00.000Z',
          createdAt: '2026-02-15T12:00:00.000Z',
        },
      ],
      locationMetaByCfi: {
        'epubcfi(/6/2)': { chapterTitle: 'Chapter 1', percentage: 12 },
        'epubcfi(/6/8)': { chapterTitle: 'Chapter 3', percentage: 45 },
        'epubcfi(/6/12)': { chapterTitle: 'Chapter 5', percentage: 74 },
      },
    })

    await openTab(wrapper, 'Bookmarks')

    expect(wrapper.text()).toContain('Chapter 1 - 12%')
    const bookmarkNav = wrapper.findAll('li button').find((btn) => btn.text().includes('Mark'))
    await bookmarkNav?.trigger('click')
    expect(wrapper.emitted('navigateBookmark')?.[0]).toEqual(['epubcfi(/6/2)'])
    const activeBookmarkRow = wrapper.findAll('li').find((li) => li.text().includes('Later mark'))
    expect(activeBookmarkRow?.classes()).toContain('bg-primary/10')

    const bookmarkDelete = wrapper.findAll('li button').find((btn) => btn.classes().includes('hover:text-destructive'))
    await bookmarkDelete?.trigger('click')
    expect(wrapper.emitted('deleteBookmark')?.[0]).toEqual([1])

    await openTab(wrapper, 'Highlights')

    expect(wrapper.text()).toContain('Chapter 3 - 45%')
    const highlightNav = wrapper.findAll('li button').find((btn) => btn.text().includes('Highlight text'))
    await highlightNav?.trigger('click')
    expect(wrapper.emitted('navigateAnnotation')?.[0]).toEqual(['epubcfi(/6/8)'])

    const highlightDelete = wrapper.findAll('li button').find((btn) => btn.classes().includes('hover:text-destructive'))
    await highlightDelete?.trigger('click')
    expect(wrapper.emitted('deleteAnnotation')?.[0]).toEqual([9])
  })

  it('applies highlight search, filters, and sorting controls', async () => {
    const wrapper = mountSidebar({
      annotations: [
        {
          id: 11,
          bookId: 1,
          cfi: 'epubcfi(/6/4)',
          jumpFileId: 101,
          pageno: null,
          text: 'Alpha quote',
          color: '#FACC15',
          style: 'highlight',
          note: null,
          chapterTitle: null,
          origin: 'web',
          positionStatus: 'exact',
          chapterIndex: null,
          highlightedAt: '2026-02-13T12:00:00.000Z',
          createdAt: '2026-02-13T12:00:00.000Z',
        },
        {
          id: 12,
          bookId: 1,
          cfi: 'epubcfi(/6/10)',
          jumpFileId: 101,
          pageno: null,
          text: 'Beta insight',
          color: '#38BDF8',
          style: 'underline',
          note: 'note here',
          chapterTitle: 'Chapter Ten',
          origin: 'web',
          positionStatus: 'exact',
          chapterIndex: null,
          highlightedAt: '2026-02-16T12:00:00.000Z',
          createdAt: '2026-02-16T12:00:00.000Z',
        },
      ],
      locationMetaByCfi: {
        'epubcfi(/6/4)': { chapterTitle: 'Chapter 2', percentage: 20 },
        'epubcfi(/6/10)': { chapterTitle: 'Chapter 10', percentage: 67 },
      },
    })

    await openTab(wrapper, 'Highlights')

    const searchInput = wrapper.find('input[placeholder="Search highlights..."]')
    await searchInput.setValue('beta')
    expect(wrapper.text()).toContain('Beta insight')
    expect(wrapper.text()).not.toContain('Alpha quote')

    const selects = wrapper.findAll('select')
    await selects[1]?.setValue('#38BDF8')
    expect(wrapper.text()).toContain('Beta insight')

    const notesOnlyCheckbox = wrapper.find('input[type="checkbox"]')
    await notesOnlyCheckbox.setValue(true)
    expect(wrapper.text()).toContain('Beta insight')

    await selects[0]?.setValue('oldest')
    const visibleRows = wrapper.findAll('li')
    expect(visibleRows[0]?.text()).toContain('Beta insight')
  })

  it('does not navigate chapters when navigation is locked', async () => {
    const wrapper = mountSidebar({
      chapters: [
        {
          label: 'Chapter 1',
          href: 'ch1.xhtml#start',
          subitems: [],
        },
      ],
      navigationLocked: true,
    })

    const chapterButton = wrapper.findAll('button').find((btn) => btn.text().includes('Chapter 1'))
    await chapterButton?.trigger('click')

    expect(chapterButton?.attributes('disabled')).toBeDefined()
    expect(wrapper.emitted('navigateChapter')).toBeUndefined()
  })

  it('filters bookmarks, sorts by date, and skips bookmark navigation when CFI is missing', async () => {
    const wrapper = mountSidebar({
      bookmarks: [
        {
          id: 21,
          bookId: 1,
          cfi: 'epubcfi(/6/2)',
          title: 'First mark',
          createdAt: '2026-02-13T12:00:00.000Z',
        },
        {
          id: 22,
          bookId: 1,
          cfi: null as unknown as string,
          title: 'Missing cfi',
          createdAt: '2026-02-18T12:00:00.000Z',
        },
      ],
    })

    await openTab(wrapper, 'Bookmarks')

    expect(wrapper.text()).toContain('Location unavailable')

    const searchInput = wrapper.find('input[placeholder="Search bookmarks..."]')
    await searchInput.setValue('missing')
    expect(wrapper.text()).toContain('Missing cfi')
    expect(wrapper.text()).not.toContain('First mark')

    const sortSelect = wrapper.find('select')
    await sortSelect.setValue('newest')
    const firstBookmarkRow = wrapper.findAll('li')[0]
    expect(firstBookmarkRow?.text()).toContain('Missing cfi')

    const missingCfiButton = wrapper.findAll('li button').find((btn) => btn.text().includes('Missing cfi'))
    await missingCfiButton?.trigger('click')
    expect(wrapper.emitted('navigateBookmark')).toBeUndefined()
  })

  it('shows custom color metadata and empty-state when highlight filters remove all results', async () => {
    const wrapper = mountSidebar({
      annotations: [
        {
          id: 31,
          bookId: 1,
          cfi: 'epubcfi(/6/8)',
          jumpFileId: 101,
          pageno: null,
          text: 'Custom color text',
          color: '#abc123',
          style: 'highlight',
          note: null,
          chapterTitle: null,
          origin: 'web',
          positionStatus: 'exact',
          chapterIndex: null,
          highlightedAt: '2026-02-11T12:00:00.000Z',
          createdAt: '2026-02-11T12:00:00.000Z',
        },
      ],
    })

    await openTab(wrapper, 'Highlights')
    expect(wrapper.text()).toContain('Custom (#ABC123)')

    const colorSelect = wrapper.findAll('select')[1]
    await colorSelect?.setValue('#FACC15')
    expect(wrapper.text()).toContain('No highlights match your filters')
  })

  it('renders the search pane inside the sidebar and forwards search and navigate events', async () => {
    vi.useFakeTimers()
    const wrapper = mountSidebar({
      activeTab: 'search',
      searchResults: [
        {
          cfi: 'epubcfi(/6/4)',
          sectionTitle: 'Chapter 1',
          excerpt: { pre: 'A ', match: 'dragon', post: ' appears' },
        },
      ],
    })

    await wrapper.get('input[type="search"]').setValue('dragon')
    vi.advanceTimersByTime(700)
    expect(wrapper.emitted('search')?.[0]).toEqual(['dragon'])

    await wrapper.get('[data-testid="epub-search-result"]').trigger('click')
    expect(wrapper.emitted('navigateSearch')?.[0]).toEqual(['epubcfi(/6/4)'])

    vi.useRealTimers()
  })

  it('swaps the rail and panel for a bottom sheet on the phone layout', () => {
    const wrapper = mountSidebar({ layout: 'sheet', open: true })

    expect(wrapper.find('[aria-orientation="vertical"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="epub-sidebar-panel"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="bottom-sheet"]').exists()).toBe(true)
  })
})
