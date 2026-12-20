import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import EntityContextMenu from '../EntityContextMenu.vue'

function mountMenu(position: { x: number; y: number } | null = { x: 100, y: 100 }) {
  return mount(EntityContextMenu, {
    props: { position, label: 'Edit library' },
    global: { stubs: { Teleport: true } },
  })
}

describe('EntityContextMenu', () => {
  it('renders the edit item at the given position and emits edit then close', async () => {
    const wrapper = mountMenu()
    const menu = wrapper.get('[role="menu"]')
    const edit = wrapper.get('[role="menuitem"]')

    expect(edit.text()).toContain('Edit library')
    expect(menu.attributes('style')).toContain('top: 100px')
    expect(menu.attributes('style')).toContain('left: 100px')

    await edit.trigger('click')

    expect(wrapper.emitted('edit')).toHaveLength(1)
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('renders nothing without a position', () => {
    const wrapper = mountMenu(null)

    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(wrapper.find('[role="menuitem"]').exists()).toBe(false)
  })

  it('closes on Escape', async () => {
    const wrapper = mountMenu()

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('closes when clicking outside the menu', async () => {
    const wrapper = mountMenu()

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})
