import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import * as translationApi from '../../api/translation.api'
import type { BookTranslationJob } from '../../api/translation.api'
import { JOB_POLL_INTERVAL_MS, useBookTranslationJobs } from '../useBookTranslationJobs'

function job(overrides: Partial<BookTranslationJob> = {}): BookTranslationJob {
  return {
    id: 1,
    bookFileId: 12,
    targetLang: 'vi',
    providerId: 1,
    status: 'processing',
    totalSegments: 100,
    doneSegments: 10,
    errorCode: null,
    lastError: null,
    sizeBytes: null,
    origin: 'manual',
    updatedAt: '2026-12-07T00:00:00Z',
    stale: false,
    ...overrides,
  }
}

describe('useBookTranslationJobs', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('polls every 5 seconds while a job is active and stops once none is', async () => {
    const list = vi
      .spyOn(translationApi, 'listBookTranslationJobs')
      .mockResolvedValueOnce([job()])
      .mockResolvedValueOnce([job({ doneSegments: 60 })])
      .mockResolvedValueOnce([job({ status: 'ready', doneSegments: 100 })])
    const scope = effectScope()
    const jobs = scope.run(() => useBookTranslationJobs(3, 12))!

    await jobs.refresh()
    expect(list).toHaveBeenCalledTimes(1)
    expect(jobs.polling.value).toBe(true)

    await vi.advanceTimersByTimeAsync(JOB_POLL_INTERVAL_MS)
    expect(list).toHaveBeenCalledTimes(2)
    expect(jobs.jobs.value[0]!.doneSegments).toBe(60)

    await vi.advanceTimersByTimeAsync(JOB_POLL_INTERVAL_MS)
    expect(list).toHaveBeenCalledTimes(3)
    expect(jobs.polling.value).toBe(false)

    await vi.advanceTimersByTimeAsync(JOB_POLL_INTERVAL_MS * 3)
    expect(list).toHaveBeenCalledTimes(3)
    scope.stop()
  })

  it('does not poll when no job is active', async () => {
    const list = vi.spyOn(translationApi, 'listBookTranslationJobs').mockResolvedValue([job({ status: 'ready' })])
    const scope = effectScope()
    const jobs = scope.run(() => useBookTranslationJobs(3, 12))!

    await jobs.refresh()
    await vi.advanceTimersByTimeAsync(JOB_POLL_INTERVAL_MS * 2)
    expect(list).toHaveBeenCalledTimes(1)
    scope.stop()
  })

  it('starts polling after creating a job', async () => {
    vi.spyOn(translationApi, 'createBookTranslationJob').mockResolvedValue(job({ status: 'pending', totalSegments: null, doneSegments: 0 }))
    const list = vi.spyOn(translationApi, 'listBookTranslationJobs').mockResolvedValue([job({ status: 'ready' })])
    const scope = effectScope()
    const jobs = scope.run(() => useBookTranslationJobs(3, 12))!

    await jobs.create('vi')
    expect(translationApi.createBookTranslationJob).toHaveBeenCalledWith(3, 12, 'vi')
    expect(jobs.jobs.value).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(JOB_POLL_INTERVAL_MS)
    expect(list).toHaveBeenCalledTimes(1)
    scope.stop()
  })

  it('stops polling when the scope is disposed', async () => {
    const list = vi.spyOn(translationApi, 'listBookTranslationJobs').mockResolvedValue([job()])
    const scope = effectScope()
    const jobs = scope.run(() => useBookTranslationJobs(3, 12))!
    await jobs.refresh()
    scope.stop()

    await vi.advanceTimersByTimeAsync(JOB_POLL_INTERVAL_MS * 2)
    expect(list).toHaveBeenCalledTimes(1)
  })

  it('deletes a job and reloads the list', async () => {
    vi.spyOn(translationApi, 'deleteBookTranslationJob').mockResolvedValue()
    vi.spyOn(translationApi, 'listBookTranslationJobs').mockResolvedValue([])
    const scope = effectScope()
    const jobs = scope.run(() => useBookTranslationJobs(3, 12))!

    await jobs.remove(job({ id: 7 }))

    expect(translationApi.deleteBookTranslationJob).toHaveBeenCalledWith(3, 12, 7)
    expect(jobs.jobs.value).toEqual([])
    expect(jobs.busyJobId.value).toBeNull()
    scope.stop()
  })

  it('fetches and polls nothing while disabled, and drops jobs when it becomes disabled', async () => {
    const list = vi.spyOn(translationApi, 'listBookTranslationJobs').mockResolvedValue([job()])
    const enabled = ref(false)
    const scope = effectScope()
    const jobs = scope.run(() => useBookTranslationJobs(3, 12, { enabled }))!

    await jobs.refresh()
    expect(list).not.toHaveBeenCalled()

    enabled.value = true
    await jobs.refresh()
    expect(jobs.jobs.value).toHaveLength(1)

    enabled.value = false
    await vi.advanceTimersByTimeAsync(JOB_POLL_INTERVAL_MS * 2)
    expect(list).toHaveBeenCalledTimes(1)
    expect(jobs.jobs.value).toEqual([])
    scope.stop()
  })
})
