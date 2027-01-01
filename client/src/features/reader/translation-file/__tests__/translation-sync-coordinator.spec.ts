import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTranslationSyncCoordinator, SYNC_DEBOUNCE_MS, SYNC_SETTLE_MS, type SecondaryTarget } from '../lib/translation-sync-coordinator'
import { buildChapterMapping } from '../lib/translation-sync'
import { alignmentStorageKey, clearAlignment, loadAlignment, saveAlignment, type AlignmentKey } from '../lib/alignment-storage'

async function flushMicrotasks() {
  for (let index = 0; index < 6; index++) await Promise.resolve()
}

describe('translation sync coordinator', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('PDF + PDF: follows the original with the last page of a burst only', () => {
    const seek = vi.fn<(target: SecondaryTarget) => void>()
    const sync = createTranslationSyncCoordinator({ originalFormat: 'pdf', translationFormat: 'pdf', seek })
    sync.setTranslationTotal(120)
    expect(sync.state.locked).toBe(true)

    sync.onPrimary({ page: 3, total: 100 })
    sync.onPrimary({ page: 4, total: 100 })
    sync.onPrimary({ page: 5, total: 100 })
    expect(seek).not.toHaveBeenCalled()
    vi.advanceTimersByTime(SYNC_DEBOUNCE_MS)
    expect(seek).toHaveBeenCalledTimes(1)
    expect(seek).toHaveBeenLastCalledWith({ kind: 'page', page: 5 })
  })

  it('syncs a TOC jump immediately', () => {
    const seek = vi.fn<(target: SecondaryTarget) => void>()
    const sync = createTranslationSyncCoordinator({ originalFormat: 'pdf', translationFormat: 'pdf', seek })
    sync.setTranslationTotal(50)
    sync.onPrimary({ page: 12, total: 50 }, { immediate: true })
    expect(seek).toHaveBeenCalledWith({ kind: 'page', page: 12 })
  })

  it('"Căn tại đây" with a negative offset, then ±1 nudges', async () => {
    const seek = vi.fn<(target: SecondaryTarget) => void>()
    const sync = createTranslationSyncCoordinator({ originalFormat: 'pdf', translationFormat: 'pdf', seek })
    sync.setTranslationTotal(200)
    sync.onPrimary({ page: 10, total: 210 }, { immediate: true })
    await flushMicrotasks()
    vi.advanceTimersByTime(SYNC_SETTLE_MS)
    // The reader pages the translation back by hand: that unlocks.
    sync.onSecondary({ page: 7, total: 200 })
    expect(sync.state.locked).toBe(false)

    expect(sync.alignHere()).toBe(true)
    expect(sync.state).toMatchObject({ locked: true, offset: -3 })
    sync.onPrimary({ page: 40, total: 210 }, { immediate: true })
    expect(seek).toHaveBeenLastCalledWith({ kind: 'page', page: 37 })

    sync.nudge(1)
    expect(sync.state.offset).toBe(-2)
    expect(seek).toHaveBeenLastCalledWith({ kind: 'page', page: 38 })

    sync.reset()
    expect(sync.state.offset).toBe(0)
    expect(seek).toHaveBeenLastCalledWith({ kind: 'page', page: 40 })
  })

  it('percentage mode for very different page counts', () => {
    const seek = vi.fn<(target: SecondaryTarget) => void>()
    const sync = createTranslationSyncCoordinator({ originalFormat: 'pdf', translationFormat: 'pdf', seek })
    sync.setTranslationTotal(201)
    sync.onPrimary({ page: 51, total: 101 }, { immediate: true })
    sync.setPdfMode('ratio')
    expect(seek).toHaveBeenLastCalledWith({ kind: 'page', page: 101 })
  })

  it('an echo of our own seek never unlocks, a late one included', async () => {
    let finishSeek!: () => void
    const seek = vi.fn<(target: SecondaryTarget) => Promise<void>>(
      () =>
        new Promise<void>((resolve) => {
          finishSeek = resolve
        }),
    )
    const sync = createTranslationSyncCoordinator({ originalFormat: 'pdf', translationFormat: 'pdf', seek })
    sync.setTranslationTotal(100)
    sync.onPrimary({ page: 30, total: 100 }, { immediate: true })

    // Intermediate pages while the viewer scrolls to 30 are still our own move.
    sync.onSecondary({ page: 12, total: 100 })
    finishSeek()
    await flushMicrotasks()
    sync.onSecondary({ page: 29, total: 100 })
    expect(sync.state.locked).toBe(true)

    // Long after the guard has ended, the landing page still reads as our target.
    vi.advanceTimersByTime(SYNC_SETTLE_MS * 5)
    sync.onSecondary({ page: 30, total: 100 })
    expect(sync.state.locked).toBe(true)

    // A different page after the guard is the reader's own move.
    sync.onSecondary({ page: 45, total: 100 })
    expect(sync.state.locked).toBe(false)
  })

  it('an older seek resolving late does not end the guard of a newer one', async () => {
    const resolvers: (() => void)[] = []
    const seek = vi.fn<(target: SecondaryTarget) => Promise<void>>(
      () =>
        new Promise<void>((resolve) => {
          resolvers.push(resolve)
        }),
    )
    const sync = createTranslationSyncCoordinator({ originalFormat: 'pdf', translationFormat: 'pdf', seek })
    sync.setTranslationTotal(100)
    sync.onPrimary({ page: 10, total: 100 }, { immediate: true })
    sync.onPrimary({ page: 20, total: 100 }, { immediate: true })
    resolvers[0]!()
    await flushMicrotasks()
    vi.advanceTimersByTime(SYNC_SETTLE_MS * 2)
    // Second seek is still running: a passing page is not a manual move.
    sync.onSecondary({ page: 15, total: 100 })
    expect(sync.state.locked).toBe(true)
  })

  it('ignores relocations once disposed', () => {
    const seek = vi.fn<(target: SecondaryTarget) => void>()
    const sync = createTranslationSyncCoordinator({ originalFormat: 'pdf', translationFormat: 'pdf', seek })
    sync.setTranslationTotal(10)
    sync.onPrimary({ page: 2, total: 10 })
    sync.dispose()
    vi.advanceTimersByTime(SYNC_DEBOUNCE_MS * 2)
    expect(seek).not.toHaveBeenCalled()
  })

  it('EPUB + EPUB: locks by itself only once a reliable mapping exists', () => {
    const seek = vi.fn<(target: SecondaryTarget) => void>()
    const sync = createTranslationSyncCoordinator({ originalFormat: 'epub', translationFormat: 'epub', seek })
    expect(sync.state.locked).toBe(false)
    sync.onPrimary({ fraction: 0.45 })
    sync.setMapping(buildChapterMapping([{ label: '1', level: 0, fraction: 0.3 }], [{ label: '1', level: 0, fraction: 0.4 }]))
    expect(sync.state.locked).toBe(true)
    const target = seek.mock.calls.at(-1)?.[0]
    expect(target?.kind).toBe('fraction')
    expect(target && target.kind === 'fraction' ? target.fraction : 0).toBeCloseTo(0.4 + (0.15 * 0.6) / 0.7, 5)
  })

  it('EPUB + EPUB: an estimated mapping stays unlocked until the reader asks', () => {
    const seek = vi.fn<(target: SecondaryTarget) => void>()
    const sync = createTranslationSyncCoordinator({ originalFormat: 'epub', translationFormat: 'epub', seek })
    sync.setMapping(buildChapterMapping([], []))
    expect(sync.state.locked).toBe(false)
    sync.onPrimary({ fraction: 0.2 })
    sync.setLocked(true)
    expect(seek).toHaveBeenLastCalledWith({ kind: 'fraction', fraction: 0.2 })
  })

  it('EPUB + EPUB: "Căn tại đây" offset and "Đặt lại"', () => {
    const seek = vi.fn<(target: SecondaryTarget) => void>()
    const sync = createTranslationSyncCoordinator({ originalFormat: 'epub', translationFormat: 'epub', seek })
    sync.onPrimary({ fraction: 0.5 })
    sync.onSecondary({ fraction: 0.55 })
    sync.alignHere()
    expect(sync.state.offset).toBeCloseTo(0.05, 5)
    sync.onPrimary({ fraction: 0.7 }, { immediate: true })
    const last = seek.mock.calls.at(-1)?.[0]
    expect(last && last.kind === 'fraction' ? last.fraction : 0).toBeCloseTo(0.75, 5)
    sync.reset()
    expect(seek).toHaveBeenLastCalledWith({ kind: 'fraction', fraction: 0.7 })
  })

  it.each([
    ['epub', 'pdf', { fraction: 0.5 }, { kind: 'page', page: 6 }],
    ['pdf', 'epub', { page: 6, total: 11 }, { kind: 'fraction', fraction: 0.5 }],
  ] as const)('cross %s → %s: reads independently and jumps once on "Đến cùng %%"', (originalFormat, translationFormat, primary, expected) => {
    const seek = vi.fn<(target: SecondaryTarget) => void>()
    const sync = createTranslationSyncCoordinator({ originalFormat, translationFormat, seek })
    sync.setTranslationTotal(11)
    expect(sync.state.locked).toBe(false)
    sync.setLocked(true)
    expect(sync.state.locked).toBe(false)

    sync.onPrimary(primary, { immediate: true })
    vi.advanceTimersByTime(SYNC_DEBOUNCE_MS)
    expect(seek).not.toHaveBeenCalled()
    expect(sync.goToSamePercent()).toBe(true)
    expect(seek).toHaveBeenCalledWith(expected)
  })

  it('cannot jump without a known original position', () => {
    const sync = createTranslationSyncCoordinator({ originalFormat: 'epub', translationFormat: 'pdf', seek: vi.fn<() => void>() })
    expect(sync.goToSamePercent()).toBe(false)
  })

  it('restores the saved alignment and reports every change', () => {
    const onStateChange = vi.fn<(state: unknown) => void>()
    const sync = createTranslationSyncCoordinator({
      originalFormat: 'pdf',
      translationFormat: 'pdf',
      seek: vi.fn<() => void>(),
      initial: { locked: false, offset: -2, pdfMode: 'ratio' },
      onStateChange,
    })
    expect(sync.state).toEqual({ locked: false, offset: -2, pdfMode: 'ratio' })
    sync.setLocked(true)
    expect(onStateChange).toHaveBeenLastCalledWith({ locked: true, offset: -2, pdfMode: 'ratio' })
  })
})

