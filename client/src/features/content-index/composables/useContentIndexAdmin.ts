import { computed, onUnmounted, ref, watch } from 'vue'
import { api } from '@/lib/api'
import type { ContentIndexFileStatus, ContentIndexFilesResponse, ContentIndexStatusResponse, Library } from '@bookorbit/types'

const PAGE_SIZE = 20
const POLL_INTERVAL_MS = 5000

export function useContentIndexAdmin() {
  const libraries = ref<Library[]>([])
  const libraryId = ref<number | null>(null)
  const fileStatus = ref<Extract<ContentIndexFileStatus, 'failed' | 'unsupported'>>('failed')
  const status = ref<ContentIndexStatusResponse | null>(null)
  const files = ref<ContentIndexFilesResponse['items']>([])
  const filesTotal = ref(0)
  const filesPage = ref(1)
  const loading = ref(false)
  const filesLoading = ref(false)
  const actionBusy = ref(false)
  const retryingFileId = ref<number | null>(null)
  const error = ref<string | null>(null)
  let timer: ReturnType<typeof setInterval> | null = null

  const totalPages = computed(() => Math.max(1, Math.ceil(filesTotal.value / PAGE_SIZE)))
  const counts = computed(() => status.value?.counts ?? {})
  const progressPercent = computed(() => {
    if (typeof status.value?.progressPercent === 'number') return Math.max(0, Math.min(100, status.value.progressPercent))
    const total = Object.values(counts.value).reduce((sum, count) => sum + (count ?? 0), 0)
    if (total <= 0) return 0
    const processed = (counts.value.indexed ?? 0) + (counts.value.failed ?? 0) + (counts.value.unsupported ?? 0) + (counts.value.skipped ?? 0)
    return Math.max(0, Math.min(100, (processed / total) * 100))
  })

  function libraryQuery() {
    return libraryId.value ? `libraryId=${libraryId.value}` : ''
  }

  async function request<T>(input: string, init?: RequestInit): Promise<T> {
    const res = await api(input, init)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    if (res.status === 204) return undefined as T
    return (await res.json()) as T
  }

  async function loadLibraries() {
    libraries.value = await request<Library[]>('/api/v1/libraries')
  }

  async function loadStatus() {
    const suffix = libraryQuery()
    status.value = await request<ContentIndexStatusResponse>(`/api/v1/content-index/status${suffix ? `?${suffix}` : ''}`)
  }

  async function loadFiles(page = filesPage.value) {
    filesLoading.value = true
    try {
      const suffix = libraryQuery()
      const params = new URLSearchParams({ status: fileStatus.value, page: String(page), pageSize: String(PAGE_SIZE) })
      const data = await request<ContentIndexFilesResponse>(`/api/v1/content-index/files?${params}${suffix ? `&${suffix}` : ''}`)
      files.value = data.items
      filesTotal.value = data.total
      filesPage.value = data.page
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'load failed'
    } finally {
      filesLoading.value = false
    }
  }

  async function refresh() {
    loading.value = true
    error.value = null
    try {
      await loadStatus()
      await loadFiles(filesPage.value)
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'load failed'
    } finally {
      loading.value = false
    }
  }

  async function initialize() {
    error.value = null
    try {
      await loadLibraries()
    } catch {
      libraries.value = []
    }
    await refresh()
  }

  async function postAction(path: string) {
    actionBusy.value = true
    error.value = null
    try {
      await request(path, { method: 'POST' })
      await refresh()
      return true
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'action failed'
      return false
    } finally {
      actionBusy.value = false
    }
  }

  function startBackfill() {
    return postAction('/api/v1/content-index/backfill')
  }

  function pause() {
    return postAction('/api/v1/content-index/pause')
  }

  function resume() {
    return postAction('/api/v1/content-index/resume')
  }

  async function retryFile(bookFileId: number) {
    retryingFileId.value = bookFileId
    error.value = null
    try {
      await request(`/api/v1/content-index/files/${bookFileId}/retry`, { method: 'POST' })
      await refresh()
      return true
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'retry failed'
      return false
    } finally {
      retryingFileId.value = null
    }
  }

  async function setFeatureEnabled(enabled: boolean) {
    actionBusy.value = true
    error.value = null
    try {
      await request('/api/v1/app-settings/content_search_enabled', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: String(enabled) }),
      })
      if (status.value) status.value = { ...status.value, enabled }
      return true
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'setting failed'
      return false
    } finally {
      actionBusy.value = false
    }
  }

  function selectLibrary(value: number | null) {
    libraryId.value = value
    filesPage.value = 1
  }

  function selectFileStatus(value: 'failed' | 'unsupported') {
    fileStatus.value = value
    filesPage.value = 1
  }

  function goToFilesPage(page: number) {
    filesPage.value = Math.max(1, Math.min(page, totalPages.value))
  }

  function startPolling() {
    if (timer) return
    timer = setInterval(() => {
      void loadStatus().catch(() => undefined)
    }, POLL_INTERVAL_MS)
  }

  function stopPolling() {
    if (!timer) return
    clearInterval(timer)
    timer = null
  }

  watch([libraryId, fileStatus], () => {
    void refresh()
  })
  watch(filesPage, () => {
    void loadFiles(filesPage.value)
  })

  onUnmounted(stopPolling)

  return {
    libraries,
    libraryId,
    fileStatus,
    status,
    files,
    filesTotal,
    filesPage,
    totalPages,
    counts,
    progressPercent,
    loading,
    filesLoading,
    actionBusy,
    retryingFileId,
    error,
    initialize,
    refresh,
    startBackfill,
    pause,
    resume,
    retryFile,
    setFeatureEnabled,
    selectLibrary,
    selectFileStatus,
    goToFilesPage,
    startPolling,
    stopPolling,
  }
}
