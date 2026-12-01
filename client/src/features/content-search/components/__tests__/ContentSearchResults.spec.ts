import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { ContentSearchResponse } from '@bookorbit/types'
import ContentSearchResults from '../ContentSearchResults.vue'

const apiMock = vi.hoisted(() => vi.fn<(input: string, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api: apiMock }))
vi.mock('@/features/book/components/BookCoverImage.vue', () => ({ default: { name: 'BookCoverImage', template: '<img alt="" />' } }))

function hit(chunkId: number) {
  return {
    chunkId,
    snippet: `before <mark>grace</mark> after ${chunkId}`,
    location: { type: 'epub' as const, spineIndex: 1, charOffset: 0, quote: 'grace' },
  }
}

function payload(page: number, hitCount = 5): ContentSearchResponse {
  return {
    query: 'grace',
    mode: 'hybrid',
    degraded: true,
    page,
    pageSize: 20,
    totalBooks: 2,
    totalIsCapped: true,
    items: [
      {
        bookId: 1,
        bookFileId: 10,
        title: 'Grouped Book',
        authors: ['Author One'],
        format: 'epub',
        score: 1,
        hits: Array.from({ length: hitCount }, (_, index) => hit(page * 100 + index)),
      },
    ],
  }
}

function response(data: unknown): Response {
  return { ok: true, json: () => Promise.resolve(data) } as Response
}

describe('ContentSearchResults', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    apiMock.mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it('groups up to three sanitized hits under each book and renders banners', async () => {
    apiMock.mockResolvedValue(response(payload(1)))
    const wrapper = mount(ContentSearchResults, { props: { query: 'grace' } })

    await vi.advanceTimersByTimeAsync(300)

    expect(wrapper.text()).toContain('Grouped Book')
    expect(wrapper.text()).toContain('Semantic search is unavailable')
    expect(wrapper.text()).toContain('safety limit')
    expect(wrapper.findAll('.content-search-snippet')).toHaveLength(3)
    expect(wrapper.html()).toContain('<mark>grace</mark>')
  })

  it('loads the next result page from the footer', async () => {
    apiMock.mockResolvedValueOnce(response(payload(1, 1))).mockResolvedValueOnce(response(payload(2, 1)))
    const wrapper = mount(ContentSearchResults, { props: { query: 'grace' } })
    await vi.advanceTimersByTimeAsync(300)

    const button = wrapper.findAll('button').find((candidate) => candidate.text().includes('Load more'))
    expect(button).toBeDefined()
    if (!button) throw new Error('missing load more')
    await button.trigger('click')

    expect(apiMock.mock.calls[1][0]).toContain('page=2')
    expect(wrapper.text()).toContain('All 2 content results loaded')
  })
})
