import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import EntityIndexView from '../EntityIndexView.vue'
import type { EntityIndexItem } from '../EntityIndexView.vue'

function mountView(items: EntityIndexItem[]) {
  return mount(EntityIndexView, {
    props: {
      title: 'Libraries',
      titleIcon: 'BookCopy',
      items,
      routeName: 'library',
      fallbackIcon: 'BookCopy',
      searchPlaceholder: 'Filter libraries...',
      emptyTitle: 'No libraries yet',
      emptyHint: 'Create a library to start adding books.',
    },
    global: {
      stubs: {
        RouterLink: { name: 'RouterLink', props: ['to'], template: '<a><slot /></a>' },
        Popover: { name: 'Popover', template: '<div><slot /></div>' },
        PopoverTrigger: { name: 'PopoverTrigger', template: '<button type="button"><slot /></button>' },
        PopoverContent: { name: 'PopoverContent', template: '<div><slot /></div>' },
      },
    },
  })
}

function makeItem(overrides: Partial<EntityIndexItem>): EntityIndexItem {
  return { id: 1, displayOrder: 0, name: 'Library', icon: null, ...overrides }
}

describe('EntityIndexView', () => {
  describe('counts', () => {
    it('describes a book library by its book count', () => {
      const wrapper = mountView([makeItem({ type: 'books', bookCount: 7 })])

      expect(wrapper.text()).toContain('Books: 7')
    })

    it('describes a podcast library by its show count, which is not a book count', () => {
      const wrapper = mountView([makeItem({ type: 'podcasts', bookCount: 0, podcastCount: 2 })])

      expect(wrapper.text()).toContain('Shows: 2')
      expect(wrapper.text()).not.toContain('Books: 0')
    })

    it('omits the count line for an entity that carries no count', () => {
      const wrapper = mountView([makeItem({ name: 'Scope' })])

      expect(wrapper.text()).not.toContain('Books:')
      expect(wrapper.text()).not.toContain('Shows:')
    })

    it('sorts podcast libraries against book libraries by their own counts', async () => {
      const wrapper = mountView([
        makeItem({ id: 1, displayOrder: 0, name: 'Novels', type: 'books', bookCount: 1 }),
        makeItem({ id: 2, displayOrder: 1, name: 'Podcasts', type: 'podcasts', bookCount: 0, podcastCount: 5 }),
      ])

      const sortByCount = wrapper.findAll('button').find((button) => button.text() === 'Book count')
      if (!sortByCount) throw new Error('Expected a book count sort option')
      await sortByCount.trigger('click')

      expect(wrapper.findAll('a').map((link) => link.text())).toEqual(['NovelsBooks: 1', 'PodcastsShows: 5'])
    })
  })

  describe('item menu affordance', () => {
    function mountEditable(items: EntityIndexItem[]) {
      return mount(EntityIndexView, {
        props: {
          title: 'Libraries',
          titleIcon: 'BookCopy',
          items,
          routeName: 'library',
          fallbackIcon: 'BookCopy',
          searchPlaceholder: 'Filter libraries...',
          emptyTitle: 'No libraries yet',
          emptyHint: 'Create a library to start adding books.',
          itemEditable: (item: EntityIndexItem) => item.accessLevel === 'owner',
        },
        global: {
          stubs: {
            RouterLink: { name: 'RouterLink', props: ['to'], template: '<a><slot /></a>' },
            Popover: { name: 'Popover', template: '<div><slot /></div>' },
            PopoverTrigger: { name: 'PopoverTrigger', template: '<button type="button"><slot /></button>' },
            PopoverContent: { name: 'PopoverContent', template: '<div><slot /></div>' },
          },
        },
      })
    }

    it('shows the menu button only on editable items', () => {
      const wrapper = mountEditable([
        makeItem({ id: 1, displayOrder: 0, name: 'Mine', accessLevel: 'owner' }),
        makeItem({ id: 2, displayOrder: 1, name: 'Shared', accessLevel: 'viewer' }),
      ])

      expect(wrapper.findAll('[data-testid="entity-index-item-menu"]')).toHaveLength(1)
    })

    it('emits item-contextmenu with the item and the click coordinates', async () => {
      const wrapper = mountEditable([makeItem({ id: 1, displayOrder: 0, name: 'Mine', accessLevel: 'owner' })])

      await wrapper.get('[data-testid="entity-index-item-menu"]').trigger('click', { clientX: 30, clientY: 40 })

      const emitted = wrapper.emitted('item-contextmenu')
      expect(emitted).toHaveLength(1)
      expect((emitted?.[0]?.[0] as EntityIndexItem).id).toBe(1)
      expect((emitted?.[0]?.[1] as MouseEvent).clientX).toBe(30)
    })

    it('renders no menu buttons when the gate prop is absent', () => {
      const wrapper = mountView([makeItem({ id: 1, displayOrder: 0, name: 'Mine', accessLevel: 'owner' })])

      expect(wrapper.find('[data-testid="entity-index-item-menu"]').exists()).toBe(false)
    })
  })
})
