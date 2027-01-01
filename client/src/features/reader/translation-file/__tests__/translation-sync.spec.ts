import { describe, expect, it } from 'vitest'
import {
  basePdfPage,
  buildChapterMapping,
  chapterNumber,
  epubOffsetAt,
  fractionToPage,
  interpolate,
  mapEpubFraction,
  mapPdfPage,
  pageToFraction,
  pdfOffsetAt,
  suggestRatioMode,
  syncPairKind,
  type OutlineEntry,
} from '../lib/translation-sync'

function entry(label: string, fraction: number | null, level = 0): OutlineEntry {
  return { label, fraction, level }
}

describe('syncPairKind', () => {
  it('names the four format pairs', () => {
    expect(syncPairKind('epub', 'epub')).toBe('epub-epub')
    expect(syncPairKind('pdf', 'pdf')).toBe('pdf-pdf')
    expect(syncPairKind('epub', 'pdf')).toBe('cross')
    expect(syncPairKind('pdf', 'epub')).toBe('cross')
  })
})

describe('chapterNumber', () => {
  it('reads numbers independent of the language around them', () => {
    expect(chapterNumber('Chapter 3: The Ascent')).toBe(3)
    expect(chapterNumber('Chương 3. Leo núi')).toBe(3)
    expect(chapterNumber('III. Dark Night')).toBe(3)
    expect(chapterNumber('Phần XII')).toBe(12)
    expect(chapterNumber('12')).toBe(12)
  })

  it('returns null for labels without a number', () => {
    expect(chapterNumber('Lời nói đầu')).toBeNull()
    expect(chapterNumber('Preface')).toBeNull()
    expect(chapterNumber('')).toBeNull()
  })
})

describe('EPUB + EPUB chapter mapping', () => {
  it('pairs numbered chapters even when the translation adds unnumbered front matter (chương lệch)', () => {
    const original = [entry('Chapter 1', 0.0), entry('Chapter 2', 0.3), entry('Chapter 3', 0.6)]
    const translation = [entry('Lời người dịch', 0.0), entry('Chương 1', 0.1), entry('Chương 2', 0.4), entry('Chương 3', 0.7)]
    const mapping = buildChapterMapping(original, translation)

    expect(mapping.estimated).toBe(false)
    expect(mapping.anchors).toEqual([
      { original: 0, translation: 0 },
      { original: 0.3, translation: 0.4 },
      { original: 0.6, translation: 0.7 },
      { original: 1, translation: 1 },
    ])
    // Chapter 1 starts at 0 in the original and 0.1 in the translation but 0→0 wins as the
    // monotonic start; the middle of chapter 2 maps by b + (x−a)(d−b)/(c−a).
    expect(interpolate(mapping, 0.45)).toBeCloseTo(0.55, 5)
    expect(interpolate(mapping, 0.8)).toBeCloseTo(0.85, 5)
  })

  it('skips chapters missing on one side and never runs backwards', () => {
    const original = [entry('1', 0.1), entry('2', 0.2), entry('3', 0.5), entry('4', 0.8)]
    const translation = [entry('1', 0.1), entry('3', 0.45), entry('4', 0.4)]
    const mapping = buildChapterMapping(original, translation)
    const anchors = mapping.anchors
    for (let index = 1; index < anchors.length; index++) {
      expect(anchors[index]!.original).toBeGreaterThan(anchors[index - 1]!.original)
      expect(anchors[index]!.translation).toBeGreaterThan(anchors[index - 1]!.translation)
    }
    // Chapter 4 would map backwards (0.8 → 0.4) and is dropped.
    expect(anchors.some((pair) => pair.original === 0.8)).toBe(false)
  })

  it('ignores duplicated destinations and duplicated numbers', () => {
    const original = [entry('Chapter 1', 0.2), entry('Chapter 1 (cont.)', 0.2), entry('Chapter 2', 0.5), entry('Chapter 2', 0.6)]
    const translation = [entry('Chương 1', 0.25), entry('Chương 2', 0.55)]
    const mapping = buildChapterMapping(original, translation)
    // "2" appears twice in the original, so only chapter 1 is a reliable anchor.
    expect(mapping.anchors).toContainEqual({ original: 0.2, translation: 0.25 })
    expect(mapping.anchors.some((pair) => pair.translation === 0.55)).toBe(false)
  })

  it('pairs unnumbered chapters by order when both sides have the same count', () => {
    const mapping = buildChapterMapping([entry('Prologue', 0), entry('Night', 0.5)], [entry('Mở đầu', 0), entry('Đêm', 0.4)])
    expect(mapping.estimated).toBe(false)
    expect(interpolate(mapping, 0.5)).toBeCloseTo(0.4, 5)
  })

  it('falls back to whole-book percentage, marked estimated, when nothing matches', () => {
    const mapping = buildChapterMapping([entry('Prologue', 0), entry('Night', 0.5), entry('Dawn', 0.8)], [entry('Mở đầu', 0)])
    expect(mapping.estimated).toBe(true)
    expect(interpolate(mapping, 0.37)).toBeCloseTo(0.37, 5)
  })

  it('applies a manual offset and keeps the result within [0, 1]', () => {
    const mapping = buildChapterMapping([], [])
    const offset = epubOffsetAt(mapping, 0.5, 0.56)
    expect(offset).toBeCloseTo(0.06, 5)
    expect(mapEpubFraction(mapping, 0.5, offset)).toBeCloseTo(0.56, 5)
    expect(mapEpubFraction(mapping, 0.99, offset)).toBe(1)
    expect(mapEpubFraction(mapping, 0.01, -0.2)).toBe(0)
  })
})

