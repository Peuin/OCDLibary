import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import type { HoaThienLienDetails, HoaThienLienDisplay } from '@bookorbit/types'
import { defineComponent, h } from 'vue'
import HoaThienLienWidget from '../HoaThienLienWidget.vue'
import ImagesWidget from '../ImagesWidget.vue'

const Row = defineComponent({ render: () => h('div', [h(HoaThienLienWidget), h(ImagesWidget)]) })

const api = vi.hoisted(() => vi.fn<(input: string, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api }))

const permissions = vi.hoisted(() => ({ manage: true }))
vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => permissions.manage }),
}))

let details: Partial<HoaThienLienDetails>

const image = (id: number) => ({
  title: '',
  description: '',
  date: null,
  id,
  originalFileName: `sen-${id}.png`,
  format: 'png',
  width: 1122,
  height: 792,
  fileSize: 5,
  createdAt: '2026-01-01T00:00:00Z',
  ...details,
})

let display: HoaThienLienDisplay
let gallery: number[]
let pictures: number[]
let failing: boolean
let wrapper: VueWrapper

const randomCalls = () => api.mock.calls.map(([url]) => url).filter((url) => url.includes('/random'))
const shownId = () => wrapper.get('[data-testid="hoa-thien-lien-widget"] a').attributes('href')

async function mountWidget(canManage = true) {
  permissions.manage = canManage
  wrapper = mount(Row, { global: { stubs: { RouterLink: RouterLinkStub, Transition: false } } })
  await flushPromises()
}

