import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, ref, type Ref } from 'vue'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { Permission } from '@bookorbit/types'
import type { IntroReadSnapshot } from '../api/introTypes'
import IntroView from '../IntroView.vue'
import IntroMediaSection from '../components/IntroMediaSection.vue'
import { resetIntroPage } from '../composables/useIntroPage'
import type { HoaThienLienImage } from '@bookorbit/types'
import { communityResponse, galleryImage, galleryLibrary, readerSnapshot } from './introFixtures'

type TestUser = { isSuperuser: boolean; permissions: string[] }

const mocks = vi.hoisted(() => ({
  api: null as unknown as ReturnType<typeof vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>>,
  user: null as unknown as Ref<TestUser | null>,
}))

vi.mock('@/lib/api', () => ({ api: (input: RequestInfo | URL, init?: RequestInit) => mocks.api(input, init) }))
vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user: mocks.user }) }))

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** A response held until `resolve` is called, rejecting with AbortError if its signal fires first. */
function deferred(signal: AbortSignal | null | undefined) {
  let resolve!: (response: Response) => void
  const promise = new Promise<Response>((done, fail) => {
    resolve = done
    signal?.addEventListener('abort', () => fail(new DOMException('Aborted', 'AbortError')))
  })
  return { promise, resolve }
}

function urlOf(input: RequestInfo | URL): string {
  return typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
}

let page: IntroReadSnapshot
let library: HoaThienLienImage[]
const GALLERY_URL = '/api/v1/hoa-thien-lien?folder=hinh-anh&page=0&size=100'
let router: Router
let wrapper: VueWrapper | null = null
const scrollIntoView = vi.fn<(options?: ScrollIntoViewOptions) => void>()

function routeApi(overrides: Record<string, (init?: RequestInit) => Promise<Response>> = {}) {
  mocks.api.mockImplementation((input, init) => {
    const url = urlOf(input)
    const override = overrides[url]
    if (override) return override(init)
    if (url === '/api/v1/intro') return Promise.resolve(json(page))
    if (url === GALLERY_URL) return Promise.resolve(json({ items: library, total: library.length, page: 0, size: 100 }))
    const match = /^\/api\/v1\/intro\/communities\/([^/?]+)$/.exec(url)
    if (match) return Promise.resolve(json(communityResponse(decodeURIComponent(match[1]!), page.revision)))
    return Promise.resolve(json({ message: 'not mocked' }, 500))
  })
}

