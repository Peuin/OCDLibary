import { computed, ref, watch, type Ref } from 'vue'
import { api } from '@/lib/api'
import type { ContentSearchItem, ContentSearchMode, ContentSearchResponse } from '@bookorbit/types'

const CONTENT_SEARCH_PAGE_SIZE = 20
const CONTENT_SEARCH_DEBOUNCE_MS = 300

export function useContentSearch(query: Ref<string>, options?: { mode?: Ref<ContentSearchMode>; libraryId?: Ref<number | null> }) {
  const results = ref<ContentSearchItem[]>([])
  const totalBooks = ref(0)
  const degraded = ref(false)
  const totalIsCapped = ref(false)
  const loading = ref(false)
  const loadingMore = ref(false)
  const settled = ref(false)
  const failed = ref(false)

  let timer: ReturnType<typeof setTimeout> | null = null
  let controller: AbortController | null = null
  let generation = 0
  let activeQuery = ''
  let nextPage = 1

  const hasMore = computed(() => results.value.length < totalBooks.value)

  function requestUrl(page: number) {
    const params = new URLSearchParams({
      q: activeQuery,
      mode: options?.mode?.value ?? 'hybrid',
      page: String(page),
      pageSize: String(CONTENT_SEARCH_PAGE_SIZE),
    })
    const libraryId = options?.libraryId?.value
    if (typeof libraryId === 'number' && Number.isInteger(libraryId) && libraryId > 0) params.set('libraryId', String(libraryId))
    return `/api/v1/content-search?${params.toString()}`
  }

  async function loadPage(page: number, append: boolean, gen: number) {
    const requestController = new AbortController()
    controller = requestController
    if (append) loadingMore.value = true
    else loading.value = true

    try {
      const res = await api(requestUrl(page), { signal: requestController.signal })
      if (gen !== generation) return
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as ContentSearchResponse
      if (gen !== generation) return

      const items = data.items.map((item) => ({ ...item, hits: item.hits.slice(0, 3) }))
      results.value = append ? [...results.value, ...items] : items
      totalBooks.value = data.totalBooks
      degraded.value = data.degraded
      totalIsCapped.value = data.totalIsCapped
      nextPage = data.page + 1
      failed.value = false
    } catch {
      if (gen !== generation || requestController.signal.aborted) return
      failed.value = true
      if (!append) {
        results.value = []
        totalBooks.value = 0
        degraded.value = false
        totalIsCapped.value = false
      }
    } finally {
      if (gen === generation) {
        loading.value = false
        loadingMore.value = false
        settled.value = true
      }
    }
  }

  function reset() {
    if (timer) clearTimeout(timer)
    controller?.abort()
    generation += 1
    activeQuery = ''
    nextPage = 1
    results.value = []
    totalBooks.value = 0
    degraded.value = false
    totalIsCapped.value = false
    loading.value = false
    loadingMore.value = false
    settled.value = false
    failed.value = false
  }

  watch(
    [query, () => options?.mode?.value, () => options?.libraryId?.value],
    ([q]) => {
      if (timer) clearTimeout(timer)
      controller?.abort()
      generation += 1
      settled.value = false
      failed.value = false
      activeQuery = q.trim().normalize('NFC')
      nextPage = 1
      results.value = []
      totalBooks.value = 0
      degraded.value = false
      totalIsCapped.value = false

      if (activeQuery.length < 2) {
        loading.value = false
        loadingMore.value = false
        return
      }

      loading.value = true
      const gen = generation
      timer = setTimeout(() => {
        void loadPage(1, false, gen)
      }, CONTENT_SEARCH_DEBOUNCE_MS)
    },
    { immediate: true },
  )

  async function loadMore() {
    if (loading.value || loadingMore.value || !hasMore.value || activeQuery.length < 2) return
    await loadPage(nextPage, true, generation)
  }

  function clear() {
    reset()
  }

  return {
    results,
    totalBooks,
    degraded,
    totalIsCapped,
    loading,
    loadingMore,
    settled,
    failed,
    hasMore,
    loadMore,
    clear,
  }
}
