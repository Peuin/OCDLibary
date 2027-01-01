import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Library } from '@bookorbit/types'
import PodcastLibrariesView from './PodcastLibrariesView.vue'

const state = vi.hoisted(() => ({
  libraries: { value: [] as Library[] },
  fetchLibraries: vi.fn<() => Promise<void>>(),
}))

vi.mock('@/features/library/composables/useLibraries', () => ({
  useLibraries: () => ({
    libraries: computed(() => state.libraries.value),
    loading: ref(false),
    fetchLibraries: state.fetchLibraries,
  }),
}))

let canManage = true
vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => canManage }),
}))

vi.mock('@/features/library/composables/useLibraryCreationRedirect', () => ({
  useLibraryCreationRedirect: () => ({ handleLibraryCreated: vi.fn() }),
}))

function library(overrides: Partial<Library> = {}): Library {
  return {
    id: 5,
    type: 'podcasts',
    accessLevel: 'owner',
    name: 'Podcasts',
    displayOrder: 1,
    podcastCount: 3,
    ...overrides,
  } as Library
}

function mountView() {
  return mount(PodcastLibrariesView, {
    global: {
      stubs: {
        Teleport: true,
        RouterLink: RouterLinkStub,
        LibraryCreatorModal: { template: '<div data-testid="library-creator-modal" />' },
      },
    },
  })
}

beforeEach(() => {
  canManage = true
  state.libraries.value = [library()]
  state.fetchLibraries.mockReset().mockResolvedValue(undefined)
})

describe('PodcastLibrariesView library context menu', () => {
  it('opens the editor from the owner context menu', async () => {
    const wrapper = mountView()
    await flushPromises()

    await wrapper.get('a').trigger('contextmenu', { clientX: 40, clientY: 50 })
    const edit = wrapper.get('[role="menuitem"]')
    expect(edit.text()).toContain('Edit library')

    await edit.trigger('click')
    await flushPromises()

    expect(wrapper.findAll('[data-testid="library-creator-modal"]')).toHaveLength(1)
    expect(wrapper.find('[role="menuitem"]').exists()).toBe(false)
  })

  it.each([true, false])('requires ownership and management permission (manage=%s)', async (manage) => {
    canManage = manage
    if (manage) state.libraries.value = [library({ accessLevel: 'viewer' })]
    const wrapper = mountView()
    await flushPromises()

    await wrapper.get('a').trigger('contextmenu', { clientX: 40, clientY: 50 })

    expect(wrapper.find('[role="menuitem"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="entity-index-item-menu"]').exists()).toBe(false)
  })
})