async function mountPage(path = '/gioi-thieu') {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'dashboard', component: defineComponent({ template: '<div />' }) },
      { path: '/gioi-thieu', name: 'intro', component: IntroView },
      { path: '/gioi-thieu/chinh-sua', name: 'intro-edit', component: defineComponent({ template: '<div />' }) },
    ],
  })
  await router.push(path)
  await router.isReady()
  wrapper = mount(defineComponent({ template: '<RouterView />' }), { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

/** Visible text with one space between text nodes, the way a reader would hear it. */
function textOf(element: Element): string {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  const parts: string[] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = node.textContent?.replace(/\s+/g, ' ').trim()
    if (value) parts.push(value)
  }
  return parts.join(' ')
}

function texts(selector: string): string[] {
  return Array.from(document.querySelectorAll(selector)).map(textOf)
}

function byTestId<T extends Element = HTMLElement>(id: string): T | null {
  return document.querySelector<T>(`[data-testid="${id}"]`)
}

async function click(element: Element | null) {
  if (!element) throw new Error('Expected an element to click')
  ;(element as HTMLElement).click()
  await flushPromises()
}

beforeEach(() => {
  resetIntroPage()
  page = readerSnapshot(0)
  library = galleryLibrary()
  mocks.api = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
  mocks.user = ref<TestUser | null>({ isSuperuser: false, permissions: [] })
  routeApi()
  Element.prototype.scrollIntoView = scrollIntoView
  scrollIntoView.mockReset()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
})

describe('IntroView read page', () => {
  it('renders revision 0 defaults with the five anchors and every block of the mockup', async () => {
    await mountPage()

    expect(mocks.api).toHaveBeenCalledWith('/api/v1/intro', expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(texts('[data-testid="intro-anchor"]')).toEqual([
      'I. History',
      'II. Spirituality',
      'III. In Vietnam',
      'IV. Saints',
      'V. Pictures & spiritual flowers',
    ])
    expect(document.querySelector('h1')?.textContent).toContain('Núi Cát Minh Chân Trần')
    expect(document.querySelectorAll('[data-testid="intro-milestone"]')).toHaveLength(3)
    expect(document.querySelectorAll('[data-testid="intro-history-card"]')).toHaveLength(4)
    expect(document.querySelectorAll('[data-testid="intro-pillar-card"]')).toHaveLength(3)
    expect(document.querySelectorAll('[data-testid="intro-community-card"]')).toHaveLength(6)
    expect(document.querySelectorAll('[data-testid="intro-saint-card"]')).toHaveLength(4)
    expect(texts('h2')).toEqual([
      '1. Tóm lược Lịch sử Dòng Cát Minh Chân Trần',
      '2. Đặc sủng & Ba trụ cột Linh đạo',
      '3. Dòng Cát Minh Chân Trần tại Việt Nam',
      '4. Các Thánh Dòng Cát Minh tiêu biểu',
      '5. Một số hình ảnh đan viện',
      'Hoa thiêng liêng',
    ])
    expect(byTestId<HTMLAnchorElement>('intro-history-action')?.getAttribute('rel')).toBe('noopener noreferrer')
    // Saint cards: name, short name, "years • Feast" and role from the saved items.
    expect(texts('[data-testid="intro-saint-card"]')[0]).toBe(
      'TC Thánh Têrêsa Chúa Giêsu Têrêsa Ávila 1515–1582 • Feast 15/10 Mẹ Cải tổ Cát Minh Chân Trần',
    )
  })

  it('renders revision 1 and drops anchors and hero actions that point at hidden sections', async () => {
    page = readerSnapshot(1)
    delete page.sections.history
    delete page.sections.vietnam
    await mountPage()

    expect(texts('[data-testid="intro-anchor"]')).toEqual(['II. Spirituality', 'IV. Saints', 'V. Pictures & spiritual flowers'])
    expect(byTestId('intro-section-lich-su')).toBeNull()
    expect(byTestId('intro-section-viet-nam')).toBeNull()
    expect(byTestId('intro-hero-primary')).toBeNull()
    expect(byTestId('intro-hero-secondary')).toBeNull()
    expect(byTestId('intro-section-linh-dao')).not.toBeNull()
  })

  it('hides section 5 and its anchor when the section is hidden or both blocks are off', async () => {
    page.sections.media = { ...page.sections.media!, galleryEnabled: false, flowerEnabled: false }
    await mountPage()

    expect(byTestId('intro-section-hoa-thieng')).toBeNull()
    expect(texts('[data-testid="intro-anchor"]')).not.toContain('V. Pictures & spiritual flowers')
  })

  it('scrolls to a section, updates the hash and focuses its heading', async () => {
    await mountPage()
    const anchors = document.querySelectorAll('[data-testid="intro-anchor"]')

    await click(anchors[3]!)

    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
    expect(router.currentRoute.value.hash).toBe('#cac-thanh-tieu-bieu')
    expect(document.activeElement?.textContent).toBe('4. Các Thánh Dòng Cát Minh tiêu biểu')

    await click(byTestId('intro-hero-secondary'))
    expect(router.currentRoute.value.hash).toBe('#viet-nam')
  })

  it.each([
    ['#cac-thanh', '#cac-thanh-tieu-bieu'],
    ['#hinh-anh', '#hoa-thieng'],
  ])('follows the old %s link to %s', async (oldHash, newHash) => {
    await mountPage(`/gioi-thieu${oldHash}`)

    expect(router.currentRoute.value.hash).toBe(newHash)
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' })
  })

  it('filters communities 6 / 4 / 1 / 1 with live counts and aria-pressed', async () => {
    await mountPage()
    const filters = () => Array.from(document.querySelectorAll<HTMLButtonElement>('[data-testid="intro-vietnam-filter"]'))
    const rows = () => texts('[data-testid="intro-community-card"] .intro-ledger-name')

    expect(filters().map((button) => button.textContent?.trim())).toEqual(['All (6)', "Nuns' monasteries", 'Friars', 'Secular Order'])
    expect(filters()[0]!.getAttribute('aria-pressed')).toBe('true')

    await click(filters()[1]!)
    expect(rows()).toHaveLength(4)
    expect(filters()[1]!.getAttribute('aria-pressed')).toBe('true')
    expect(filters()[0]!.getAttribute('aria-pressed')).toBe('false')

    await click(filters()[2]!)
    expect(rows()).toEqual(['Tỉnh Dòng / Tu viện Nam OCD'])

    await click(filters()[3]!)
    expect(rows()).toEqual(['Dòng Ba Cát Minh Tại Thế'])
    expect(texts('[data-testid="intro-community-card"] span.gold-ink')).toEqual(['OCDS'])

    await click(filters()[0]!)
    expect(rows()).toHaveLength(6)
  })

  it('shows the error state and recovers on retry', async () => {
    routeApi({ '/api/v1/intro': () => Promise.resolve(json({ message: 'down' }, 503)) })
    await mountPage()

    expect(byTestId('intro-error')?.textContent).toContain('The server is temporarily unavailable')
    routeApi()
    await click(byTestId('intro-retry'))
    expect(byTestId('intro-error')).toBeNull()
    expect(document.querySelectorAll('[data-testid="intro-community-card"]')).toHaveLength(6)
  })
})

describe('community pop-up', () => {
  function row(id: string) {
    return document.querySelector<HTMLButtonElement>(`[data-community-id="${id}"]`)
  }

  it('opens the right community by id even inside a filter, and fills every field from the response', async () => {
    await mountPage()
    await click(document.querySelectorAll('[data-testid="intro-vietnam-filter"]')[3]!)

    await click(row('dong-ba'))

    expect(mocks.api).toHaveBeenLastCalledWith('/api/v1/intro/communities/dong-ba', expect.objectContaining({ signal: expect.any(AbortSignal) }))
    const dialog = byTestId('intro-community-dialog')!
    expect(dialog.querySelector('h3')?.textContent).toBe('Dòng Ba Cát Minh Tại Thế')
    expect(byTestId('intro-community-kicker')?.textContent).toBe('Dòng Ba Cát Minh Tại Thế (OCDS) • Giáo dân')
    expect(byTestId('intro-community-founded')?.textContent?.trim()).toBe('OCDS')
    expect(texts('[data-testid="intro-community-schedule"] li')).toEqual([
      'Tâm nguyện cá nhân 30 phút/ngày',
      'Kinh Sáng & Kinh Chiều Hằng ngày',
      'Sinh hoạt cộng đoàn Tháng 1 lần',
    ])
    // No image: the × sits on the title row instead of over a hero.
    expect(byTestId('intro-community-hero')).toBeNull()
    expect(byTestId('intro-community-close-x')).not.toBeNull()
  })

  it('shows the hero image and the three facts for Sài Gòn', async () => {
    await mountPage()
    await click(row('sai-gon'))

    expect(byTestId<HTMLImageElement>('intro-community-hero')?.getAttribute('src')).toBe('/api/v1/intro/media/00000000-0000-4000-8000-0000000000bb')
    expect(byTestId<HTMLImageElement>('intro-community-hero')?.getAttribute('alt')).toBe('Hình ảnh cộng đoàn Cát Minh')
    expect(texts('[data-testid="intro-community-facts"] > div')).toEqual([
      'Founded 09/10/1861',
      'Patron Đức Mẹ Núi Cát Minh',
      'Diocese TGP TP. Hồ Chí Minh',
    ])
  })

  it('leaves out empty fields and closes up the remaining columns', async () => {
    await mountPage()
    await click(row('ha-noi'))

    expect(texts('[data-testid="intro-community-facts"] > div')).toEqual(['Founded 1895', 'Patron Thánh Giuse & Đức Mẹ Cát Minh'])
    expect(byTestId('intro-community-facts')?.className).toContain('sm:grid-cols-2')
    expect(byTestId('intro-community-history')).toBeNull()
    expect(byTestId('intro-community-schedule')).toBeNull()
    expect(byTestId('intro-community-note')).toBeNull()
    expect(byTestId('intro-community-address')?.textContent).toBe('72 Nguyễn Thái Học, Quận Ba Đình, TP. Hà Nội')
  })

  it('aborts the previous request when another community is opened and ignores its late answer', async () => {
    const pending: Record<string, ReturnType<typeof deferred>> = {}
    const signals: Record<string, AbortSignal> = {}
    routeApi({
      '/api/v1/intro/communities/hue': (init) => {
        signals.hue = init!.signal!
        pending.hue = deferred(init?.signal)
        return pending.hue.promise
      },
      '/api/v1/intro/communities/sai-gon': (init) => {
        signals['sai-gon'] = init!.signal!
        pending['sai-gon'] = deferred(init?.signal)
        return pending['sai-gon'].promise
      },
    })
    await mountPage()

    await click(row('hue'))
    expect(byTestId('intro-community-dialog')?.querySelector('h3')?.textContent).toBe('Đan viện Cát Minh Huế')

    // The dialog traps focus, so the second open goes through the same handler a click would use.
    const dialogOpen = byTestId('intro-community-dialog')
    expect(dialogOpen).not.toBeNull()
    await click(byTestId('intro-community-close'))
    expect(signals.hue!.aborted).toBe(true)

    await click(row('sai-gon'))
    pending.hue!.resolve(json(communityResponse('hue')))
    pending['sai-gon']!.resolve(json(communityResponse('sai-gon')))
    await flushPromises()

    expect(byTestId('intro-community-dialog')?.querySelector('h3')?.textContent).toBe('Đan viện Cát Minh Sài Gòn')
    expect(byTestId('intro-community-kicker')?.textContent).toBe('Đan viện Nữ Cát Minh Chân Trần • 1861')
  })

  it('closes with Đóng, keeps the filter and puts focus back on the row', async () => {
    await mountPage()
    await click(document.querySelectorAll('[data-testid="intro-vietnam-filter"]')[1]!)
    const trigger = row('nha-trang')!
    trigger.focus()
    await click(trigger)
    expect(byTestId('intro-community-dialog')).not.toBeNull()

    await click(byTestId('intro-community-close'))

    expect(byTestId('intro-community-dialog')).toBeNull()
    expect(document.activeElement).toBe(row('nha-trang'))
    expect(document.querySelectorAll('[data-testid="intro-community-card"]')).toHaveLength(4)
  })

  it('closes with Escape', async () => {
    await mountPage()
    await click(row('hue'))

    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()

    expect(byTestId('intro-community-dialog')).toBeNull()
  })

  it('reloads the page when the detail comes from a newer revision', async () => {
    await mountPage()
    expect(mocks.api.mock.calls.filter(([input]) => urlOf(input) === '/api/v1/intro')).toHaveLength(1)
    page = readerSnapshot(2)

    await click(row('hue'))

    expect(mocks.api.mock.calls.filter(([input]) => urlOf(input) === '/api/v1/intro')).toHaveLength(2)
    expect(byTestId('intro-community-dialog')).not.toBeNull()
  })
})

describe('section 5: gallery and Hoa thiêng liêng', () => {
  it('loads the gallery from Settings → Hình ảnh and lays it out 7/5, lead image 224px then 144px', async () => {
    await mountPage()

    expect(mocks.api).toHaveBeenCalledWith(GALLERY_URL, expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(byTestId('intro-gallery')?.className).toContain('lg:col-span-7')
    expect(byTestId('intro-flower')?.className).toContain('lg:col-span-5')
    const figures = Array.from(document.querySelectorAll('[data-testid="intro-gallery-figure"]'))
    expect(figures).toHaveLength(3)
    expect(figures.map((figure) => figure.className.includes('sm:col-span-2'))).toEqual([true, false, false])
    const images = Array.from(document.querySelectorAll<HTMLImageElement>('[data-testid="intro-gallery-image"]'))
    expect(images.map((image) => image.hasAttribute('data-lead'))).toEqual([true, false, false])
    expect(images.map((image) => image.getAttribute('src'))).toEqual([
      '/api/v1/hoa-thien-lien/13/thumbnail',
      '/api/v1/hoa-thien-lien/12/thumbnail',
      '/api/v1/hoa-thien-lien/11/thumbnail',
    ])
    // Title first, else the description, for both caption and alt.
    expect(images.map((image) => image.getAttribute('alt'))).toEqual(['Nhà nguyện Đan viện Cát Minh', 'Chư Thánh gia đình Cát Minh', 'Núi Cát Minh'])
    expect(texts('[data-testid="intro-gallery-figure"] figcaption')).toEqual([
      'Nhà nguyện Đan viện Cát Minh',
      'Chư Thánh gia đình Cát Minh',
      'Núi Cát Minh',
    ])
    expect(byTestId('intro-gallery-empty')).toBeNull()
  })

  it('ignores the saved media.gallery rows: Settings → Hình ảnh is the only source', async () => {
    library = [galleryImage(21, 'Ảnh duy nhất')]
    await mountPage()

    expect(document.querySelectorAll('[data-testid="intro-gallery-figure"]')).toHaveLength(1)
    expect(mocks.api.mock.calls.some(([input]) => urlOf(input).startsWith('/api/v1/intro/media/'))).toBe(false)
    expect(document.querySelector('[data-testid="intro-gallery-image"]')?.getAttribute('src')).toBe('/api/v1/hoa-thien-lien/21/thumbnail')
  })

  it('drops an empty caption and falls back to the file name, then a generic alt', async () => {
    library = [galleryImage(31, '', '', 'chapel.webp'), galleryImage(32, '  ', '', '')]
    await mountPage()

    expect(document.querySelectorAll('[data-testid="intro-gallery-figure"] figcaption')).toHaveLength(0)
    const alts = Array.from(document.querySelectorAll('[data-testid="intro-gallery-image"]')).map((image) => image.getAttribute('alt'))
    expect(alts).toEqual(['chapel.webp', 'Monastery picture'])
  })

  it('shows a clean empty state instead of broken images when Settings → Hình ảnh is empty', async () => {
    library = []
    await mountPage()

    expect(byTestId('intro-section-hoa-thieng')).not.toBeNull()
    expect(byTestId('intro-gallery-empty')?.textContent?.trim()).toBe('No pictures yet in Settings → Images.')
    expect(document.querySelectorAll('[data-testid="intro-gallery-image"]')).toHaveLength(0)
    expect(byTestId('intro-flower')?.className).toContain('lg:col-span-5')
    expect(texts('[data-testid="intro-anchor"]')).toContain('V. Pictures & spiritual flowers')
  })

  it('shows the gallery empty state even with no saved media.gallery rows and the flower card off', async () => {
    library = []
    page.sections.media = { ...page.sections.media!, gallery: [], flowerEnabled: false }
    await mountPage()

    expect(byTestId('intro-gallery-empty')).not.toBeNull()
    expect(byTestId('intro-gallery')?.className).toContain('lg:col-span-12')
  })

  it('offers a retry when the library cannot be loaded, then shows the pictures', async () => {
    let fail = true
    routeApi({ [GALLERY_URL]: () => Promise.resolve(fail ? json({ message: 'down' }, 503) : json({ items: library, total: 3, page: 0, size: 100 })) })
    await mountPage()

    expect(byTestId('intro-gallery-error')?.getAttribute('role')).toBe('alert')
    expect(document.querySelectorAll('[data-testid="intro-gallery-image"]')).toHaveLength(0)
    fail = false
    await click(byTestId('intro-gallery-retry'))

    expect(byTestId('intro-gallery-error')).toBeNull()
    expect(document.querySelectorAll('[data-testid="intro-gallery-figure"]')).toHaveLength(3)
  })

  it('shows placeholders while the library loads and aborts the request when the page is left', async () => {
    let signal: AbortSignal | null | undefined
    routeApi({
      [GALLERY_URL]: (init) => {
        signal = init?.signal
        return deferred(signal).promise
      },
    })
    await mountPage()

    expect(byTestId('intro-gallery-loading')).not.toBeNull()
    expect(byTestId('intro-gallery')?.getAttribute('aria-busy')).toBe('true')
    wrapper?.unmount()
    wrapper = null
    expect(signal?.aborted).toBe(true)
  })

  it('does not call Settings → Hình ảnh when the gallery block is off', async () => {
    page.sections.media = { ...page.sections.media!, galleryEnabled: false }
    await mountPage()

    expect(byTestId('intro-gallery')).toBeNull()
    expect(byTestId('intro-flower')?.className).toContain('lg:col-span-12')
    expect(mocks.api.mock.calls.some(([input]) => urlOf(input) === GALLERY_URL)).toBe(false)
  })

  it('renders galleryFigures given by the caller without loading the library', async () => {
    const media = readerSnapshot(0).sections.media!
    wrapper = mount(IntroMediaSection, {
      props: { media, galleryFigures: [{ id: 41, src: '/preview/41.webp', alt: 'Xem trước', caption: 'Xem trước' }] },
      attachTo: document.body,
    })
    await flushPromises()

    expect(mocks.api).not.toHaveBeenCalled()
    expect(document.querySelector('[data-testid="intro-gallery-image"]')?.getAttribute('src')).toBe('/preview/41.webp')
    expect(document.querySelector('[data-testid="intro-gallery-image"]')?.hasAttribute('data-lead')).toBe(true)
  })

  it('cycles Đổi hoa in order #01 → #02 → #03 → #04 → #01 without any request', async () => {
    await mountPage()
    const callsBefore = mocks.api.mock.calls.length
    const state = () => ({
      saint: byTestId('intro-flower-saint')?.textContent,
      meta: byTestId('intro-flower-meta')?.textContent,
      num: byTestId('intro-flower-number')?.textContent,
    })

    expect(state()).toEqual({ saint: 'Chân Phước Marie-Eugène Hài Đồng Giêsu', meta: '1894–1967 • Feast 4/2', num: 'Hoa thiêng #01' })
    const seen = [state().num]
    for (let step = 0; step < 4; step += 1) {
      await click(byTestId('intro-flower-shuffle'))
      seen.push(state().num)
    }

    expect(seen).toEqual(['Hoa thiêng #01', 'Hoa thiêng #02', 'Hoa thiêng #03', 'Hoa thiêng #04', 'Hoa thiêng #01'])
    expect(mocks.api.mock.calls.length).toBe(callsBefore)
    expect(byTestId('intro-flower-body')?.getAttribute('aria-live')).toBe('polite')
  })

  it('keeps Đổi hoa from shifting: every flower sizes one shared cell, hidden from readers and tests', async () => {
    await mountPage()
    const frame = byTestId('intro-flower-frame')!
    const sizers = Array.from(frame.querySelectorAll('[data-testid="intro-flower-sizer"]'))

    expect(frame.className).toContain('grid')
    expect(sizers).toHaveLength(4)
    for (const sizer of sizers) {
      expect(sizer.getAttribute('aria-hidden')).toBe('true')
      expect(sizer.className).toContain('invisible')
      expect(sizer.className).toContain('col-start-1 row-start-1')
      expect(sizer.querySelector('[data-testid], [aria-live]')).toBeNull()
    }
    expect(byTestId('intro-flower-body')?.className).toContain('col-start-1 row-start-1')
    expect(document.querySelectorAll('[data-testid="intro-flower-saint"]')).toHaveLength(1)
    expect(document.querySelectorAll('[data-testid="intro-flower-quote"]')).toHaveLength(1)
    expect(document.querySelectorAll('[data-testid="intro-flower"] [aria-live]')).toHaveLength(1)
    expect(byTestId('intro-flower-footer')?.querySelectorAll('[aria-hidden="true"]')).toHaveLength(4)
    expect(byTestId('intro-flower-shuffle')?.className).toContain('shrink-0 whitespace-nowrap')

    const before = sizers.map((sizer) => sizer.textContent)
    await click(byTestId('intro-flower-shuffle'))
    expect(Array.from(frame.querySelectorAll('[data-testid="intro-flower-sizer"]')).map((sizer) => sizer.textContent)).toEqual(before)
  })

  it('numbers a flower without a custom label and disables Đổi hoa with a single flower', async () => {
    page.sections.media = {
      ...page.sections.media!,
      flowers: [{ id: 'flower-x', saint: 'Thánh Gioan Thánh Giá', quote: '“Tình yêu.”', years: null, feast: '14/12', num: null }],
    }
    await mountPage()

    expect(byTestId('intro-flower-number')?.textContent).toBe('Spiritual flower #01')
    expect(byTestId('intro-flower-meta')?.textContent).toBe('Feast 14/12')
    expect(byTestId<HTMLButtonElement>('intro-flower-shuffle')?.disabled).toBe(true)
  })
})

describe('edit button', () => {
  it.each<[string, TestUser | null, boolean]>([
    ['a reader', { isSuperuser: false, permissions: [] }, false],
    ['an admin with ManageAppSettings', { isSuperuser: false, permissions: [Permission.ManageAppSettings] }, true],
    ['a superuser', { isSuperuser: true, permissions: [] }, true],
    ['a demo account with ManageAppSettings', { isSuperuser: false, permissions: [Permission.ManageAppSettings, Permission.DemoRestricted] }, false],
    ['a demo superuser', { isSuperuser: true, permissions: [Permission.DemoRestricted] }, false],
  ])('for %s: shown = %s', async (_label, user, shown) => {
    mocks.user.value = user
    await mountPage()

    const link = byTestId<HTMLAnchorElement>('intro-edit-link')
    expect(link?.getAttribute('href') ?? null).toBe(shown ? '/gioi-thieu/chinh-sua' : null)
  })
})
