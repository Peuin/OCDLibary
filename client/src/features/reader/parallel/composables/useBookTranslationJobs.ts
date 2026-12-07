import { computed, onScopeDispose, ref, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { createBookTranslationJob, deleteBookTranslationJob, listBookTranslationJobs, type BookTranslationJob } from '../api/translation.api'
import { hasActiveJob } from '../lib/book-translation'

export const JOB_POLL_INTERVAL_MS = 5000

export interface BookTranslationJobsOptions {
  /** While false nothing is fetched or polled: the user may not see translations right now. */
  enabled?: MaybeRefOrGetter<boolean>
}

export function useBookTranslationJobs(bookId: MaybeRefOrGetter<number>, fileId: MaybeRefOrGetter<number>, options: BookTranslationJobsOptions = {}) {
  const isEnabled = () => toValue(options.enabled ?? true)
  const jobs = ref<BookTranslationJob[]>([])
  const loading = ref(false)
  const loadFailed = ref(false)
  const busyJobId = ref<number | null>(null)
  const creating = ref(false)
  let pollTimer: ReturnType<typeof setTimeout> | null = null
  let disposed = false
  let requestSeq = 0

  const polling = computed(() => hasActiveJob(jobs.value))

  function stopPolling() {
    if (pollTimer) clearTimeout(pollTimer)
    pollTimer = null
  }

  /** Polls only while a job is pending or processing, and stops by itself once none is. */
  function schedulePoll() {
    stopPolling()
    if (disposed || !isEnabled() || !hasActiveJob(jobs.value)) return
    pollTimer = setTimeout(() => {
      pollTimer = null
      void refresh({ quiet: true })
    }, JOB_POLL_INTERVAL_MS)
  }

  async function refresh(refreshOptions: { quiet?: boolean } = {}) {
    if (!isEnabled()) {
      stopPolling()
      jobs.value = []
      return
    }
    const seq = ++requestSeq
    if (!refreshOptions.quiet) loading.value = true
    try {
      const next = await listBookTranslationJobs(toValue(bookId), toValue(fileId))
      if (seq !== requestSeq) return
      jobs.value = next
      loadFailed.value = false
    } catch {
      if (seq !== requestSeq) return
      if (!refreshOptions.quiet) loadFailed.value = true
    } finally {
      if (seq === requestSeq) {
        loading.value = false
        schedulePoll()
      }
    }
  }

  function upsert(job: BookTranslationJob) {
    const index = jobs.value.findIndex((entry) => entry.id === job.id)
    if (index === -1) jobs.value = [...jobs.value, job]
    else jobs.value = jobs.value.map((entry) => (entry.id === job.id ? job : entry))
  }

  async function create(targetLang: string): Promise<BookTranslationJob> {
    creating.value = true
    try {
      const job = await createBookTranslationJob(toValue(bookId), toValue(fileId), targetLang)
      upsert(job)
      schedulePoll()
      return job
    } finally {
      creating.value = false
    }
  }

  /** Cancels a running job or deletes a finished one; the server decides which from its status. */
  async function remove(job: BookTranslationJob) {
    busyJobId.value = job.id
    try {
      await deleteBookTranslationJob(toValue(bookId), toValue(fileId), job.id)
      await refresh({ quiet: true })
    } finally {
      busyJobId.value = null
    }
  }

  watch(
    () => [toValue(bookId), toValue(fileId)],
    () => {
      stopPolling()
      jobs.value = []
      void refresh()
    },
  )

  watch(isEnabled, (enabled) => {
    if (!enabled) {
      stopPolling()
      jobs.value = []
    }
  })

  onScopeDispose(() => {
    disposed = true
    stopPolling()
  })

  return { jobs, loading, loadFailed, busyJobId, creating, polling, refresh, create, remove, stopPolling }
}
