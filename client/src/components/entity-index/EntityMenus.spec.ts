import { mount, enableAutoUnmount } from '@vue/test-utils'
import { ref, nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AppSidebar from '@/components/AppSidebar.vue'
import LibrariesView from '@/features/library/views/LibrariesView.vue'
import SmartScopesView from '@/features/smart-scope/views/SmartScopesView.vue'
import CollectionsView from '@/features/collection/views/CollectionsView.vue'

enableAutoUnmount(afterEach)
let rail = false
let podcastMode = false
function rows(name: string) {
  return ref(
    [1, 2, 3].map((id) => ({
      id: name === 'Playlist' ? id + 10 : id,
      mediaType: name === 'Playlist' ? 'podcasts' : 'books',
      libraryId: 9,
      name: name + id,
      displayOrder: id,
      icon: null,
      type: 'books',
      ...(name === 'Library' ? { accessLevel: id === 3 ? 'viewer' : 'owner' } : { isOwner: id !== 3 }),
    })),
  )
}
vi.mock('@/features/library/composables/useLibraries', () => ({
  useLibraries: () => ({
    libraries: rows('Library'),
    loading: ref(false),
    fetchLibraries: vi.fn<() => void>(),
    reorderLibraries: vi.fn<() => void>(),
  }),
}))
vi.mock('@/features/smart-scope/composables/useSmartScopes', () => ({
  useSmartScopes: () => ({ bookScopes: rows('Scope'), podcastScopes: rows('Playlist'), loading: ref(false), fetchSmartScopes: vi.fn<() => void>() }),
}))
vi.mock('@/features/collection/composables/useCollections', () => ({
  useCollections: () => ({
    bookCollections: rows('Collection'),
    podcastCollections: ref([]),
    loading: ref(false),
    fetchCollections: vi.fn<() => void>(),
  }),
}))
vi.mock('@/features/library/composables/useLibraryCreationRedirect', () => ({ useLibraryCreationRedirect: () => ({}) }))
vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: (key: string) => key === 'manage_libraries' }),
}))
vi.mock('@/features/scanner/composables/useScanProgress', () => ({
  getSocket: vi.fn<() => void>(),
  useScanProgress: () => ({ subscribeLibrary: vi.fn<() => void>(), getProgress: vi.fn<() => void>() }),
}))
vi.mock('@/features/library/composables/useLibraryScanRefresh', () => ({ useLibraryScanRefresh: vi.fn<() => void>() }))
vi.mock('@/features/library/composables/useLibraryUploadEvents', () => ({
  useLibraryUploadEvents: () => ({ onLibraryUploadCompleted: () => vi.fn<() => void>() }),
}))
vi.mock('@/features/book-dock/composables/useBookDockSummary', () => ({ useBookDockSummary: () => ({}) }))
vi.mock('@/features/book-requests/composables/useBookRequestSummary', () => ({ useBookRequestSummary: () => ({}) }))
vi.mock('@/composables/useBrowseCounts', () => ({ useBrowseCounts: () => ({ fetchCounts: vi.fn<() => void>() }) }))
vi.mock('@/composables/useSidebarNav', () => ({ useSidebarNav: () => ({ zones: [] }) }))
vi.mock('@/composables/useMediaMode', () => ({
  useMediaMode: () => ({ mode: ref(podcastMode ? 'podcasts' : 'books'), syncModeFromRoute: vi.fn<() => void>() }),
}))
vi.mock('@/composables/useSidebarPrefs', () => ({
  useSidebarPrefs: () => ({
    sections: Object.fromEntries(
      ['collections', 'libraries', 'smartScopes', 'podcastScopes', 'podcasts', 'podcastCollections'].map((key) => [key, { open: true, cap: 8 }]),
    ),
  }),
}))
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRoute: () => ({ params: {} }),
  useRouter: () => ({}),
}))
vi.mock('@/components/ui/sidebar', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/ui/sidebar')>()),
  useSidebar: () => ({ state: ref(rail ? 'collapsed' : 'expanded'), isMobile: ref(false) }),
}))
vi.mock('@/stores/theme', () => ({ useThemeStore: () => ({ radius: 'default' }) }))

const slot = { template: '<div><slot /></div>' }
const editor = (prop: string) => ({ props: [prop], template: '<output>{{ ' + prop + '?.name }}</output>' })
const cases = [
  ['Playlist', AppSidebar],
  ['Library', LibrariesView],
  ['Collection', CollectionsView],
  ['Scope', SmartScopesView],
] as const

describe.each(cases)('%s menu', (name, view) => {
  it.each(name === 'Playlist' ? ['sidebar', 'rail'] : ['sidebar', 'index'])(
    'opens only owned rows and reopens on the right editor in %s',
    async (surface) => {
      podcastMode = name === 'Playlist'
      rail = surface === 'rail'
      const navigate = vi.fn<() => void>()
      const wrapper = mount(surface === 'sidebar' ? AppSidebar : view, {
        attachTo: document.body,
        global: {
          stubs: {
            RouterLink: { template: '<a @click="navigate"><slot /></a>', methods: { navigate } },
            SidebarSectionPopover: slot,
            PodcastPlaylistEditor: editor('playlist'),
            Sidebar: slot,
            SidebarContent: slot,
            SidebarHeader: true,
            SidebarRail: true,
            SidebarSeparator: true,
            SidebarMenuButton: slot,
            SidebarSectionHeader: true,
            AppLogo: true,
            VueDraggable: slot,
            CreateCollectionDialog: true,
            CreateSmartScopeDialog: true,
            EditCollectionDialog: editor('collection'),
            LibraryCreatorModal: editor('library'),
            SmartScopeEditorPanel: editor('smartScope'),
          },
        },
      })
      const link = (id: number) => {
        const target = wrapper.findAll('a').find((a) => a.text().includes(name + id))
        if (!target) throw new Error('Missing link ' + name + id)
        return target
      }
      const button = (id: number) => wrapper.find('button[data-testid$="item-menu"][aria-label*="' + name + id + '"]')
      const menu = () => document.querySelector<HTMLElement>('[role="menuitem"]')
      expect(button(3).exists()).toBe(false)
      await link(3).trigger('contextmenu')
      expect(menu()).toBeNull()
      await link(1).trigger('contextmenu', { button: 2, clientX: 120, clientY: 90 })
      expect(menu()?.parentElement?.style.left).toBe('120px')
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      await nextTick()
      expect(menu()).toBeNull()
      await button(1).trigger('click', { clientX: 75, clientY: 80 })
      expect(menu()?.parentElement?.style.left).toBe('75px')
      document.body.click()
      await nextTick()
      expect(menu()).toBeNull()
      const trigger = button(2).element as HTMLButtonElement
      trigger.focus()
      expect(document.activeElement).toBe(trigger)
      trigger.getBoundingClientRect = () => new DOMRect(160, 80, 28, 28)
      // Native keyboard activation emits a click with zero detail and coordinates.
      trigger.click()
      await nextTick()
      expect(menu()?.parentElement?.style.left).toBe('160px')
      expect(menu()?.parentElement?.style.top).toBe('108px')
      menu()?.click()
      await nextTick()
      expect(menu()).toBeNull()
      expect(wrapper.findAll('output').map((output) => output.text())).toContain(name + '2')
      expect(navigate).not.toHaveBeenCalled()
    },
  )
})