describe('PDF + PDF page mapping', () => {
  it('shifts by the page offset and clamps to the translation', () => {
    // Original page 5 ↔ translation page 8: offset 3, so 20 → 23.
    const offset = pdfOffsetAt(5, 8, 300, 320, 'page')
    expect(offset).toBe(3)
    expect(mapPdfPage(20, 300, 320, 'page', offset)).toBe(23)
    expect(mapPdfPage(319, 300, 320, 'page', offset)).toBe(320)
  })

  it('supports a negative offset (translation drops front matter)', () => {
    const offset = pdfOffsetAt(10, 6, 200, 190, 'page')
    expect(offset).toBe(-4)
    expect(mapPdfPage(10, 200, 190, 'page', offset)).toBe(6)
    expect(mapPdfPage(2, 200, 190, 'page', offset)).toBe(1)
  })

  it('maps by ratio 1 + round((p−1)(M−1)/(N−1)) and adds the offset afterwards', () => {
    expect(basePdfPage(1, 100, 200, 'ratio')).toBe(1)
    expect(basePdfPage(100, 100, 200, 'ratio')).toBe(200)
    expect(basePdfPage(50, 100, 200, 'ratio')).toBe(99)
    expect(mapPdfPage(50, 100, 200, 'ratio', -2)).toBe(97)
  })

  it('treats a single-page original (N = 1) as page 1', () => {
    expect(basePdfPage(1, 1, 40, 'ratio')).toBe(1)
    expect(mapPdfPage(1, 1, 40, 'ratio', 5)).toBe(6)
  })

  it('suggests percentage mode only when page counts differ a lot', () => {
    expect(suggestRatioMode(300, 310)).toBe(false)
    expect(suggestRatioMode(300, 420)).toBe(true)
  })
})

describe('cross format percentage', () => {
  it('converts pages and fractions both ways with a one-page document at 0', () => {
    expect(pageToFraction(1, 1)).toBe(0)
    expect(pageToFraction(1, 11)).toBe(0)
    expect(pageToFraction(11, 11)).toBe(1)
    expect(pageToFraction(6, 11)).toBeCloseTo(0.5, 5)
    expect(fractionToPage(0.5, 11)).toBe(6)
    expect(fractionToPage(0.3, 1)).toBe(1)
    expect(fractionToPage(2, 10)).toBe(10)
  })
})
