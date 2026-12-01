import { defineComponent, h, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

const compact = ref(false)

vi.mock('@vueuse/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vueuse/core')>()),
  useMediaQuery: () => compact,
}))

import PdfReaderHeader from '../components/PdfReaderHeader.vue'

const passthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h('div', slots.default?.()),
})

const sheetStub = defineComponent({
  name: 'ReaderSettingsSheet',
  props: { open: Boolean },
  setup:
    (props, { slots }) =>
    () =>
      h('div', { 'data-testid': 'settings-sheet', 'data-open': String(props.open) }, slots.default?.()),
})

function mountHeader(overrides: Record<string, unknown> = {}) {
  return mount(PdfReaderHeader, {
    props: {
      title: 'Chapter 3',
      sidebarOpen: false,
      settingsOpen: false,
      bookmarkAvailable: true,
      bookmarked: false,
      fullscreen: false,
      fullscreenSupported: true,
      pinned: true,
      ...overrides,
    },
    slots: { settingsPanel: '<div data-testid="settings-panel">panel</div>' },
    global: {
      stubs: {
        Tooltip: passthrough,
        TooltipTrigger: passthrough,
        TooltipContent: passthrough,
        Popover: passthrough,
        PopoverTrigger: passthrough,
        PopoverContent: passthrough,
        DropdownMenu: passthrough,
        DropdownMenuTrigger: passthrough,
        DropdownMenuContent: passthrough,
        ReaderSettingsSheet: sheetStub,
      },
    },
  })
}

function buttonLabels(wrapper: ReturnType<typeof mountHeader>) {
  return wrapper.findAll('button').map((button) => button.attributes('aria-label'))
}

describe('PdfReaderHeader', () => {
  beforeEach(() => {
    compact.value = false
  })

  it('orders the buttons like the EPUB header', () => {
    const wrapper = mountHeader()

    expect(buttonLabels(wrapper)).toEqual([
      'Go back',
      'Navigation and contents',
      'Search',
      'Bookmark this page',
      'Enter fullscreen',
      'Unpin reader controls',
      'PDF settings',
    ])
    expect(wrapper.get('[data-pdf-reader-title]').text()).toBe('Chapter 3')
    expect(wrapper.get('header').classes()).toEqual(expect.arrayContaining(['h-10', 'sm:h-11']))
  })

  it('hides the bookmark toggle until bookmarks have loaded', () => {
    const wrapper = mountHeader({ bookmarkAvailable: false })

    expect(wrapper.find('[data-pdf-bookmark-toggle]').exists()).toBe(false)
  })

  it('shows the bookmarked state and emits a toggle', async () => {
    const wrapper = mountHeader({ bookmarked: true })
    const toggle = wrapper.get('[data-pdf-bookmark-toggle]')

    expect(toggle.attributes('aria-label')).toBe('Remove bookmark from this page')
    expect(toggle.attributes('aria-pressed')).toBe('true')
    expect(toggle.classes()).toContain('!text-primary')
    await toggle.trigger('click')

    expect(wrapper.emitted('toggleBookmark')).toHaveLength(1)
  })

  it('emits navigation, search, fullscreen and pin actions', async () => {
    const wrapper = mountHeader({ pinned: false })

    await wrapper.get('button[aria-label="Go back"]').trigger('click')
    await wrapper.get('button[aria-label="Navigation and contents"]').trigger('click')
    await wrapper.get('button[aria-label="Search"]').trigger('click')
    await wrapper.get('button[aria-label="Enter fullscreen"]').trigger('click')
    await wrapper.get('button[aria-label="Pin reader controls"]').trigger('click')

    expect(wrapper.emitted('back')).toHaveLength(1)
    expect(wrapper.emitted('toggleSidebar')).toHaveLength(1)
    expect(wrapper.emitted('toggleSearch')).toHaveLength(1)
    expect(wrapper.emitted('toggleFullscreen')).toHaveLength(1)
    expect(wrapper.emitted('togglePin')).toHaveLength(1)
  })

  it('drops the fullscreen button where fullscreen is unsupported', () => {
    const wrapper = mountHeader({ fullscreenSupported: false })

    expect(wrapper.find('button[aria-label="Enter fullscreen"]').exists()).toBe(false)
  })

  it('renders settings in a popover on wide screens', () => {
    const wrapper = mountHeader()

    expect(wrapper.find('[data-testid="settings-sheet"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="settings-panel"]').exists()).toBe(true)
  })

  it('moves secondary actions into a menu and settings into a bottom sheet on phones', async () => {
    compact.value = true
    const wrapper = mountHeader({ settingsOpen: false })

    expect(wrapper.find('button[aria-label="More PDF tools"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="settings-sheet"]').attributes('data-open')).toBe('false')
    await wrapper.get('button[aria-label="PDF settings"]').trigger('click')

    expect(wrapper.emitted('update:settingsOpen')).toEqual([[true]])
  })

  it('keeps the peek badge and its start-reading action', async () => {
    const wrapper = mountHeader({ peekMode: true })

    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Start reading')!
      .trigger('click')

    expect(wrapper.emitted('startReading')).toHaveLength(1)
  })
})
