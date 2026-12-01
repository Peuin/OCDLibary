import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { PdfBookmarkObject } from '@embedpdf/models'
import { usePdfChromeState } from '../composables/usePdfChromeState'
import type { FlatPdfBookmark } from '../pdf-viewer-utils'

function outlineEntry(title: string, pageIndex: number | null, depth = 0): FlatPdfBookmark {
  return { bookmark: { title } as PdfBookmarkObject, depth, pageIndex }
}

function setup(start = 12, end = 12, total = 200, outline: FlatPdfBookmark[] = []) {
  const pageRange = ref({ start, end })
  const totalPages = ref(total)
  const outlineRef = ref(outline)
  const goToPage = vi.fn<(page: number) => void>()
  const state = usePdfChromeState({ pageRange, totalPages, outline: outlineRef, goToPage })
  return { state, pageRange, totalPages, outlineRef, goToPage }
}

describe('usePdfChromeState', () => {
  it('reports the page, total and the percentage the reader stores', () => {
    const { state } = setup(12, 12, 200)

    expect(state.pageRange.value).toEqual({ start: 12, end: 12 })
    expect(state.totalPages.value).toBe(200)
    expect(state.percent.value).toBe(6)
    expect(state.isSpread.value).toBe(false)
  })

  it('counts a spread as read up to its last page, matching the saved progress', () => {
    const { state } = setup(12, 13, 200)

    expect(state.isSpread.value).toBe(true)
    expect(state.percent.value).toBeCloseTo(6.5)
  })

  it('enables previous/next only where there is a page to go to', () => {
    const { state, pageRange } = setup(1, 1, 3)
    expect(state.canPrev.value).toBe(false)
    expect(state.canNext.value).toBe(true)

    pageRange.value = { start: 2, end: 3 }
    expect(state.canPrev.value).toBe(true)
    expect(state.canNext.value).toBe(false)
  })

  it('seeks by fraction with page = clamp(round(p * total), 1, total)', () => {
    const { state, goToPage } = setup(1, 1, 200)

    state.seekToPercent(0.5)
    state.seekToPercent(0.0042)
    state.seekToPercent(0)
    state.seekToPercent(1)
    state.seekToPercent(1.7)
    state.seekToPercent(Number.NaN)

    expect(goToPage.mock.calls).toEqual([[100], [1], [1], [200], [200]])
  })

  it('does nothing and reports zero while the document has no pages', () => {
    const { state, goToPage } = setup(1, 1, 0)

    state.seekToPercent(0.5)

    expect(goToPage).not.toHaveBeenCalled()
    expect(state.hasPages.value).toBe(false)
    expect(state.percent.value).toBe(0)
    expect(state.canPrev.value).toBe(false)
    expect(state.canNext.value).toBe(false)
    expect(state.pageRange.value).toEqual({ start: 0, end: 0 })
  })

  it('names the outline entry that contains the first visible page', () => {
    const { state, pageRange } = setup(5, 5, 100, [outlineEntry('Intro', 0), outlineEntry('Chapter 1', 3), outlineEntry('Chapter 2', 9)])

    expect(state.activeOutlineTitle.value).toBe('Chapter 1')

    pageRange.value = { start: 10, end: 11 }
    expect(state.activeOutlineTitle.value).toBe('Chapter 2')
  })

  it('has no outline title when the PDF has no outline', () => {
    const { state } = setup(5, 5, 100, [])

    expect(state.activeOutlineTitle.value).toBe('')
  })

  it('never calls anything that saves progress on its own', () => {
    const { state, pageRange, goToPage } = setup(1, 1, 10)

    pageRange.value = { start: 4, end: 4 }
    void state.percent.value
    void state.activeOutlineTitle.value

    expect(goToPage).not.toHaveBeenCalled()
  })
})