describe('alignment storage (per session)', () => {
  const key: AlignmentKey = { userId: 4, bookId: 8, sourceFileId: 21, sourceVersion: 1000, attachmentId: 'a-1', attachmentVersion: '5-x' }

  beforeEach(() => sessionStorage.clear())

  it('round-trips through sessionStorage only', () => {
    saveAlignment(key, { locked: true, offset: 3, pdfMode: 'page' })
    expect(loadAlignment(key)).toEqual({ locked: true, offset: 3, pdfMode: 'page' })
    expect(localStorage.length).toBe(0)
    clearAlignment(key)
    expect(loadAlignment(key)).toBeNull()
  })

  it('keys by user, source version and attachment so nothing leaks between pairs', () => {
    saveAlignment(key, { locked: true, offset: 3, pdfMode: 'page' })
    expect(loadAlignment({ ...key, userId: 5 })).toBeNull()
    expect(loadAlignment({ ...key, sourceVersion: 1001 })).toBeNull()
    expect(loadAlignment({ ...key, attachmentId: 'a-2' })).toBeNull()
    expect(alignmentStorageKey(key)).not.toBe(alignmentStorageKey({ ...key, attachmentVersion: '6-x' }))
  })

  it('drops malformed values', () => {
    sessionStorage.setItem(alignmentStorageKey(key), '{"locked":"yes","offset":"NaN","pdfMode":"weird"}')
    expect(loadAlignment(key)).toEqual({})
    sessionStorage.setItem(alignmentStorageKey(key), 'not json')
    expect(loadAlignment(key)).toBeNull()
  })
})
