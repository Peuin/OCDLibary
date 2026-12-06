import { computed, ref, watch, type Ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import {
  classifyFoldDrag,
  DOUBLE_TAP_MS,
  foldGeometry,
  foldStripGradient,
  shouldCommitFold,
  SWIPE_TURN_PX,
  type FoldDirection,
} from '../lib/page-fold-geometry'

export interface PageFoldCallbacks {
  /** Page width in px used to map drag distance to fold progress. */
  pageWidth: () => number
  /** True when a text selection is active inside the page. */
  hasSelection?: () => boolean
  onCommit: (dir: FoldDirection) => void
  onCancel?: () => void
  /** Double tap inside the fold zone exits fullscreen. */
  onExitFullscreen?: () => void
  /** Plain swipe over the threshold outside fold mode still turns the page. */
  onSwipeTurn?: (dir: FoldDirection) => void
}

const SETTLE_MS = 180

/**
 * Drives the finger-fold overlay: touch drag maps to progress t in 0..1, the
 * caller renders foldGeometry(t) over a real page pair, and release either
 * commits (renderer advances) or springs back. Only folds when `enabled` is set;
 * outside fullscreen a long swipe is downgraded to a plain page turn.
 */
export function usePageFoldGesture(enabled: Ref<boolean>, callbacks: PageFoldCallbacks) {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const progress = ref(0)
  const direction = ref<FoldDirection>(1)
  const folding = ref(false)

  let x0 = 0
  let y0 = 0
  let t0 = 0
  let phase: 'idle' | 'pending' | 'folding' | 'cancelled' = 'idle'
  let lastTap = 0
  let settleRaf = 0

  const geometry = computed(() => foldGeometry(progress.value, direction.value))
  const clipPath = computed(() => geometry.value.clipPath)
  const stripStyle = computed(() => ({
    width: `${(geometry.value.stripWidth * 100).toFixed(3)}%`,
    transform: `skewY(${geometry.value.stripSkewDeg.toFixed(3)}deg)`,
    background: foldStripGradient(direction.value),
  }))

  function settle(to: number, done: () => void) {
    const from = progress.value
    if (reducedMotion.value || from === to) {
      progress.value = to
      folding.value = false
      done()
      return
    }
    const start = performance.now()
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / SETTLE_MS)
      const eased = 1 - Math.pow(1 - k, 3)
      progress.value = from + (to - from) * eased
      if (k < 1) {
        settleRaf = requestAnimationFrame(step)
      } else {
        settleRaf = 0
        folding.value = false
        done()
      }
    }
    requestAnimationFrame(step)
  }

  function onTouchStart(e: TouchEvent) {
    if (e.touches.length > 1) {
      phase = 'cancelled'
      return
    }
    const now = performance.now()
    const touch = e.touches[0]!
    if (now - lastTap < DOUBLE_TAP_MS) {
      lastTap = 0
      callbacks.onExitFullscreen?.()
      phase = 'cancelled'
      return
    }
    lastTap = now
    if (callbacks.hasSelection?.()) {
      phase = 'cancelled'
      return
    }
    x0 = touch.clientX
    y0 = touch.clientY
    t0 = now
    phase = 'pending'
  }

  function onTouchMove(e: TouchEvent) {
    if (phase === 'idle' || phase === 'cancelled') return
    const touch = e.touches[0]!
    const dx = touch.clientX - x0
    const dy = touch.clientY - y0
    const verdict = classifyFoldDrag(dx, dy)
    if (verdict === 'cancelled') {
      phase = 'cancelled'
      return
    }
    if (verdict === 'pending') return
    if (!enabled.value) return
    e.preventDefault()
    phase = 'folding'
    const w = callbacks.pageWidth() || 1
    const dir: FoldDirection = dx < 0 ? 1 : -1
    direction.value = dir
    progress.value = Math.min(1, Math.abs(dx) / w)
    folding.value = true
  }

  function onTouchEnd(e: TouchEvent) {
    if (phase === 'idle') return
    const wasFolding = phase === 'folding'
    const dx = e.changedTouches[0]!.clientX - x0
    const elapsed = performance.now() - t0
    phase = 'idle'
    if (wasFolding) {
      const dir = direction.value
      if (shouldCommitFold(progress.value, elapsed)) {
        settle(1, () => callbacks.onCommit(dir))
      } else {
        settle(0, () => callbacks.onCancel?.())
      }
      return
    }
    if (Math.abs(dx) > SWIPE_TURN_PX) callbacks.onSwipeTurn?.(dx < 0 ? 1 : -1)
  }

  function attach(el: HTMLElement) {
    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('touchend', onTouchEnd)
    el.addEventListener('touchcancel', onTouchEnd)
  }

  function detach(el: HTMLElement) {
    el.removeEventListener('touchstart', onTouchStart)
    el.removeEventListener('touchmove', onTouchMove)
    el.removeEventListener('touchend', onTouchEnd)
    el.removeEventListener('touchcancel', onTouchEnd)
  }

  watch(enabled, (on) => {
    if (!on) {
      cancelAnimationFrame(settleRaf)
      settleRaf = 0
      progress.value = 0
      folding.value = false
      phase = 'idle'
    }
  })

  return { progress, direction, folding, clipPath, stripStyle, attach, detach }
}
