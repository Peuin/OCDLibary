import { ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'

export type FlipDirection = 1 | -1
export type PageFlipState = 'idle' | 'flipping' | 'sliding'

export interface PageFlipHooks {
  prepare?: () => boolean | Promise<boolean>
  commit?: () => void | Promise<void>
  cleanup?: () => void
}

const FLIP_MS = 900
const FLIP_EASING = 'cubic-bezier(0.55, 0.05, 0.25, 1)'
const SLIDE_OUT_MS = 180
const SLIDE_IN_MS = 260
const SLIDE_PX = 40

/**
 * State machine for one paper sheet turning around the spine. `flip` locks while
 * a turn runs, commits the real page change under the covering sheet, then drives
 * a 900ms rotateY via WAAPI. Faces swap `visibility` at the eased 90-degree mark
 * because WebKit drops `backface-visibility` on iframes inside preserve-3d.
 * `slide` is the jump fallback (long hops, reduced budget) and both no-op to an
 * instant commit under prefers-reduced-motion.
 */
export function usePageFlip() {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const state = ref<PageFlipState>('idle')
  const direction = ref<FlipDirection>(1)
  let active: Animation | null = null
  let rafId = 0

  function stopFrameLoop() {
    cancelAnimationFrame(rafId)
    rafId = 0
  }

  function swapFaces(sheet: HTMLElement, progress: number) {
    const showBack = progress >= 0.5
    const front = sheet.querySelector<HTMLElement>('[data-face="front"]')
    const back = sheet.querySelector<HTMLElement>('[data-face="back"]')
    if (front) front.style.visibility = showBack ? 'hidden' : 'visible'
    if (back) back.style.visibility = showBack ? 'visible' : 'hidden'
  }

  async function flip(
    dir: FlipDirection,
    sheet: HTMLElement | null | undefined | (() => HTMLElement | null | undefined),
    hooks: PageFlipHooks = {},
  ): Promise<boolean> {
    if (state.value !== 'idle') return false
    if ((await hooks.prepare?.()) === false) return false
    const el = typeof sheet === 'function' ? sheet() : sheet
    if (!el) return false
    if (reducedMotion.value) {
      await hooks.commit?.()
      hooks.cleanup?.()
      return true
    }
    state.value = 'flipping'
    direction.value = dir
    await hooks.commit?.()
    swapFaces(el, 0)
    const angle = dir === 1 ? -180 : 180
    const anim = el.animate(
      [{ transform: 'rotateY(0deg)' }, { transform: `rotateY(${angle}deg)` }],
      { duration: FLIP_MS, easing: FLIP_EASING, fill: 'both' },
    )
    active = anim
    const tick = () => {
      const progress = anim.effect?.getComputedTiming().progress
      if (typeof progress === 'number') swapFaces(el, progress)
      if (anim.playState === 'running') rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    try {
      await anim.finished
    } catch {
      // cancelled via cancel()
    }
    stopFrameLoop()
    active = null
    state.value = 'idle'
    hooks.cleanup?.()
    return true
  }

  async function slide(
    dir: FlipDirection,
    container: HTMLElement | null | undefined,
    hooks: PageFlipHooks = {},
  ): Promise<boolean> {
    if (state.value !== 'idle' || !container) return false
    if ((await hooks.prepare?.()) === false) return false
    if (reducedMotion.value) {
      await hooks.commit?.()
      hooks.cleanup?.()
      return true
    }
    state.value = 'sliding'
    direction.value = dir
    const outAnim = container.animate(
      [
        { transform: 'translateX(0)', opacity: 1 },
        { transform: `translateX(${-dir * SLIDE_PX}px)`, opacity: 0 },
      ],
      { duration: SLIDE_OUT_MS, easing: 'ease-in', fill: 'both' },
    )
    try {
      await outAnim.finished
    } catch {
      state.value = 'idle'
      return true
    }
    await hooks.commit?.()
    const inAnim = container.animate(
      [
        { transform: `translateX(${dir * SLIDE_PX}px)`, opacity: 0 },
        { transform: 'translateX(0)', opacity: 1 },
      ],
      { duration: SLIDE_IN_MS, easing: 'ease-out', fill: 'both' },
    )
    try {
      await inAnim.finished
    } catch {
      // cancelled
    }
    state.value = 'idle'
    hooks.cleanup?.()
    return true
  }

  function cancel() {
    active?.cancel()
    stopFrameLoop()
    state.value = 'idle'
  }

  return { state, direction, flip, slide, cancel }
}
