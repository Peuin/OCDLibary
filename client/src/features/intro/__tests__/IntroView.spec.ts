import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import type { HoaThienLienImage } from '@bookorbit/types'
import IntroView from '../IntroView.vue'
import { INTRO_ANCHORS, INTRO_VIETNAM } from '../data/introContent'
import { CARMEL_SAINTS, FALLBACK_QUOTES } from '../data/saints'

const api = vi.hoisted(() => vi.fn<(input: string, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api }))

const image = (id: number, title = ''): HoaThienLienImage => ({
  id,
  title,
  description: '',
  date: null,
  fileUrl: `/api/v1/hoa-thien-lien/${id}/file`,
  thumbnailUrl: `/api/v1/hoa-thien-lien/${id}/thumbnail`,
  originalFileName: `anh-${id}.webp`,
  format: 'webp',
  width: 1200,
  height: 800,
  fileSize: 10,
  createdAt: '2026-01-01T00:00:00Z',
})

let flowers: HoaThienLienImage[]
let pictures: HoaThienLienImage[]
let wrapper: VueWrapper

async function mountPage() {
  wrapper = mount(IntroView, { attachTo: document.body, global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
}

const randomCalls = () => api.mock.calls.map(([url]) => url).filter((url) => url.includes('/random'))

describe('IntroView (GD1-30)', () => {
  beforeEach(() => {
    flowers = [image(11, 'Hoa một'), image(12, 'Hoa hai')]
    pictures = [image(21, 'Nhà nguyện'), image(22, 'Khu nội vi'), image(23, 'Bức họa')]
    api.mockReset().mockImplementation(async (url) => {
      if (url.includes('/random')) {
        const excluded = Number(new URL(url, 'http://localhost').searchParams.get('excludeId'))
        const next = flowers.find((flower) => flower.id !== excluded) ?? flowers[0] ?? null
        return new Response(JSON.stringify({ image: next, picture: null }))
      }
      if (url.includes('folder=hinh-anh')) return new Response(JSON.stringify({ items: pictures, total: pictures.length, page: 0, size: 3 }))
      throw new Error(`Unexpected request: ${url}`)
    })
  })

  afterEach(() => {
    wrapper.unmount()
    document.body.innerHTML = ''
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  it('renders the hero, the anchor bar and all five sections', async () => {
    await mountPage()

    expect(wrapper.get('[data-testid="intro-hero"]').text()).toContain('Ordo Carmelitarum Discalceatorum (OCD)')
    expect(wrapper.get('[data-testid="intro-hero"]').text()).toContain('1 V 19,10')
    expect(wrapper.findAll('[data-testid="intro-anchor"]').map((anchor) => anchor.text())).toEqual(INTRO_ANCHORS.map((anchor) => anchor.label))
    for (const anchor of INTRO_ANCHORS) {
      expect(wrapper.find(`#${anchor.id}`).exists()).toBe(true)
    }
    expect(wrapper.findAll('[data-testid="intro-milestone"]')).toHaveLength(3)
    expect(wrapper.findAll('[data-testid="intro-history-card"]')).toHaveLength(4)
    expect(wrapper.findAll('[data-testid="intro-pillar-card"]')).toHaveLength(3)
    expect(wrapper.findAll('[data-testid="intro-community-card"]')).toHaveLength(6)
    expect(wrapper.findAll('[data-testid="intro-saint-card"]')).toHaveLength(4)
  })

  it('scrolls smoothly to the section of an anchor pill and of the hero buttons', async () => {
    await mountPage()
    const scrollIntoView = vi.fn<(options?: ScrollIntoViewOptions) => void>()
    Element.prototype.scrollIntoView = scrollIntoView

    await wrapper.findAll('[data-testid="intro-anchor"]')[2]!.trigger('click')
    expect(scrollIntoView).toHaveBeenLastCalledWith({ behavior: 'smooth', block: 'start' })
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(document.getElementById('viet-nam'))

    await wrapper.get('[data-testid="intro-hero-primary"]').trigger('click')
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(document.getElementById('lich-su'))
  })

  it('filters the Vietnam communities by tab', async () => {
    await mountPage()
    const tabs = () => wrapper.findAll('[data-testid="intro-vietnam-filter"]')
    const names = () => wrapper.findAll('[data-testid="intro-community-card"] h3').map((name) => name.text())

    expect(tabs().map((tab) => tab.text())).toEqual(['All (6)', 'Đan viện Nữ', 'Tu viện Nam', 'Dòng Ba Tại Thế'])
    expect(tabs()[0]!.attributes('aria-selected')).toBe('true')

    await tabs()[1]!.trigger('click')
    expect(names()).toEqual(INTRO_VIETNAM.communities.filter((community) => community.kind === 'nu').map((community) => community.name))
    expect(names()).toHaveLength(4)
    expect(tabs()[1]!.attributes('aria-selected')).toBe('true')

    await tabs()[2]!.trigger('click')
    expect(names()).toEqual(['Tỉnh Dòng / Tu viện Nam OCD'])

    await tabs()[3]!.trigger('click')
    expect(names()).toEqual(['Dòng Ba Cát Minh Tại Thế'])

    await tabs()[0]!.trigger('click')
    expect(names()).toHaveLength(6)
  })

  it('shows the four featured saints with their years from the Order slides', async () => {
    await mountPage()
    const cards = wrapper.findAll('[data-testid="intro-saint-card"]').map((card) => card.text())

    expect(cards[0]).toContain('1515–1582')
    expect(cards[1]).toContain('1542–1591')
    expect(cards[2]).toContain('1873–1897')
    expect(cards[3]).toContain('1891–1942')
  })

  it('opens the full list of Saints and Blesseds', async () => {
    await mountPage()
    expect(document.querySelector('[data-testid="intro-saints-dialog"]')).toBeNull()

    await wrapper.get('[data-testid="intro-saints-see-all"]').trigger('click')
    await flushPromises()

    const dialog = document.querySelector('[data-testid="intro-saints-dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog!.querySelectorAll('[data-testid="intro-saint-entry"]')).toHaveLength(CARMEL_SAINTS.length)
    expect(dialog!.textContent).toContain('Chân Phước Maria Felicia Chúa Giêsu Thánh Thể')
    expect(dialog!.textContent).toContain('Thánh Titus Brandsma (O.Carm.)')
  })

  it('loads monastery pictures from the hinh-anh gallery', async () => {
    await mountPage()

    const links = wrapper.findAll('[data-testid="intro-gallery"] a')
    expect(links).toHaveLength(3)
    expect(links[0]!.attributes('href')).toBe('/api/v1/hoa-thien-lien/21/file')
    expect(links[0]!.text()).toContain('Nhà nguyện')
  })

  it('changes the flower with Đổi hoa, asking for a different one each time', async () => {
    await mountPage()
    expect(wrapper.get('[data-testid="intro-flower-title"]').text()).toBe('Hoa một')

    await wrapper.get('[data-testid="intro-flower-shuffle"]').trigger('click')
    await flushPromises()

    expect(randomCalls().at(-1)).toBe('/api/v1/hoa-thien-lien/random?excludeId=11')
    expect(wrapper.get('[data-testid="intro-flower-title"]').text()).toBe('Hoa hai')
  })

  it('falls back to quotes from the Order slides when the local gallery is empty', async () => {
    flowers = []
    pictures = []
    await mountPage()

    expect(wrapper.find('[data-testid="intro-gallery-empty"]').exists()).toBe(true)
    const quote = () => wrapper.get('[data-testid="intro-flower-fallback"] blockquote').text()
    const first = quote()
    expect(FALLBACK_QUOTES.map((item) => `“${item.text}”`)).toContain(first)

    await wrapper.get('[data-testid="intro-flower-shuffle"]').trigger('click')
    await flushPromises()

    expect(quote()).not.toBe(first)
  })
})
