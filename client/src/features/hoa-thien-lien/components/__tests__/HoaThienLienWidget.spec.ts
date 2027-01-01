import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils'
import type { HoaThienLienDetails, HoaThienLienDisplay } from '@bookorbit/types'
import { defineComponent, h } from 'vue'
import { setI18nLocale } from '@/i18n'
import HoaThienLienWidget from '../HoaThienLienWidget.vue'
import ImagesWidget from '../ImagesWidget.vue'

const Row = defineComponent({ render: () => h('div', [h(HoaThienLienWidget), h(ImagesWidget)]) })

const api = vi.hoisted(() => vi.fn<(input: string, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api }))

const permissions = vi.hoisted(() => ({ manage: true, demo: false }))
vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => permissions.manage, isDemoRestrictedAccount: { value: permissions.demo } }),
}))

let details: Partial<HoaThienLienDetails> & { originalFileName?: string }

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
    permissions.demo = false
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
      if (url.includes('?folder=')) {
        const query = new URL(url, 'http://localhost').searchParams
        const ids = query.get('folder') === 'hinh-anh' ? pictures : gallery
        const offset = Number(query.get('page')) * 100
        const items = [...ids]
          .reverse()
          .slice(offset, offset + 100)
          .map(image)
        return Response.json({ items, total: ids.length })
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
    permissions.demo = false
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

  it('keeps the full photo in Hoa thiêng liêng and the profile in Images', async () => {
    pictures = [11]
    details = { title: 'Test Saint', date: '1 May · 1500-1550', description: 'A short life.\n\nBe kind.' }
    await mountWidget()
    const photo = wrapper.get('[data-testid="hoa-thien-lien-widget"]')
    expect(photo.get('img').attributes('alt')).toBe('Test Saint')
    expect(photo.get('img').classes()).toContain('object-contain')
    expect(photo.text()).toBe('')
    const text = wrapper.get('[data-testid="hoa-thien-lien-profile"]').text()
    for (const part of ['Test Saint', '1 May · 1500-1550', 'A short life.', 'Be kind.']) expect(text).toContain(part)
  })

  it('keeps the picture alone in Hoa thiêng liêng when only a title is set', async () => {
    pictures = [11]
    details = { title: 'Test Saint' }
    await mountWidget()
    expect(wrapper.find('[data-testid="hoa-thien-lien-widget"] img').exists()).toBe(true)
    expect(wrapper.find('[data-testid="hoa-thien-lien-profile"]').exists()).toBe(true)
  })

  it('shows another image on request and restarts the timer', async () => {
    details = { description: 'Be kind.' }
    await mountWidget()
    await vi.advanceTimersByTimeAsync(4000)
    await wrapper.get('[data-testid="hoa-thien-lien-shuffle"]').trigger('click')
    await flushPromises()
    expect(randomCalls().at(-1)).toContain('excludeId=1')
    await vi.advanceTimersByTimeAsync(4000)
    expect(randomCalls()).toHaveLength(2)
  })

  it('shows only the picture when no text is set', async () => {
    await mountWidget()
    expect(wrapper.find('[data-testid="hoa-thien-lien-widget"] img').exists()).toBe(true)
    expect(wrapper.find('[data-testid="hoa-thien-lien-profile"]').exists()).toBe(false)
  })

  it('sizes the photo by aspect ratio even with a description', async () => {
    await mountWidget()
    expect(wrapper.get('[data-testid="hoa-thien-lien-widget"]').attributes('style')).toContain('width: 309px')
    wrapper.unmount()
    details = { description: 'Be kind.' }
    await mountWidget()
    expect(wrapper.get('[data-testid="hoa-thien-lien-widget"]').attributes('style')).toContain('width: 309px')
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
    permissions.demo = false
    failing = false
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('img').exists()).toBe(true)
  })
  describe('HoaThienLienViewer from both overview widgets', () => {
    const dialog = () => document.querySelector<HTMLElement>('[data-testid="hoa-thien-lien-viewer"]')!
    const src = () => dialog().querySelector('img')!.getAttribute('src')
    const click = async (label: string) => {
      const button = [...dialog().querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label)
      button!.click()
      await flushPromises()
    }

    async function openCard(card = 'hoa-thien-lien-widget', manage = true) {
      pictures = [11, 12]
      await mountWidget(manage)
      await wrapper.get(`[data-testid="${card}"] a`).trigger('click')
      await flushPromises()
    }

    it('uses Vietnamese labels in the viewer and editor, including errors', async () => {
      try {
        await setI18nLocale('vi')
        await openCard()
        expect(dialog().querySelector('p')?.textContent).toBe('Chưa có mô tả')
        for (const name of ['Đóng', 'Ảnh trước', 'Ảnh sau']) {
          expect(dialog().querySelector(`[aria-label="${name}"]`)).not.toBeNull()
        }
        await click('Phát')
        await click('Tạm dừng')
        await click('Sửa')
        expect([...dialog().querySelectorAll('label')].map((label) => label.textContent?.trim())).toEqual(['Tiêu đề', 'Ngày', 'Mô tả'])
        expect(dialog().querySelector('input[placeholder]')?.getAttribute('placeholder')).toBe('13/12 hoặc 1542-1591')
        api.mockResolvedValueOnce(new Response(null, { status: 500 }))
        await click('Lưu')
        expect(dialog().querySelector('[role=alert]')?.textContent).toBe('Không thể lưu nội dung')
        await click('Hủy')
      } finally {
        await setI18nLocale('en')
      }
    })

    it.each([
      [false, false],
      [true, true],
    ])('blocks editing for manage=%s demo=%s', async (manage, demo) => {
      permissions.demo = demo
      await openCard('hoa-thien-lien-widget', manage)
      expect(dialog().textContent).not.toContain('Edit')
    })

    it.each([
      ['hoa-thien-lien-widget', 1],
      ['images-widget', 11],
    ] as const)('saves inline and updates %s', async (card, id) => {
      details = { date: '2026' }
      await openCard(card)
      await click('Play')
      await click('Edit')
      const fields = dialog().querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input,textarea')
      const values = ['Rose', '', 'Bình an nhé!\n\nPeace be with you.']
      fields.forEach((field, i) => {
        field.value = values[i]!
        field.dispatchEvent(new Event('input', { bubbles: true }))
        for (const key of ['ArrowLeft', 'ArrowRight']) {
          const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
          field.dispatchEvent(event)
          expect(event.defaultPrevented).toBe(false)
        }
      })
      await vi.advanceTimersByTimeAsync(5000)
      expect(src()).toContain(`/${id}/file`)
      const body = { title: 'Rose', description: 'Bình an nhé!\n\nPeace be with you.', date: null }
      api.mockResolvedValueOnce(Response.json({ ...image(id), ...body }))
      await click('Save')
      expect(api).toHaveBeenLastCalledWith(`/api/v1/hoa-thien-lien/${id}`, expect.objectContaining({ method: 'PATCH', body: JSON.stringify(body) }))
      expect(dialog().querySelector('h2')?.textContent).toBe('Rose')
      expect(dialog().querySelector('p')?.textContent).toBe(body.description)
      expect(wrapper.get(`[data-testid="${card}"] img`).attributes('alt')).toBe('Rose')
      await click('Next image')
      await click('Previous image')
      expect(dialog().querySelector('h2')?.textContent).toBe('Rose')
    })

    it('locks submission, keeps failed drafts and cancels without changing the image', async () => {
      await openCard()
      await click('Edit')
      const field = dialog().querySelector('textarea')!
      field.value = 'Draft'
      field.dispatchEvent(new Event('input', { bubbles: true }))
      let finish!: (response: Response) => void
      api.mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            finish = resolve
          }),
      )
      await click('Save')
      expect(dialog().querySelector<HTMLButtonElement>('button[type=submit]')?.disabled).toBe(true)
      finish(new Response(null, { status: 403 }))
      await flushPromises()
      expect(dialog().querySelector('[role=alert]')?.textContent).toContain('Could not save')
      expect(dialog().querySelector('textarea')?.value).toBe('Draft')
      await click('Cancel')
      expect(dialog().textContent).not.toContain('Draft')
    })

    it('simplifies the imported slide filename only for display', async () => {
      details = { originalFileName: '1. HTL_Thánh Gioan Thánh Giá.pptx.png' }
      await mountWidget()
      await wrapper.get('[data-testid="hoa-thien-lien-widget"] a').trigger('click')
      await flushPromises()
      expect(dialog().querySelector('h2')?.textContent).toBe('Thánh Gioan Thánh Giá')
      expect(dialog().querySelector('img')?.alt).toBe('Thánh Gioan Thánh Giá')
    })

    it.each([
      ['hoa-thien-lien-widget', ''],
      ['images-widget', '  \n  '],
    ])('shows a placeholder for an empty description in %s', async (card, description) => {
      pictures = [11]
      details = { title: 'Rose', description }
      await mountWidget(false)
      await wrapper.get(`[data-testid="${card}"] a`).trigger('click')
      await flushPromises()
      expect(dialog().querySelector('p')?.textContent).toBe('No description')
    })

    it.each([
      ['hoa-thien-lien-widget', 'img', 'hoa-thien-lien', 1],
      ['hoa-thien-lien-profile', 'p:last-child', 'hinh-anh', 11],
      ['hoa-thien-lien-profile', 'img', 'hinh-anh', 11],
    ] as const)('opens %s via %s and freezes both widgets', async (card, selector, folder, id) => {
      pictures = [11, 12, 13]
      details = { title: 'Rose', date: '14/12', description: 'One\n\nTwo' }
      await mountWidget(false)
      await wrapper.get(`[data-testid="${card}"] > ${selector === 'img' ? 'div img' : selector}`).trigger('click')
      await flushPromises()
      expect(api.mock.calls.at(-1)?.[0]).toBe(`/api/v1/hoa-thien-lien?folder=${folder}&page=0&size=100`)
      expect(src()).toBe(`/api/v1/hoa-thien-lien/${id}/file`)
      expect(dialog().querySelector('h2')?.textContent).toBe('Rose')
      expect([...dialog().querySelectorAll('p')].map((p) => p.textContent)).toEqual(['14/12', 'One\n\nTwo'])
      await vi.advanceTimersByTimeAsync(10000)
      expect(randomCalls()).toHaveLength(1)
      await click('Previous image')
      expect(src()).toBe(`/api/v1/hoa-thien-lien/${id + 1}/file`)
      await click('Next image')
      expect(src()).toBe(`/api/v1/hoa-thien-lien/${id}/file`)
      dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await flushPromises()
      expect(dialog()).toBeNull()
      await vi.advanceTimersByTimeAsync(5000)
      expect(randomCalls()).toHaveLength(2)
    })

    it('starts on the clicked page, wraps, supports arrows, swipe and timed play/pause', async () => {
      gallery = Array.from({ length: 101 }, (_, i) => i + 1)
      await mountWidget()
      await wrapper.get('[data-testid="hoa-thien-lien-widget"] a').trigger('click')
      await flushPromises()
      expect(dialog().querySelector('[aria-live]')?.textContent).toBe('101 / 101')
      for (const [key, position] of [
        ['ArrowRight', '1 / 101'],
        ['ArrowLeft', '101 / 101'],
      ] as const) {
        dialog().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
        await flushPromises()
        expect(dialog().querySelector('[aria-live]')?.textContent).toBe(position)
      }
      const img = dialog().querySelector('img')!
      img.dispatchEvent(Object.assign(new Event('touchstart'), { touches: [{ clientX: 120, clientY: 10 }] }))
      img.dispatchEvent(Object.assign(new Event('touchend'), { touches: [], changedTouches: [{ clientX: 10, clientY: 12 }] }))
      await flushPromises()
      expect(dialog().querySelector('[aria-live]')?.textContent).toBe('1 / 101')
      await click('Play')
      await vi.advanceTimersByTimeAsync(5000)
      expect(dialog().querySelector('[aria-live]')?.textContent).toBe('2 / 101')
      await click('Pause')
      await vi.advanceTimersByTimeAsync(15000)
      expect(dialog().querySelector('[aria-live]')?.textContent).toBe('2 / 101')
    })

    it('only offers close to a reader for a single image and preserves manual pause', async () => {
      pictures = [11]
      await mountWidget(false)
      await wrapper.get('[data-testid="hoa-thien-lien-pause"]').trigger('click')
      await wrapper.get('[data-testid="images-widget"] a').trigger('click')
      await flushPromises()
      expect(dialog().querySelectorAll('button')).toHaveLength(1)
      expect(dialog().querySelector('p')?.textContent).toBe('No description')
      await click('Close')
      await vi.advanceTimersByTimeAsync(10000)
      expect(randomCalls()).toHaveLength(1)
    })
  })
})
