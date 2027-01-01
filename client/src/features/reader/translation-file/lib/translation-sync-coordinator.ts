import type { TranslationFileFormat } from '../api/translation-files.types'
import {
  buildChapterMapping,
  epubOffsetAt,
  fractionToPage,
  mapEpubFraction,
  mapPdfPage,
  pageToFraction,
  pdfOffsetAt,
  syncPairKind,
  type ChapterMapping,
  type PdfSyncMode,
  type SyncPairKind,
} from './translation-sync'

/** Where a view is. EPUB views report a fraction; PDF views report a page and their page count. */
export interface SyncLocator {
  fraction?: number | null
  page?: number | null
  total?: number | null
}

export type SecondaryTarget = { kind: 'fraction'; fraction: number } | { kind: 'page'; page: number }

export interface AlignmentState {
  locked: boolean
  /** Fraction delta for EPUB targets, whole pages for PDF targets. */
  offset: number
  pdfMode: PdfSyncMode
}

export interface SyncCoordinatorOptions {
  originalFormat: TranslationFileFormat
  translationFormat: TranslationFileFormat
  seek: (target: SecondaryTarget) => unknown
  /** Saved alignment for this pair, if any. */
  initial?: Partial<AlignmentState> | null
  onStateChange?: (state: AlignmentState) => void
  debounceMs?: number
  settleMs?: number
}

export const SYNC_DEBOUNCE_MS = 150
export const SYNC_SETTLE_MS = 400
/** A secondary report this close to the last target is our own seek echoing back. */
const FRACTION_ECHO_TOLERANCE = 0.02

