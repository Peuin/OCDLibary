import { computed, type Ref } from 'vue'
import { findActivePdfBookmarkIndex, type FlatPdfBookmark } from '../pdf-viewer-utils'

type ReadonlyRef<T> = Readonly<Ref<T>>

export interface PdfPageRange {
  start: number
  end: number
}

export interface UsePdfChromeStateOptions {
  pageRange: ReadonlyRef<PdfPageRange>
  totalPages: ReadonlyRef<number>
  /** The document's embedded outline, flattened. Empty until (or unless) the engine returns one. */
  outline: ReadonlyRef<FlatPdfBookmark[]>
  goToPage: (page: number) => void
}

export function clampPdfPage(page: number, totalPages: number): number {
  if (!Number.isFinite(page) || totalPages <= 0) return 1
  return Math.min(Math.max(Math.round(page), 1), totalPages)
}

/**
 * Read-only view of the PDF reading position for the header and footer.
 *
 * It mirrors the saving convention of `PdfV4ReaderView` (a spread counts as read up to its last
 * page) so the footer shows the same percentage that will be stored, but it never saves: the
 * view keeps owning progress and its 2s debounce.
 */
export function usePdfChromeState({ pageRange, totalPages, outline, goToPage }: UsePdfChromeStateOptions) {
  const total = computed(() => Math.max(0, Math.floor(totalPages.value || 0)))
  const hasPages = computed(() => total.value > 0)

  const range = computed<PdfPageRange>(() => {
    if (!hasPages.value) return { start: 0, end: 0 }
    const start = clampPdfPage(pageRange.value.start, total.value)
    const end = clampPdfPage(Math.max(pageRange.value.end, start), total.value)
    return { start, end }
  })

  const isSpread = computed(() => range.value.end > range.value.start)

  /** 0–100, the same figure `PdfV4ReaderView` stores (`range.end / total`). */
  const percent = computed(() => (hasPages.value ? (range.value.end / total.value) * 100 : 0))
  const fraction = computed(() => percent.value / 100)

  const activeOutlineTitle = computed(() => {
    if (!hasPages.value) return ''
    const index = findActivePdfBookmarkIndex(outline.value, range.value.start)
    if (index === null) return ''
    return outline.value[index]?.bookmark.title?.trim() ?? ''
  })

  const canPrev = computed(() => hasPages.value && range.value.start > 1)
  const canNext = computed(() => hasPages.value && range.value.end < total.value)

  /** `fraction` is 0–1, matching the footer's range input. */
  function seekToPercent(fractionValue: number) {
    if (!hasPages.value || !Number.isFinite(fractionValue)) return
    const clampedFraction = Math.min(Math.max(fractionValue, 0), 1)
    goToPage(clampPdfPage(clampedFraction * total.value, total.value))
  }

  return {
    pageRange: range,
    totalPages: total,
    hasPages,
    isSpread,
    percent,
    fraction,
    activeOutlineTitle,
    canPrev,
    canNext,
    seekToPercent,
  }
}

export type PdfChromeState = ReturnType<typeof usePdfChromeState>
