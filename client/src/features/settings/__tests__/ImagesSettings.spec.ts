import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { routes } from '@/router'
import ImagesSettings from '../ImagesSettings.vue'
import { findSettingsNavItem } from '../lib/settings-nav'

async function openImages(path: string) {
  const settings = routes.flatMap((route) => route.children ?? []).find((route) => route.path === '/settings')
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/settings', children: settings?.children ?? [] }] })
  await router.push(path)
  const wrapper = mount(ImagesSettings, {
    global: { plugins: [router], stubs: { HoaThienLienSettings: true } },
  })
  return { router, wrapper }
}

describe('image settings', () => {
  it('keeps one menu entry and redirects legacy links to the flowers tab', async () => {
    expect(findSettingsNavItem('settings-images')?.item.labelKey).toBe('titles.images')
    expect(findSettingsNavItem('settings-hoa-thien-lien')).toBeNull()
    const { router, wrapper } = await openImages('/settings/library/hoa-thien-lien?source=home')
    expect(router.currentRoute.value).toMatchObject({ name: 'settings-images', query: { source: 'home', tab: 'hoa-thien-lien' } })
    expect(wrapper.get('hoa-thien-lien-settings-stub').attributes('folder')).toBe('hoa-thien-lien')
    wrapper.unmount()
  })

  it('defaults to order images and remounts the correct folder on tab changes', async () => {
    const { router, wrapper } = await openImages('/settings/library/images?source=home')
    const panel = () => wrapper.get('hoa-thien-lien-settings-stub')
    const first = panel().element
    expect(panel().attributes('folder')).toBe('hinh-anh')
    for (const tab of ['hoa-thien-lien', 'hinh-anh']) {
      await wrapper.get(`#images-${tab}-tab`).trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.query).toEqual({ source: 'home', tab })
      expect(panel().attributes('folder')).toBe(tab)
      expect(panel().element).not.toBe(first)
    }
    wrapper.unmount()
  })
})
