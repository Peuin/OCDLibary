import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { resetIntroPage, resolveIntroAnchor, useIntroPage } from '../composables/useIntroPage'
import { communityResponse, readerSnapshot } from './introFixtures'

const mocks = vi.hoisted(() => ({
  api: null as unknown as ReturnType<typeof vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>>,
}))

vi.mock('@/lib/api', () => ({ api: (input: RequestInfo | URL, init?: RequestInit) => mocks.api(input, init) }))

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

type Page = ReturnType<typeof useIntroPage>

async function mountComposable(): Promise<Page> {
  let state: Page | null = null
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/gioi-thieu', name: 'intro', component: defineComponent({ template: '<div />' }) }],
  })
  await router.push('/gioi-thieu')
  mount(
    defineComponent({
      setup() {
        state = useIntroPage()
        return () => null
      },
    }),
    { global: { plugins: [router] } },
  )
  return state!
}

beforeEach(() => {
  resetIntroPage()
  mocks.api = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
})

afterEach(() => {
  resetIntroPage()
})

describe('resolveIntroAnchor', () => {
  it('maps the old ids to the new ones and rejects unknown ids', () => {
    expect(resolveIntroAnchor('#cac-thanh')).toBe('cac-thanh-tieu-bieu')
    expect(resolveIntroAnchor('hinh-anh')).toBe('hoa-thieng')
    expect(resolveIntroAnchor('#viet-nam')).toBe('viet-nam')
    expect(resolveIntroAnchor('#lien-ket')).toBeNull()
    expect(resolveIntroAnchor('')).toBeNull()
  })
})

describe('useIntroPage', () => {
  it('cancels the previous community request when another one opens, and shows only the selected id', async () => {
    const signals: AbortSignal[] = []
    const resolvers: Array<(response: Response) => void> = []
    mocks.api.mockImplementation((input, init) => {
      if (input === '/api/v1/intro') return Promise.resolve(json(readerSnapshot(0)))
      signals.push(init!.signal!)
      return new Promise<Response>((resolve, reject) => {
        resolvers.push(resolve)
        init!.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
      })
    })
    const page = await mountComposable()
    await page.load()

    void page.openCommunity('hue')
    void page.openCommunity('sai-gon')
    await flushPromises()

    expect(mocks.api.mock.calls.map(([input]) => input)).toEqual([
      '/api/v1/intro',
      '/api/v1/intro/communities/hue',
      '/api/v1/intro/communities/sai-gon',
    ])
    expect(signals[0]!.aborted).toBe(true)
    expect(signals[1]!.aborted).toBe(false)

    // A late answer for Huế (as if the abort lost the race) must not replace Sài Gòn.
    resolvers[0]!(json(communityResponse('hue')))
    resolvers[1]!(json(communityResponse('sai-gon')))
    await flushPromises()

    expect(page.selectedCommunityId.value).toBe('sai-gon')
    expect(page.communityDetail.value?.id).toBe('sai-gon')
    expect(page.communityStatus.value).toBe('ready')
  })

  it('aborts the open request on close and resets the detail', async () => {
    let signal: AbortSignal | null = null
    mocks.api.mockImplementation((input, init) => {
      if (input === '/api/v1/intro') return Promise.resolve(json(readerSnapshot(0)))
      signal = init!.signal!
      return new Promise<Response>(() => {})
    })
    const page = await mountComposable()
    await page.load()

    void page.openCommunity('hue')
    page.closeCommunity()

    expect(signal!.aborted).toBe(true)
    expect(page.selectedCommunityId.value).toBeNull()
    expect(page.communityDetail.value).toBeNull()
  })

  it('reloads the list on a 404 and closes when the community is gone', async () => {
    const without = readerSnapshot(1)
    without.sections.vietnam!.items = without.sections.vietnam!.items.filter((item) => item.id !== 'hue')
    let listCalls = 0
    mocks.api.mockImplementation((input) => {
      if (input === '/api/v1/intro') {
        listCalls += 1
        return Promise.resolve(json(listCalls === 1 ? readerSnapshot(0) : without))
      }
      return Promise.resolve(json({ message: 'Not found' }, 404))
    })
    const page = await mountComposable()
    await page.load()

    await page.openCommunity('hue')

    expect(listCalls).toBe(2)
    expect(page.selectedCommunityId.value).toBeNull()
  })

  it('counts communities per branch: 6 / 4 / 1 / 1', async () => {
    mocks.api.mockResolvedValue(json(readerSnapshot(0)))
    const page = await mountComposable()
    await page.load()

    expect(page.filterCounts.value).toEqual({ all: 6, nu: 4, nam: 1, 'dong-ba': 1 })
    page.setFilter('nam')
    expect(page.filteredCommunities.value.map((item) => item.id)).toEqual(['tu-vien-nam'])
  })

  it('keeps the snapshot after a failed refresh and drops it on logout', async () => {
    mocks.api.mockResolvedValueOnce(json(readerSnapshot(3)))
    const page = await mountComposable()
    await page.load()
    expect(page.revision.value).toBe(3)

    mocks.api.mockResolvedValueOnce(json({ message: 'down' }, 503))
    await page.load()
    expect(page.status.value).toBe('ready')
    expect(page.revision.value).toBe(3)
    expect(page.errorMessage.value).toBe('The server is temporarily unavailable. Try again shortly.')

    resetIntroPage()
    expect(page.snapshot.value).toBeNull()
    expect(page.status.value).toBe('idle')
  })
})
