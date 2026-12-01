import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import type { ContentSearchResponse } from '@bookorbit/types'

const apiMock = vi.hoisted(() => vi.fn<(input: string, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api: apiMock }))

import { useContentSearch } from '../composables/useContentSearch'

function payload(page: number, items = 1): ContentSearchResponse {
  return {
    query: 'grace',
    mode: 'hybrid',
    degraded: true,
    page,
    pageSize: 20,
    totalBooks: 2,
    totalIsCapped: true,
    items: Array.from({ length: items }, (_, index) => ({
      bookId: page * 100 + index,
      bookFileId: page * 1000 + index,
      title: 'Book',
      authors: ['Author'],
      format: 'epub',
      score: 1,
      hits: [{ chunkId: index + 1, snippet: '<mark>grace</mark>', location: { type: 'epub', spineIndex: 0, charOffset: 0, quote: 'grace' } }],
    })),
  }
}

function response(data: unknown, ok = true): Response {
  return { ok, json: () => Promise.resolve(data) } as Response
}

describe('useContentSearch', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    apiMock.mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it('debounces, normalizes, queries hybrid mode and exposes banners', async () => {
    apiMock.mockResolvedValue(response(payload(1)))
    const query = ref('')
    const search = useContentSearch(query)

    query.value = '  gracé  '
    await nextTick()
    await vi.advanceTimersByTimeAsync(299)
    expect(apiMock).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)

    expect(apiMock).toHaveBeenCalledWith(expect.stringContaining('/api/v1/content-search?'), expect.any(Object))
    expect(apiMock.mock.calls[0][0]).toContain('q=grac%C3%A9')
    expect(apiMock.mock.calls[0][0]).toContain('mode=hybrid')
    expect(search.results.value).toHaveLength(1)
    expect(search.degraded.value).toBe(true)
    expect(search.totalIsCapped.value).toBe(true)
  })

  it('appends pages through loadMore', async () => {
    apiMock.mockResolvedValueOnce(response(payload(1))).mockResolvedValueOnce(response(payload(2)))
    const query = ref('grace')
    const search = useContentSearch(query)
    await vi.advanceTimersByTimeAsync(300)

    await search.loadMore()

    expect(apiMock).toHaveBeenCalledTimes(2)
    expect(apiMock.mock.calls[1][0]).toContain('page=2')
    expect(search.results.value).toHaveLength(2)
    expect(search.hasMore.value).toBe(false)
  })

  it('does not query below two characters and marks failures', async () => {
    const query = ref('g')
    const search = useContentSearch(query)
    await vi.advanceTimersByTimeAsync(300)
    expect(apiMock).not.toHaveBeenCalled()

    query.value = 'grace'
    apiMock.mockResolvedValue(response({}, false))
    await vi.advanceTimersByTimeAsync(300)
    expect(search.failed.value).toBe(true)
  })
})
