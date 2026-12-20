import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SmartScope } from '@bookorbit/types'
import SmartScopesView from './SmartScopesView.vue'

const state = vi.hoisted(() => ({
  bookScopes: { value: [] as SmartScope[] },
  fetchSmartScopes: vi.fn<() => Promise<void>>(),
}))

vi.mock('@/features/smart-scope/composables/useSmartScopes', () => ({
  useSmartScopes: () => ({
    bookScopes: computed(() => state.bookScopes.value),
    loading: ref(false),
    fetchSmartScopes: state.fetchSmartScopes,
    updateSmartScope: vi.fn(),
  }),
}))

function scope(overrides: Partial<SmartScope> = {}): SmartScope {
  return {
    id: 9,
    userId: 1,
    mediaType: 'books',
    libraryId: null,
    name: 'Unread epubs',
    icon: null,
    filter: null,
    defaultSort: [],
    isPublic: false,
    syncToKobo: false,
    koboSyncEnabled: false,
    isOwner: true,
    displayOrder: 1,
    bookCount: 4,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as SmartScope
}

function mountView() {
  return mount(SmartScopesView, {
    global: {
      stubs: {
        Teleport: true,
        RouterLink: RouterLinkStub,
        CreateSmartScopeDialog: true,
        SmartScopeEditorPanel: { template: '<div data-testid="smart-scope-editor" />' },
      },
    },
  })
}

beforeEach(() => {
  state.bookScopes.value = [scope()]
  state.fetchSmartScopes.mockReset().mockResolvedValue(undefined)
})

describe('SmartScopesView smart scope context menu', () => {
  it('opens the editor panel from the owner context menu', async () => {
    const wrapper = mountView()
    await flushPromises()

    await wrapper.get('a').trigger('contextmenu', { clientX: 40, clientY: 50 })
    const edit = wrapper.get('[role="menuitem"]')
    expect(edit.text()).toContain('Edit Smart Scope')

    await edit.trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="smart-scope-editor"]').exists()).toBe(true)
    expect(wrapper.find('[role="menuitem"]').exists()).toBe(false)
  })

  it('does not show the menu for a shared scope the user does not own', async () => {
    state.bookScopes.value = [scope({ isOwner: false, userId: 42 })]
    const wrapper = mountView()
    await flushPromises()

    await wrapper.get('a').trigger('contextmenu', { clientX: 40, clientY: 50 })

    expect(wrapper.find('[role="menuitem"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="entity-index-item-menu"]').exists()).toBe(false)
  })

  it('opens the same menu from the item button, which only owners see', async () => {
    const wrapper = mountView()
    await flushPromises()

    const trigger = wrapper.get('[data-testid="entity-index-item-menu"]')
    expect(trigger.attributes('aria-label')).toContain('Unread epubs')

    await trigger.trigger('click', { clientX: 30, clientY: 40 })

    expect(wrapper.get('[role="menuitem"]').text()).toContain('Edit Smart Scope')
  })
})