describe('home page image widgets', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    display = { effect: 'none', intervalSeconds: 5 }
    gallery = [1, 2]
    pictures = []
    details = {}
    failing = false
    api.mockReset().mockImplementation(async (url) => {
      if (failing) return new Response('{}', { status: 500 })
      if (url.endsWith('/display')) return new Response(JSON.stringify(display))
      if (url.includes('/random')) {
        const query = new URL(url, 'http://localhost').searchParams
        const pick = (ids: number[], excluded: string | null) => {
          const id = ids.find((candidate) => candidate !== Number(excluded)) ?? ids[0]
          return id ? image(id) : null
        }
        return new Response(JSON.stringify({ image: pick(gallery, query.get('excludeId')), picture: pick(pictures, query.get('excludePictureId')) }))
      }
      throw new Error(`Unexpected request: ${url}`)
    })
  })

  afterEach(() => {
    wrapper.unmount()
    vi.useRealTimers()
  })

  it('changes to another image on schedule and stops after unmount', async () => {
    await mountWidget()
    expect(shownId()).toBe('/api/v1/hoa-thien-lien/1/file')
    await vi.advanceTimersByTimeAsync(5000)
    expect(randomCalls().at(-1)).toContain('excludeId=1')
    expect(shownId()).toBe('/api/v1/hoa-thien-lien/2/file')
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(randomCalls()).toHaveLength(2)
  })

  it('can be paused and resumed', async () => {
    await mountWidget(false)
    const toggle = wrapper.get('[data-testid="hoa-thien-lien-pause"]')
    await toggle.trigger('click')
    await vi.advanceTimersByTimeAsync(20_000)
    expect(randomCalls()).toHaveLength(1)
    await toggle.trigger('click')
    await vi.advanceTimersByTimeAsync(5000)
    expect(randomCalls()).toHaveLength(2)
  })

  it('stops asking once the only image repeats', async () => {
    gallery = [1]
    await mountWidget()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(randomCalls()).toHaveLength(2)
  })

  it('keeps the current image through a failed change and tries again', async () => {
    await mountWidget()
    failing = true
    await vi.advanceTimersByTimeAsync(5000)
    expect(shownId()).toBe('/api/v1/hoa-thien-lien/1/file')
    failing = false
    await vi.advanceTimersByTimeAsync(5000)
    expect(shownId()).toBe('/api/v1/hoa-thien-lien/2/file')
  })

  it.each([
    [true, true],
    [false, false],
  ])('offers the gallery link on an empty widget only to managers (%s)', async (canManage, linked) => {
    gallery = []
    await mountWidget(canManage)
    expect(wrapper.text()).toContain('No images yet')
    const links = wrapper.findAllComponents(RouterLinkStub).map((link) => (link.props('to') as { name: string }).name)
    expect(links).toEqual(linked ? ['settings-hoa-thien-lien', 'settings-images'] : [])
  })

  it('shows the title, date and description in both cards', async () => {
    pictures = [11]
    details = { title: 'Test Saint', date: '1 May · 1500-1550', description: 'A short life.\n\nBe kind.' }
    await mountWidget()
    for (const card of ['hoa-thien-lien-widget"] [data-testid="hoa-thien-lien-quote', 'images-widget"] [data-testid="hoa-thien-lien-profile']) {
      const text = wrapper.get(`[data-testid="${card}"]`).text()
      for (const part of ['Test Saint', '1 May · 1500-1550', 'A short life.', 'Be kind.']) expect(text).toContain(part)
    }
  })

  it('keeps the picture alone in Hoa thiêng liêng when only a title is set', async () => {
    pictures = [11]
    details = { title: 'Test Saint' }
    await mountWidget()
    expect(wrapper.find('[data-testid="hoa-thien-lien-quote"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="hoa-thien-lien-profile"]').exists()).toBe(true)
  })

  it('shows another image on request and restarts the timer', async () => {
    details = { description: 'Be kind.' }
    await mountWidget()
    await vi.advanceTimersByTimeAsync(4000)
    await wrapper.get('[data-testid="hoa-thien-lien-quote"] button').trigger('click')
    await flushPromises()
    expect(randomCalls().at(-1)).toContain('excludeId=1')
    await vi.advanceTimersByTimeAsync(4000)
    expect(randomCalls()).toHaveLength(2)
  })

  it('shows only the picture when no text is set', async () => {
    await mountWidget()
    expect(wrapper.find('[data-testid="hoa-thien-lien-quote"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="hoa-thien-lien-profile"]').exists()).toBe(false)
  })

  it('sizes each card to its picture or its texts', async () => {
    await mountWidget()
    expect(wrapper.get('[data-testid="hoa-thien-lien-widget"]').attributes('style')).toContain('width: 309px')
    wrapper.unmount()
    details = { description: 'Be kind.' }
    await mountWidget()
    expect(wrapper.get('[data-testid="hoa-thien-lien-widget"]').attributes('style')).toContain('width: 240px')
  })

  it('enlarges the picture in place and closes again', async () => {
    const viewer = () => document.querySelector('[data-testid="hoa-thien-lien-viewer"]')
    await mountWidget()
    await wrapper.get('[data-testid="hoa-thien-lien-widget"] a').trigger('click')
    await flushPromises()
    expect(viewer()?.querySelector('img')?.getAttribute('src')).toBe('/api/v1/hoa-thien-lien/1/file')
    viewer()!.querySelector('button')!.click()
    await flushPromises()
    expect(viewer()).toBeNull()
  })

  it('changes both cards together with one request', async () => {
    pictures = [11, 12]
    await mountWidget()
    const shown = () => wrapper.findAll('a[href$="/file"]').map((link) => link.attributes('href'))
    expect(shown()).toEqual(['/api/v1/hoa-thien-lien/1/file', '/api/v1/hoa-thien-lien/11/file'])
    await vi.advanceTimersByTimeAsync(5000)
    expect(shown()).toEqual(['/api/v1/hoa-thien-lien/2/file', '/api/v1/hoa-thien-lien/12/file'])
    expect(randomCalls()).toHaveLength(2)
  })

  it('recovers from a failed first load', async () => {
    failing = true
    await mountWidget()
    failing = false
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('img').exists()).toBe(true)
  })
})
