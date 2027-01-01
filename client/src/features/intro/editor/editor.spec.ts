import { mount, flushPromises, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import { it, expect, vi, beforeEach, afterEach } from 'vitest'
import { setI18nLocale, activateI18nLocale } from '@/i18n'
import IntroEditorView from './IntroEditorView.vue'
import { keys, type IntroSnapshot } from './model'
const api = vi.hoisted(() => vi.fn<(url: string, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api }))
const guard = vi.hoisted(() => vi.fn<(callback: () => boolean) => void>())
vi.mock('vue-router', () => ({ onBeforeRouteLeave: guard }))
const base = { title: 'A', subtitle: 'B', visible: true }
function fixture(): IntroSnapshot {
  return {
    revision: 0,
    sections: {
      banner: {
        visible: true,
        pageTitle: 'OCD',
        title: 'Banner',
        badge: 'OCD',
        quote: 'Q',
        quoteSource: '',
        summary: 'Summary',
        image: null,
        primaryAction: { label: 'A', target: 'lich-su' },
        secondaryAction: { label: 'B', target: 'viet-nam' },
        milestones: [],
      },
      history: { ...base, action: null, periods: [{ id: 'p', period: '1861', title: 'First', body: 'Body', footnote: '', icon: 'church' }] },
      spirituality: { ...base, pillars: [] },
      vietnam: { ...base, items: [] },
      saints: { ...base, items: [] },
      links: { visible: false, items: [] },
      media: {
        ...base,
        galleryEnabled: true,
        flowerEnabled: true,
        flowerTitle: 'Hoa thiêng liêng',
        flowerKicker: 'Suy niệm mỗi ngày',
        gallery: ['a', 'b', 'c'].map((id) => ({ id, image: { id, alt: id }, figcaption: id })),
        flowers: ['1', '2', '3', '4'].map((id) => ({ id, saint: 'Thánh ' + id, quote: 'Quote ' + id, years: null, feast: '29/2', num: null })),
      },
    },
  }
}
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
let view: VueWrapper
const click = async (selector: string) => {
  await view.get(selector).trigger('click')
  await flushPromises()
}
const button = async (text: string, scope = 'button') => {
  const item = view.findAll(scope).find((b) => b.text().includes(text))
  expect(item).toBeDefined()
  await item!.trigger('click')
  await flushPromises()
}
const start = async (response = reply(fixture())) => {
  api.mockResolvedValueOnce(response)
  view = mount(IntroEditorView, { attachTo: document.body, global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
}
const title = (key: string) => view.get<HTMLInputElement>('#panel-' + key + ' input:not([type])')
const body = () => JSON.parse(String(api.mock.calls.at(-1)?.[1]?.body))
beforeEach(async () => {
  api.mockReset().mockImplementation(async () => reply({ items: [], total: 0 }))
  await setI18nLocale('vi')
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})
afterEach(() => {
  view?.unmount()
  activateI18nLocale('en')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
it('switches seven tabs and wraps focus with arrows, Home and End', async () => {
  await start()
  expect(view.findAll('[role=tab]')).toHaveLength(7)
  for (const key of keys) {
    await click('#tab-' + key)
    expect(view.get('#panel-' + key).isVisible()).toBe(true)
  }
  for (const [key, id] of [
    ['ArrowRight', 'banner'],
    ['ArrowLeft', 'links'],
    ['Home', 'banner'],
    ['End', 'links'],
  ]) {
    await view.get('[aria-selected=true]').trigger('keydown', { key })
    expect(document.activeElement?.id).toBe('tab-' + id)
  }
})
it('guards unsaved edits and preserves other drafts across a section save', async () => {
  await start()
  await title('history').setValue('New')
  await title('spirituality').setValue('Other')
  vi.mocked(window.confirm).mockReturnValue(false)
  expect(guard.mock.calls.at(-1)![0]()).toBe(false)
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  const next = fixture()
  next.revision = 1
  next.sections.history.title = 'New'
  api.mockResolvedValueOnce(reply(next))
  await click('#panel-history footer .primary')
  expect(api.mock.calls.at(-1)?.[0]).toBe('/api/v1/intro/admin/sections/history')
  expect(body()).toEqual({ revision: 0, value: next.sections.history })
  expect(title('spirituality').element.value).toBe('Other')
  expect(view.get('#tab-spirituality').text()).toContain('●')
  expect(view.get('#tab-history').text()).not.toContain('●')
  api.mockResolvedValueOnce(reply({ ...next, revision: 2 }))
  await click('header .primary')
  expect(body().revision).toBe(1)
  expect(body().sections.spirituality.title).toBe('Other')
  expect(Object.keys(body().sections)).toHaveLength(7)
})
it('confirms restore and only resets one draft', async () => {
  await start()
  await title('history').setValue('New')
  await title('spirituality').setValue('Other')
  vi.mocked(window.confirm).mockReturnValueOnce(false)
  await click('#panel-history footer button')
  expect(title('history').element.value).toBe('New')
  await click('#panel-history footer button')
  expect(title('history').element.value).toBe('A')
  expect(title('spirituality').element.value).toBe('Other')
  expect(api).toHaveBeenCalledTimes(1)
})
it('keeps the draft and requires explicit reconciliation after 409', async () => {
  await start()
  await title('history').setValue('Mine')
  const next = fixture()
  next.revision = 3
  next.sections.history.title = 'Theirs'
  next.sections.spirituality.title = 'Remote'
  api.mockResolvedValueOnce(reply({ code: 'INTRO_CONFLICT' }, 409)).mockResolvedValueOnce(reply(next))
  await click('header .primary')
  expect(view.get('aside').text()).toContain('Theirs')
  expect(title('history').element.value).toBe('Mine')
  expect(view.get('header button').attributes('disabled')).toBeDefined()
  await button('Giữ bản nháp')
  expect(title('spirituality').element.value).toBe('Remote')
  expect(api).toHaveBeenCalledTimes(3)
  api.mockResolvedValueOnce(reply(next))
  await click('header .primary')
  expect(body().revision).toBe(3)
  expect(body().sections.history.title).toBe('Mine')
})
it.each([401, 403])('blocks editing on %s', async (status) => {
  await start(reply({}, status))
  expect(view.find('[role=tabpanel]').exists()).toBe(false)
  expect(view.get('[role=alert]').text()).toBeTruthy()
})

it('links settings safely and refreshes thumbnails without changing the draft', async () => {
  await start()
  api.mockResolvedValueOnce(reply({ items: [{ id: 17, title: 'Nhà nguyện', description: 'Bình minh' }], total: 1 }))
  await click('#tab-media')
  const link = view.get('#panel-media a')
  expect(link.attributes()).toMatchObject({ href: '/settings/library/images', target: '_blank', rel: 'noopener noreferrer' })
  expect(view.get('.strip img').attributes('src')).toBe('/api/v1/hoa-thien-lien/17/thumbnail')
  expect(view.get('.strip').text()).toContain('Nhà nguyện')
  expect(view.get('.strip').text()).toContain('Bình minh')
  expect(view.find('#panel-media .picker').exists()).toBe(false)
  await button('Tải lại ảnh')
  expect(api.mock.calls.slice(1).map(([url]) => url)).toEqual(Array(2).fill('/api/v1/hoa-thien-lien?folder=hinh-anh&page=0&size=24'))
  expect(view.get('#panel-media').text()).toContain('Chưa có ảnh.')
  expect(view.get('#tab-media').text()).not.toContain('●')
})
it('saves enabled gallery metadata with no manual figures', async () => {
  const data = fixture()
  data.sections.media.gallery = []
  await start(reply(data))
  await click('#tab-media')
  await title('media').setValue('Đan viện')
  api.mockResolvedValueOnce(reply(data))
  await click('#panel-media footer .primary')
  expect(api.mock.calls.at(-1)?.[0]).toBe('/api/v1/intro/admin/sections/media')
  expect(body().value).toMatchObject({ galleryEnabled: true, gallery: [], title: 'Đan viện' })
})
it('picks Intro, disables GIF and imports independent copies', async () => {
  await start()
  await click('#tab-banner')
  const picker = '#panel-banner .picker'
  api.mockResolvedValueOnce(reply({ items: [{ id: 'intro' }], total: 1 }))
  await button('Chọn ảnh sẵn có', picker + ' button')
  await click(picker + ' .assets button')
  expect(view.get(picker + ' img').attributes('src')).toContain('/media/intro')
  api.mockResolvedValueOnce(reply({ items: [], total: 0 })).mockResolvedValueOnce(
    reply({
      items: [
        { id: 1, format: 'gif' },
        { id: 2, format: 'png' },
      ],
      total: 2,
    }),
  )
  await button('Chọn ảnh sẵn có', picker + ' button')
  await button('Hình ảnh', picker + ' button')
  expect(api.mock.calls.at(-1)?.[0]).toBe('/api/v1/hoa-thien-lien?folder=hinh-anh&page=0&size=24')
  expect(view.get('.assets button').attributes('disabled')).toBeDefined()
  api.mockResolvedValueOnce(reply({ id: 'copy' }))
  await click('.assets button:nth-child(2)')
  expect(body()).toEqual({ sourceId: 2 })
  expect(view.get(picker + ' img').attributes('src')).toContain('/media/copy')
})
it('locks while uploading, releases object URLs and retains the previous image on failure', async () => {
  const data = fixture()
  data.sections.banner.image = { id: 'a', alt: 'A' }
  await start(reply(data))
  await click('#tab-banner')
  const revoke = vi.fn<(url: string) => void>()
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = () => 'blob:test'
      static revokeObjectURL = revoke
    },
  )
  const input = view.get('#panel-banner input[type=file]')
  Object.defineProperty(input.element, 'files', { value: [new File(['png'], 'a.png', { type: 'image/png' })] })
  let finish!: (r: Response) => void
  api.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  await input.trigger('change')
  expect(view.get('header button').attributes('disabled')).toBeDefined()
  finish(reply({}, 415))
  await flushPromises()
  expect(view.get('#panel-banner .picker img').attributes('src')).toContain('/media/a')
  expect(revoke).toHaveBeenCalledWith('blob:test')
  api.mockResolvedValueOnce(reply({ id: 'uploaded' }))
  await input.trigger('change')
  await flushPromises()
  expect(view.get('#panel-banner .picker img').attributes('src')).toContain('/media/uploaded')
  expect(api.mock.calls.at(-1)?.[1]?.body).toBeInstanceOf(FormData)
})
it('cycles without writes and edits, adds and removes flowers', async () => {
  await start()
  await click('#tab-media')
  for (const n of [1, 2, 3, 4, 1]) {
    expect(view.get('.intro-page blockquote').text()).toBe('Quote ' + n)
    await button('Đổi hoa', '.intro-page button')
  }
  await view.findAll('#panel-media textarea')[1].setValue('“Text”\nnext')
  expect(view.get('.intro-page blockquote').text()).toContain('next')
  await button('Thêm Hoa')
  expect(view.findAll('#panel-media textarea')).toHaveLength(5)
  await click('[aria-label="Xóa Hoa 5"]')
  expect(view.findAll('#panel-media textarea')).toHaveLength(4)
  expect(api).toHaveBeenCalledTimes(2)
})
it('focuses invalid feast on a different tab and validates HTTPS links', async () => {
  await start()
  const feast = view.get('[data-rule=feast]')
  await feast.setValue('31/4')
  await click('header .primary')
  expect(document.activeElement).toBe(feast.element)
  await feast.setValue('01/10')
  await click('#tab-links')
  await button('Thêm Liên kết')
  await title('links').setValue('Link')
  await view.get('[data-rule=url]').setValue('https://u:p@example.org')
  await click('header .primary')
  expect(document.activeElement).toBe(view.get('[data-rule=url]').element)
  expect(api).toHaveBeenCalledTimes(2)
})
it('guards media visibility and empty flowers', async () => {
  const data = fixture()
  data.sections.media.flowers = []
  await start(reply(data))
  await click('#tab-media')
  await click('#panel-media footer .primary')
  expect(view.get('[role=alert]').text()).toContain('ít nhất')
  const toggles = view.findAll('#panel-media input[type=checkbox]')
  await toggles[2].setValue(false)
  await toggles[1].setValue(false)
  await click('#panel-media footer .primary')
  expect(view.get('[role=alert]').text()).toContain('khối')
  expect(api).toHaveBeenCalledTimes(2)
})
it('edits nested schedule text and rejects malformed clock times', async () => {
  await start()
  await click('#tab-vietnam')
  await button('Thêm Cộng đoàn')
  await button('Thêm Giờ sinh hoạt')
  const panel = view.get('#panel-vietnam')
  for (const input of panel.findAll('input[required],textarea[required]')) await input.setValue('A')
  const time = panel.get('[data-rule=time]')
  await time.setValue('25:00')
  await click('#panel-vietnam footer .primary')
  expect(document.activeElement).toBe(time.element)
  await time.setValue('30 phút/ngày')
  api.mockResolvedValueOnce(reply(fixture()))
  await click('#panel-vietnam footer .primary')
  expect(body().value.items[0].schedule[0].value).toBe('30 phút/ngày')
})
it('focuses a new period, updates its heading and cancels deletion', async () => {
  await start()
  await button('Thêm Chặng')
  const second = view.findAll('#panel-history article')[1]
  expect(document.activeElement).toBe(second.get('input').element)
  await second.findAll('input')[1].setValue('New title')
  expect(second.get('h3').text()).toContain('New title')
  vi.mocked(window.confirm).mockReturnValueOnce(false)
  await click('[aria-label="Xóa Chặng 2"]')
  expect(view.findAll('#panel-history article')).toHaveLength(2)
})
it('handles forbidden write and never submits a second update', async () => {
  await start()
  api.mockResolvedValueOnce(reply({}, 403))
  await click('header .primary')
  expect(view.get('[role=alert]').text()).toContain('quyền')
  expect(view.find('fieldset').exists()).toBe(false)
  expect(view.get('header button').attributes('disabled')).toBeDefined()
})
it('rejects GIF uploads, paginates and validates image alt before saving', async () => {
  await start()
  await click('#tab-banner')
  const input = view.get('#panel-banner input[type=file]')
  Object.defineProperty(input.element, 'files', { value: [new File(['GIF'], 'x.gif', { type: 'image/gif' })] })
  await input.trigger('change')
  expect(view.get('#panel-banner [role=alert]').text()).toContain('WebP')
  expect(api).toHaveBeenCalledTimes(1)
  api.mockResolvedValueOnce(reply({ items: [{ id: 'page1' }], total: 25 })).mockResolvedValueOnce(reply({ items: [{ id: 'page2' }], total: 25 }))
  await button('Chọn ảnh sẵn có', '#panel-banner .picker button')
  await button('Trang sau')
  expect(api.mock.calls.at(-1)?.[0]).toBe('/api/v1/intro/admin/media?page=1&size=24')
  await click('.assets button')
  const alt = view.get('#panel-banner .picker input[required]')
  await alt.setValue('  ')
  await click('#panel-banner footer .primary')
  expect(document.activeElement).toBe(alt.element)
  expect(api).toHaveBeenCalledTimes(3)
})
it('compares an uncoded 409 response and accepts the new section without writing', async () => {
  await start()
  await title('history').setValue('Local')
  const latest = fixture()
  latest.revision = 2
  latest.sections.history.title = 'Remote'
  api.mockResolvedValueOnce(reply({ statusCode: 409 }, 409)).mockResolvedValueOnce(reply(latest))
  await click('#panel-history footer .primary')
  await button('Dùng bản mới mục này')
  expect(title('history').element.value).toBe('Remote')
  expect(view.get('#tab-history').text()).not.toContain('●')
  expect(api).toHaveBeenCalledTimes(3)
})

async function editSaintFeast(value: string) {
  const data = fixture()
  data.sections.saints.items.push({
    id: 'saint-1',
    name: 'Thánh A',
    shortName: null,
    rank: 'thanh',
    years: null,
    feast: '15/10',
    role: 'Role',
    bio: 'Bio',
    featured: false,
    source: '',
    image: null,
  })
  await start(reply(data))
  await click('#tab-saints')
  const field = view.get('#panel-saints [data-rule=feast]')
  await field.setValue(value)
  return field
}
it.each(['header .primary', '#panel-saints footer .primary'])('blocks 31/02 in Saints on save via %s', async (selector) => {
  const field = await editSaintFeast('31/02')
  await click(selector)
  expect(field.attributes('aria-invalid')).toBe('true')
  expect(document.activeElement).toBe(field.element)
  expect(view.get('[role=alert]').text()).toBeTruthy()
  expect(api).toHaveBeenCalledTimes(1)
})
it.each(['29/2', '01/10', ''])('saves a valid or cleared saint feast %s', async (value) => {
  await editSaintFeast(value)
  api.mockResolvedValueOnce(reply(fixture()))
  await click('#panel-saints footer .primary')
  expect(api.mock.calls.at(-1)?.[0]).toBe('/api/v1/intro/admin/sections/saints')
  expect(body().value.items[0].feast).toBe(value || null)
})
