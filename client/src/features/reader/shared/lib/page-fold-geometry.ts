/**
 * Pure geometry for the mobile page fold: where the fold edge sits, how the top
 * page is clipped, and how wide the paper strip is, all as fractions of page
 * width. Direction 1 folds right to left (next page), -1 mirrors it.
 */

export type FoldDirection = 1 | -1

export interface FoldGeometry {
  /** X of the fold edge at progress t, as a 0..1 fraction of page width. */
  edge: number
  /** Diagonal slant of the fold line, fraction of width per unit height. */
  tilt: number
  /** Width of the fold strip, fraction of page width. */
  stripWidth: number
  /** clip-path polygon keeping the still-visible part of the top page. */
  clipPath: string
  /** Skew angle (deg) aligning the fold strip with the diagonal fold line. */
  stripSkewDeg: number
}

const TILT_MAX = 0.04
const STRIP_MAX = 0.16

export function foldGeometry(t: number, dir: FoldDirection): FoldGeometry {
  const p = Math.min(1, Math.max(0, t))
  const edge = 1 - p
  const tilt = Math.sin(p * Math.PI) * TILT_MAX
  const stripWidth = Math.sin(p * Math.PI) * STRIP_MAX

  // Fold line runs from (topX, 0) to (bottomX, 1) in unmirrored space.
  let topX = edge + tilt
  let bottomX = edge - tilt
  if (dir === -1) {
    topX = 1 - topX
    bottomX = 1 - bottomX
  }

  const pct = (v: number) => `${(v * 100).toFixed(3)}%`
  const clipPath =
    dir === 1
      ? `polygon(0 0, ${pct(topX)} 0, ${pct(bottomX)} 100%, 0 100%)`
      : `polygon(${pct(topX)} 0, 100% 0, 100% 100%, ${pct(bottomX)} 100%)`

  const stripSkewDeg = (Math.atan2(topX - bottomX, 1) * 180) / Math.PI

  return { edge: dir === 1 ? edge : 1 - edge, tilt, stripWidth, clipPath, stripSkewDeg }
}

/** Gradient along the fold strip: transparent, soft shadow, paper back, light, dark rim. */
export function foldStripGradient(dir: FoldDirection): string {
  const stops = [
    'transparent 0%',
    'color-mix(in oklch, var(--reader-spine-shade) 20%, transparent) 35%',
    'var(--reader-paper-back) 60%',
    'color-mix(in oklch, var(--reader-paper) 70%, white) 85%',
    'color-mix(in oklch, var(--reader-spine-shade) 55%, transparent) 100%',
  ]
  return `linear-gradient(to ${dir === 1 ? 'left' : 'right'}, ${stops.join(', ')})`
}

export const FOLD_THRESHOLD = 0.25
export const FOLD_FLICK_THRESHOLD = 0.08
export const FOLD_FLICK_MS = 280

/** Release decision: commit past the fold threshold, or on a fast flick past the smaller one. */
export function shouldCommitFold(t: number, elapsedMs: number): boolean {
  return t > FOLD_THRESHOLD || (t > FOLD_FLICK_THRESHOLD && elapsedMs < FOLD_FLICK_MS)
}

export const FOLD_MIN_PX = 9
export const FOLD_CANCEL_DY_PX = 12
export const SWIPE_TURN_PX = 45
export const DOUBLE_TAP_MS = 300

export type FoldGesturePhase = 'pending' | 'folding' | 'cancelled' | 'scroll'

/** Classify a touch drag: too small, a vertical scroll (cancel), or a fold. */
export function classifyFoldDrag(dx: number, dy: number): FoldGesturePhase {
  const ax = Math.abs(dx)
  const ay = Math.abs(dy)
  if (ay > FOLD_CANCEL_DY_PX && ay > ax) return 'cancelled'
  if (ax < FOLD_MIN_PX) return 'pending'
  return 'folding'
}
