import { computed, ref, shallowRef, type Ref } from 'vue'
import { api } from '@/lib/api'

type ReadonlyRef<T> = Readonly<Ref<T>>

/** A personal page bookmark on one PDF file (`/api/v1/books/files/:fileId/bookmarks`). */
export interface PdfPageBookmark {
  id: number
  bookId: number
  bookFileId: number
  pageNumber: number
  title: string
  createdAt: string
}

export type PdfBookmarksStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface UsePdfBookmarksOptions {
  fileId: () => number
  /** Pages currently on screen; a spread is bookmarked when any of its pages is. */
  pageRange: ReadonlyRef<{ start: number; end: number }>
  onError?: (kind: 'load' | 'save' | 'remove') => void
}

function bookmarksUrl(fileId: number) {
  return `/api/v1/books/files/${fileId}/bookmarks`
}

function isPageBookmark(value: unknown): value is PdfPageBookmark {
  if (!value || typeof value !== 'object') return false
  const row = value as Record<string, unknown>
  return typeof row.id === 'number' && typeof row.pageNumber === 'number' && row.pageNumber >= 1
}

function sortBookmarks(items: PdfPageBookmark[]) {
  return [...items].sort((a, b) => a.pageNumber - b.pageNumber || a.id - b.id)
}

export function usePdfBookmarks({ fileId, pageRange, onError }: UsePdfBookmarksOptions) {
  const bookmarks = ref<PdfPageBookmark[]>([])
  const status = shallowRef<PdfBookmarksStatus>('idle')
  const busy = shallowRef(false)
  let loadSequence = 0

  /** The header button only exists once the list is known; a failed load shows no fake toggle. */
  const available = computed(() => status.value === 'ready')

  const bookmarksInRange = computed(() => {
    const { start, end } = pageRange.value
    if (start < 1) return []
    return bookmarks.value.filter((bookmark) => bookmark.pageNumber >= start && bookmark.pageNumber <= Math.max(start, end))
  })

  const isCurrentPageBookmarked = computed(() => bookmarksInRange.value.length > 0)

  async function load() {
    const sequence = ++loadSequence
    status.value = 'loading'
    try {
      const res = await api(bookmarksUrl(fileId()))
      if (sequence !== loadSequence) return
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const body: unknown = await res.json()
      if (sequence !== loadSequence) return
      bookmarks.value = sortBookmarks(Array.isArray(body) ? body.filter(isPageBookmark) : [])
      status.value = 'ready'
    } catch {
      if (sequence !== loadSequence) return
      bookmarks.value = []
      status.value = 'error'
      onError?.('load')
    }
  }

  async function add(pageNumber: number, title: string) {
    const res = await api(bookmarksUrl(fileId()), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageNumber, title }),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const created: unknown = await res.json()
    if (!isPageBookmark(created)) throw new Error('Unexpected bookmark response')
    // The server is idempotent per page, so a repeated POST returns the row we may already hold.
    bookmarks.value = sortBookmarks([...bookmarks.value.filter((bookmark) => bookmark.id !== created.id), created])
  }

  async function remove(bookmarkId: number) {
    if (busy.value) return
    busy.value = true
    try {
      await deleteOne(bookmarkId)
    } catch {
      onError?.('remove')
    } finally {
      busy.value = false
    }
  }

  async function deleteOne(bookmarkId: number) {
    const res = await api(`${bookmarksUrl(fileId())}/${bookmarkId}`, { method: 'DELETE' })
    // Already gone on the server: the list was stale, so drop it locally as well.
    if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`)
    bookmarks.value = bookmarks.value.filter((bookmark) => bookmark.id !== bookmarkId)
  }

  /**
   * Bookmarks the first page on screen, or removes every bookmark in the visible range.
   * `title` is computed by the caller for that first page.
   */
  async function toggle(title: string) {
    if (!available.value || busy.value) return
    const { start } = pageRange.value
    if (start < 1) return
    busy.value = true
    const existing = bookmarksInRange.value
    try {
      if (existing.length > 0) {
        for (const bookmark of existing) await deleteOne(bookmark.id)
      } else {
        await add(start, title)
      }
    } catch {
      onError?.(existing.length > 0 ? 'remove' : 'save')
    } finally {
      busy.value = false
    }
  }

  function isOutOfRange(bookmark: PdfPageBookmark, totalPages: number) {
    return totalPages > 0 && bookmark.pageNumber > totalPages
  }

  return { bookmarks, status, available, busy, isCurrentPageBookmarked, load, toggle, remove, isOutOfRange }
}
