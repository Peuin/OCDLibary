import type { ParallelLayout } from '../api/translation.api'
import { isNodeInTranslation } from './segment-extractor'

export type ParallelSide = 'primary' | 'secondary'

/**
 * A reading position shared by both panes. The book fraction is preferred: translation changes the
 * text length so a translated section has more pages than the original, and a CFI into one page may
 * resolve past the end of the other. The fraction keeps the panes at the same proportional point,
 * so each page turn advances both views even though their page counts differ.
 */
export interface ParallelPosition {
  /** Book-level fraction at the start of the visible page; identical for both views of one file. */
  fraction?: number
  /** Fallback anchor for relocations that carry no fraction, e.g. fixed-layout books. */
  cfi?: string | null
}

export function relocateFraction(detail: { location?: { current: number; total: number } | null }): number | undefined {
  const { current, total } = detail.location ?? {}
  if (typeof current !== 'number' || typeof total !== 'number' || total <= 0) return undefined
  return current / total
}

export interface PositionView {
  goToFraction?: (fraction: number) => unknown
  goTo?: (target: string | number) => unknown
  next?: () => unknown
  prev?: () => unknown
  lastLocation?: { location?: { current: number; total: number } | null } | null
}

function pageStartFraction(view: PositionView): number | null {
  const loc = view.lastLocation?.location
  return loc && loc.total > 0 ? loc.current / loc.total : null
}

/**
 * Drives a view to a position. When the translation runs longer than the original, a page turn can
 * land inside the page the view is already showing, leaving it visually still while the other side
 * flipped; in that case it is nudged one page in the same direction so every flip turns both sides.
 */
export async function driveViewToPosition(view: PositionView | null | undefined, pos: ParallelPosition): Promise<void> {
  if (!view) return
  if (pos.fraction !== undefined && view.goToFraction) {
    const before = pageStartFraction(view)
    await view.goToFraction(pos.fraction)
    if (before !== null && pageStartFraction(view) === before) {
      if (pos.fraction > before) await view.next?.()
      else if (pos.fraction < before) await view.prev?.()
    }
    return
  }
  if (pos.cfi) await view.goTo?.(pos.cfi)
}

export interface ParallelSyncOptions {
  goPrimary: (pos: ParallelPosition) => unknown
  goSecondary: (pos: ParallelPosition) => unknown
  isEnabled: () => boolean
  /** Whether paging the translation also moves the original. */
  isTwoWay: () => boolean
  /** How long relocations from the side being driven are ignored after its navigation settles. */
  settleMs?: number
}

/**
 * Keeps two foliate views on the same position. Driving one view makes it emit its own relocate
 * events, which would drive the other view back and loop forever, so relocations from the side
 * currently being driven are ignored until it settles.
 */
export function createParallelSync(options: ParallelSyncOptions) {
  const settleMs = options.settleMs ?? 400
  let syncing: ParallelSide | null = null
  let settleTimer: ReturnType<typeof setTimeout> | null = null
  let lastPrimaryPos: ParallelPosition | null = null

  async function drive(side: ParallelSide, pos: ParallelPosition) {
    syncing = side
    if (settleTimer) clearTimeout(settleTimer)
    settleTimer = null
    try {
      await (side === 'secondary' ? options.goSecondary(pos) : options.goPrimary(pos))
    } catch {
      // A position the other view cannot resolve leaves it where it was; the next page turn retries.
    } finally {
      settleTimer = setTimeout(() => {
        if (syncing === side) syncing = null
        settleTimer = null
      }, settleMs)
    }
  }

  function hasTarget(pos: ParallelPosition | null | undefined): pos is ParallelPosition {
    return !!pos && (Number.isFinite(pos.fraction) || !!pos.cfi)
  }

  function onPrimaryRelocate(pos: ParallelPosition | null | undefined) {
    if (!hasTarget(pos)) return
    if (syncing === 'primary') return
    lastPrimaryPos = pos
    if (!options.isEnabled()) return
    void drive('secondary', pos)
  }

  function onSecondaryRelocate(pos: ParallelPosition | null | undefined) {
    if (!hasTarget(pos) || syncing === 'secondary') return
    if (!options.isEnabled() || !options.isTwoWay()) return
    void drive('primary', pos)
  }

  /** Moves the translation to wherever the original is, for example when the pane first appears. */
  function alignSecondary() {
    if (lastPrimaryPos && options.isEnabled()) void drive('secondary', lastPrimaryPos)
  }

  function dispose() {
    if (settleTimer) clearTimeout(settleTimer)
    settleTimer = null
    syncing = null
  }

  return {
    onPrimaryRelocate,
    onSecondaryRelocate,
    alignSecondary,
    dispose,
    getLastPrimaryPos: () => lastPrimaryPos,
    isSyncing: () => syncing,
  }
}

/** Phones have no room for two columns, so the split layout falls back to tabs there. */
export function resolveEffectiveLayout(layout: ParallelLayout, isDesktop: boolean): ParallelLayout {
  if (!isDesktop && layout === 'split') return 'tabs'
  return layout
}

export const MIN_SPLIT_RATIO = 0.25
export const MAX_SPLIT_RATIO = 0.75

export function clampSplitRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return 0.5
  return Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, ratio))
}

export interface ProgressRelocate {
  cfi?: string | null
  range?: Range | null
}

/**
 * In interleaved mode a page can begin inside an inserted translation, whose CFI does not exist in
 * the book without it. Such a position keeps the last CFI that pointed into original text instead.
 */
export function createInterleavedProgressGuard() {
  let lastOriginalCfi: string | null = null

  function resolve<T extends ProgressRelocate>(detail: T, interleaved: boolean): T {
    if (!interleaved || !isNodeInTranslation(detail.range?.startContainer)) {
      if (detail.cfi) lastOriginalCfi = detail.cfi
      return detail
    }
    return { ...detail, cfi: lastOriginalCfi }
  }

  return { resolve, getLastOriginalCfi: () => lastOriginalCfi }
}