export function createTranslationSyncCoordinator(options: SyncCoordinatorOptions) {
  const kind: SyncPairKind = syncPairKind(options.originalFormat, options.translationFormat)
  const debounceMs = options.debounceMs ?? SYNC_DEBOUNCE_MS
  const settleMs = options.settleMs ?? SYNC_SETTLE_MS
  const hasSavedLock = typeof options.initial?.locked === 'boolean'

  const state: AlignmentState = {
    locked: kind === 'cross' ? false : (options.initial?.locked ?? kind === 'pdf-pdf'),
    offset: Number.isFinite(options.initial?.offset) ? (options.initial?.offset as number) : 0,
    pdfMode: options.initial?.pdfMode === 'ratio' ? 'ratio' : 'page',
  }

  let mapping: ChapterMapping = buildChapterMapping([], [])
  let originalTotal = 0
  let translationTotal = 0
  let lastPrimary: SyncLocator | null = null
  let lastSecondary: SyncLocator | null = null
  let lastTarget: SecondaryTarget | null = null
  let generation = 0
  let programmaticGeneration = 0
  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  let settleTimer: ReturnType<typeof setTimeout> | null = null
  let disposed = false

  function emitState() {
    options.onStateChange?.({ ...state })
  }

  function primaryFraction(loc: SyncLocator | null): number | null {
    if (!loc) return null
    if (typeof loc.fraction === 'number' && Number.isFinite(loc.fraction)) return loc.fraction
    if (typeof loc.page === 'number') return pageToFraction(loc.page, loc.total ?? originalTotal)
    return null
  }

  /** Where the translation should be for a given original position, or null when unknown. */
  function targetFor(loc: SyncLocator | null): SecondaryTarget | null {
    if (!loc) return null
    if (kind === 'epub-epub') {
      const fraction = primaryFraction(loc)
      return fraction === null ? null : { kind: 'fraction', fraction: mapEpubFraction(mapping, fraction, state.offset) }
    }
    if (kind === 'pdf-pdf') {
      if (typeof loc.page !== 'number' || translationTotal < 1) return null
      return { kind: 'page', page: mapPdfPage(loc.page, loc.total ?? originalTotal, translationTotal, state.pdfMode, state.offset) }
    }
    const fraction = primaryFraction(loc)
    if (fraction === null) return null
    if (options.translationFormat === 'pdf') return translationTotal >= 1 ? { kind: 'page', page: fractionToPage(fraction, translationTotal) } : null
    return { kind: 'fraction', fraction }
  }

  function sameTarget(a: SecondaryTarget | null, b: SecondaryTarget | null): boolean {
    if (!a || !b || a.kind !== b.kind) return false
    if (a.kind === 'page' && b.kind === 'page') return a.page === b.page
    return Math.abs((a as { fraction: number }).fraction - (b as { fraction: number }).fraction) < 1e-4
  }

  function isEcho(loc: SyncLocator): boolean {
    if (!lastTarget) return false
    if (lastTarget.kind === 'page') return loc.page === lastTarget.page
    return typeof loc.fraction === 'number' && Math.abs(loc.fraction - lastTarget.fraction) <= FRACTION_ECHO_TOLERANCE
  }

  function clearDebounce() {
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = null
  }

  async function seekTo(target: SecondaryTarget, force = false) {
    if (disposed) return
    if (!force && sameTarget(target, lastTarget)) return
    const current = ++generation
    programmaticGeneration = current
    lastTarget = target
    if (settleTimer) clearTimeout(settleTimer)
    settleTimer = null
    try {
      await options.seek(target)
    } catch {
      // The next relocation tries again.
    }
    // An older seek finishing late must not end the guard of a newer one.
    if (current !== generation || disposed) return
    settleTimer = setTimeout(() => {
      settleTimer = null
      if (current === generation) programmaticGeneration = 0
    }, settleMs)
  }

  function syncNow(force = false) {
    clearDebounce()
    if (!state.locked || kind === 'cross') return
    const target = targetFor(lastPrimary)
    if (target) void seekTo(target, force)
  }

  function onPrimary(loc: SyncLocator | null | undefined, opts: { immediate?: boolean } = {}) {
    if (!loc || disposed) return
    lastPrimary = { ...loc }
    if (typeof loc.total === 'number' && loc.total > 0) originalTotal = loc.total
    if (!state.locked || kind === 'cross') return
    if (opts.immediate) {
      syncNow()
      return
    }
    clearDebounce()
    // Keep only the last position of a burst: scrolling fires many relocations.
    debounceTimer = setTimeout(() => {
      debounceTimer = null
      syncNow()
    }, debounceMs)
  }

  /** The translation view moved. Moves we did not cause unlock the pair. */
  function onSecondary(loc: SyncLocator | null | undefined) {
    if (!loc || disposed) return
    lastSecondary = { ...loc }
    if (typeof loc.total === 'number' && loc.total > 0) translationTotal = loc.total
    // Before our first seek, a report is the view settling where it opened, not the reader moving.
    if (lastTarget === null) {
      if (state.locked) syncNow(true)
      return
    }
    if (programmaticGeneration !== 0 || isEcho(loc)) return
    if (state.locked) {
      state.locked = false
      clearDebounce()
      emitState()
    }
  }

  function setLocked(next: boolean) {
    if (kind === 'cross') return
    if (state.locked === next) return
    state.locked = next
    emitState()
    if (next) syncNow(true)
    else clearDebounce()
  }

  /** Takes the pair on screen as the reference point, then locks. */
  function alignHere() {
    if (kind === 'cross' || !lastPrimary || !lastSecondary) return false
    if (kind === 'epub-epub') {
      const x = primaryFraction(lastPrimary)
      const y = lastSecondary.fraction
      if (x === null || typeof y !== 'number') return false
      state.offset = epubOffsetAt(mapping, x, y)
    } else {
      if (typeof lastPrimary.page !== 'number' || typeof lastSecondary.page !== 'number') return false
      state.offset = pdfOffsetAt(lastPrimary.page, lastSecondary.page, lastPrimary.total ?? originalTotal, translationTotal, state.pdfMode)
    }
    state.locked = true
    lastTarget = targetFor(lastPrimary)
    emitState()
    return true
  }

  function reset() {
    state.offset = 0
    emitState()
    syncNow(true)
  }

  function nudge(delta: number) {
    if (kind !== 'pdf-pdf') return
    state.offset += Math.round(delta)
    state.locked = true
    emitState()
    syncNow(true)
  }

  function setPdfMode(mode: PdfSyncMode) {
    if (kind !== 'pdf-pdf' || state.pdfMode === mode) return
    state.pdfMode = mode
    state.offset = 0
    emitState()
    syncNow(true)
  }

  function setMapping(next: ChapterMapping) {
    mapping = next
    // Lock on our own only when the mapping is trustworthy and the reader has not chosen already.
    if (kind === 'epub-epub' && !hasSavedLock && !next.estimated && !state.locked) {
      state.locked = true
      emitState()
    }
    syncNow(true)
  }

  function setTranslationTotal(total: number) {
    if (total > 0) translationTotal = total
  }

  function setOriginalTotal(total: number) {
    if (total > 0) originalTotal = total
  }

  /** Cross-format one-shot jump; also usable for same-format pairs while unlocked. */
  function goToSamePercent(): boolean {
    const fraction = primaryFraction(lastPrimary)
    if (fraction === null) return false
    const target: SecondaryTarget =
      options.translationFormat === 'pdf'
        ? { kind: 'page', page: fractionToPage(fraction, Math.max(1, translationTotal)) }
        : { kind: 'fraction', fraction }
    void seekTo(target, true)
    return true
  }

  /** Re-applies the current position after a resize or reflow. */
  function realign() {
    syncNow(true)
  }

  function dispose() {
    disposed = true
    clearDebounce()
    if (settleTimer) clearTimeout(settleTimer)
    settleTimer = null
  }

  return {
    kind,
    get state(): AlignmentState {
      return { ...state }
    },
    get mapping(): ChapterMapping {
      return mapping
    },
    targetFor,
    onPrimary,
    onSecondary,
    setLocked,
    alignHere,
    reset,
    nudge,
    setPdfMode,
    setMapping,
    setOriginalTotal,
    setTranslationTotal,
    goToSamePercent,
    realign,
    dispose,
  }
}

export type TranslationSyncCoordinator = ReturnType<typeof createTranslationSyncCoordinator>
