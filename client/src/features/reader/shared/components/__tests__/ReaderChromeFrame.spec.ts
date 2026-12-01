import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ReaderChromeFrame from '../ReaderChromeFrame.vue'

function mountFrame(props: Record<string, unknown> = {}) {
  return mount(ReaderChromeFrame, {
    props,
    slots: {
      header: '<header data-testid="header">H</header>',
      sidebar: '<aside data-testid="sidebar">S</aside>',
      default: '<div data-testid="content">C</div>',
      footer: '<footer data-testid="footer">F</footer>',
      overlay: '<div data-testid="overlay">O</div>',
    },
  })
}

describe('ReaderChromeFrame', () => {
  it('places every slot and keeps pinned chrome in the flow so it never covers the page', () => {
    const wrapper = mountFrame({ pinned: true })

    for (const id of ['header', 'sidebar', 'content', 'footer', 'overlay']) expect(wrapper.find(`[data-testid="${id}"]`).exists()).toBe(true)
    const header = wrapper.get('[data-chrome-header]')
    const footer = wrapper.get('[data-chrome-footer]')
    expect(header.classes()).toContain('relative')
    expect(footer.classes()).toContain('relative')
    expect(header.classes()).not.toContain('absolute')
    // Content sits between header and footer in a flex column, so its box ends above the footer.
    const children = wrapper.get('.reader-chrome-frame').element.children
    expect(children[0]).toBe(header.element)
    expect(children[1]).toBe(wrapper.get('[data-chrome-body]').element)
    expect(children[2]).toBe(footer.element)
  })

  it('keeps pinned chrome visible even if the visibility flags say otherwise', () => {
    const wrapper = mountFrame({ pinned: true, headerVisible: false, footerVisible: false })

    expect(wrapper.get('[data-chrome-header]').isVisible()).toBe(true)
    expect(wrapper.get('[data-chrome-footer]').isVisible()).toBe(true)
  })

  it('floats unpinned chrome over the content and hides it without unmounting', async () => {
    const wrapper = mountFrame({ pinned: false, headerVisible: true, footerVisible: true })
    const contentBefore = wrapper.get('[data-testid="content"]').element

    expect(wrapper.get('[data-chrome-header]').classes()).toEqual(expect.arrayContaining(['absolute', 'top-0']))
    expect(wrapper.get('[data-chrome-footer]').classes()).toEqual(expect.arrayContaining(['absolute', 'bottom-0']))

    await wrapper.setProps({ headerVisible: false, footerVisible: false })

    expect(wrapper.get('[data-chrome-header]').isVisible()).toBe(false)
    expect(wrapper.get('[data-chrome-footer]').isVisible()).toBe(false)
    // Same element: hiding chrome never remounts the content (the PDF engine lives there).
    expect(wrapper.get('[data-testid="content"]').element).toBe(contentBefore)
  })

  it('does not change the content layout when only visibility toggles', async () => {
    const wrapper = mountFrame({ pinned: false })
    const bodyClasses = wrapper.get('[data-chrome-body]').classes().join(' ')

    await wrapper.setProps({ headerVisible: false })
    await wrapper.setProps({ headerVisible: true, footerVisible: false })

    expect(wrapper.get('[data-chrome-body]').classes().join(' ')).toBe(bodyClasses)
  })
})
