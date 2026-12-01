import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn<(url: string, init?: RequestInit) => Promise<Response>>() }))

vi.mock('@/lib/api', () => ({ api: apiMock }))

import { usePdfBookmarks, type PdfPageBookmark } from '../composables/usePdfBookmarks'

function response(status: number, body?: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}

function row(id: number, pageNumber: number, title = `Page ${pageNumber}`): PdfPageBookmark {
  return { id, bookId: 7, bookFileId: 70, pageNumber, title, createdAt: '2026-11-28T00:00:00.000Z' }
}

function setup(start = 12, end = 12) {
  const pageRange = ref({ start, end })
  const onError = vi.fn<(kind: 'load' | 'save' | 'remove') => void>()
  const store = usePdfBookmarks({ fileId: () => 70, pageRange, onError })
  return { store, pageRange, onError }
}

describe('usePdfBookmarks', () => {
  beforeEach(() => {
    apiMock.mockReset()
  })

  it('loads the file bookmarks from the per-file route, sorted by page', async () => {
    apiMock.mockResolvedValueOnce(response(200, [row(2, 30), row(1, 12), { id: 9, cfi: 'epubcfi(/6/2)', pageNumber: null }]))
    const { store } = setup()

    expect(store.available.value).toBe(false)
    await store.load()

    expect(apiMock).toHaveBeenCalledWith('/api/v1/books/files/70/bookmarks')
    expect(store.status.value).toBe('ready')
    expect(store.available.value).toBe(true)
    expect(store.bookmarks.value.map((bookmark) => bookmark.pageNumber)).toEqual([12, 30])
    expect(store.isCurrentPageBookmarked.value).toBe(true)
  })

  it('hides the toggle and reports once when loading fails', async () => {
    apiMock.mockResolvedValueOnce(response(500))
    const { store, onError } = setup()

    await store.load()

    expect(store.status.value).toBe('error')
    expect(store.available.value).toBe(false)
    expect(onError).toHaveBeenCalledWith('load')
    await store.toggle('Page 12')
    expect(apiMock).toHaveBeenCalledTimes(1)
  })

  it('creates a bookmark for the first visible page with the given title', async () => {
    apiMock.mockResolvedValueOnce(response(200, [])).mockResolvedValueOnce(response(201, row(5, 12, 'Page 12 · Chapter 3')))
    const { store } = setup(12, 13)
    await store.load()

    await store.toggle('Page 12 · Chapter 3')

    expect(apiMock).toHaveBeenLastCalledWith('/api/v1/books/files/70/bookmarks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageNumber: 12, title: 'Page 12 · Chapter 3' }),
    })
    expect(store.bookmarks.value).toEqual([row(5, 12, 'Page 12 · Chapter 3')])
    expect(store.isCurrentPageBookmarked.value).toBe(true)
  })

  it('treats a spread as bookmarked when any of its pages is, and removes those bookmarks', async () => {
    apiMock.mockResolvedValueOnce(response(200, [row(4, 13), row(8, 50)])).mockResolvedValueOnce(response(204))
    const { store } = setup(12, 13)
    await store.load()

    expect(store.isCurrentPageBookmarked.value).toBe(true)
    await store.toggle('ignored')

    expect(apiMock).toHaveBeenLastCalledWith('/api/v1/books/files/70/bookmarks/4', { method: 'DELETE' })
    expect(store.bookmarks.value.map((bookmark) => bookmark.id)).toEqual([8])
    expect(store.isCurrentPageBookmarked.value).toBe(false)
  })

  it('keeps an idempotent create from duplicating the row', async () => {
    apiMock
      .mockResolvedValueOnce(response(200, []))
      .mockResolvedValueOnce(response(201, row(5, 12)))
      .mockResolvedValueOnce(response(201, row(5, 12)))
    const { store, pageRange } = setup(12, 12)
    await store.load()
    await store.toggle('Page 12')
    // Same page again from another view of the same state: the server returns the existing row.
    pageRange.value = { start: 12, end: 12 }
    store.bookmarks.value = []
    await store.toggle('Page 12')
    expect(store.bookmarks.value).toEqual([row(5, 12)])
  })

  it('drops a bookmark already deleted elsewhere (404) and reports other failures', async () => {
    apiMock
      .mockResolvedValueOnce(response(200, [row(1, 3), row(2, 4)]))
      .mockResolvedValueOnce(response(404))
      .mockResolvedValueOnce(response(500))
    const { store, onError } = setup(1, 1)
    await store.load()

    await store.remove(1)
    expect(store.bookmarks.value.map((bookmark) => bookmark.id)).toEqual([2])

    await store.remove(2)
    expect(store.bookmarks.value.map((bookmark) => bookmark.id)).toEqual([2])
    expect(onError).toHaveBeenCalledWith('remove')
  })

  it('reports a failed save without changing the list', async () => {
    apiMock.mockResolvedValueOnce(response(200, [])).mockResolvedValueOnce(response(400))
    const { store, onError } = setup()
    await store.load()

    await store.toggle('Page 12')

    expect(onError).toHaveBeenCalledWith('save')
    expect(store.bookmarks.value).toEqual([])
    expect(store.busy.value).toBe(false)
  })

  it('flags bookmarks past the end of the file as out of range', () => {
    const { store } = setup()

    expect(store.isOutOfRange(row(1, 250), 200)).toBe(true)
    expect(store.isOutOfRange(row(1, 200), 200)).toBe(false)
    expect(store.isOutOfRange(row(1, 250), 0)).toBe(false)
  })
})
