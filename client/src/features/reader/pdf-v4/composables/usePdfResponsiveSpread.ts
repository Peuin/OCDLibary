import { onMounted, onUnmounted, watch, type Ref } from 'vue'
import { SpreadMode, type SpreadScope } from '@embedpdf/plugin-spread'
import type { ScrollScope } from '@embedpdf/plugin-scroll'
import type { PdfReaderSettings } from '@bookorbit/types'
import { shouldUseResponsiveSpread } from '../pdf-pagination'

type ReadonlyRef<T> = Readonly<Ref<T>>

export function usePdfResponsiveSpread(
  surface: ReadonlyRef<HTMLElement | null>,
  preference: ReadonlyRef<PdfReaderSettings['spread']>,
  spread: ReadonlyRef<Readonly<SpreadScope> | null>,
  scroll?: ReadonlyRef<Readonly<ScrollScope> | null>,
) {
  let resizeObserver: ResizeObserver | null = null
  let restoreFrame: number | null = null

  function getSpreadScope() {
    try {
      return spread.value
    } catch {
      return null
    }
  }

  function getScrollScope() {
    try {
      return scroll?.value ?? null
    } catch {
      return null
    }
  }

  function currentPage(): number | null {
    try {
      return getScrollScope()?.getCurrentPage() ?? null
    } catch {
      return null
    }
  }

  // EmbedPDF rebuilds the layout on a spread change but keeps the pixel scroll offset, which lands
  // on a different page once pages are laid out one per row instead of two (or the other way round).
  function restorePage(pageNumber: number) {
    if (restoreFrame !== null) cancelAnimationFrame(restoreFrame)
    restoreFrame = requestAnimationFrame(() => {
      restoreFrame = null
      try {
        getScrollScope()?.scrollToPage({ pageNumber, behavior: 'instant' })
      } catch {
        return
      }
    })
  }

  function apply() {
    if (preference.value !== 'auto' || !surface.value) return
    const scope = getSpreadScope()
    if (!scope) return
    const { width, height } = surface.value.getBoundingClientRect()
    const next = shouldUseResponsiveSpread(width, height) ? SpreadMode.Odd : SpreadMode.None
    try {
      if (scope.getSpreadMode() === next) return
      const page = currentPage()
      scope.setSpreadMode(next)
      if (page !== null && page > 1) restorePage(page)
    } catch {
      return
    }
  }

  onMounted(() => {
    if (!surface.value) return
    resizeObserver = new ResizeObserver(apply)
    resizeObserver.observe(surface.value)
    apply()
  })

  watch([surface, preference, getSpreadScope], apply, { flush: 'post' })

  onUnmounted(() => {
    resizeObserver?.disconnect()
    if (restoreFrame !== null) cancelAnimationFrame(restoreFrame)
  })

  return { apply }
}
