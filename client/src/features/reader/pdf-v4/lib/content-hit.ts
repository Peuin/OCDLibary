import type { PdfGlyphObject, Rect } from '@embedpdf/models'
import { mergeLineRects } from '../../shared/lib/search-rects'

export interface PdfContentHitRange {
  pageIndex: number
  charIndex: number
  charCount: number
}

export interface PdfContentHitRect extends Rect {
  pageIndex: number
}

export function extractContentHitRects(glyphs: (PdfGlyphObject | undefined)[], hit: Omit<PdfContentHitRange, 'pageIndex'>): Rect[] {
  if (!Number.isSafeInteger(hit.charIndex) || hit.charIndex < 0 || !Number.isSafeInteger(hit.charCount) || hit.charCount <= 0) return []
  if (hit.charIndex >= glyphs.length) return []

  const end = Math.min(glyphs.length, hit.charIndex + hit.charCount)
  const rects: Rect[] = []
  for (let index = hit.charIndex; index < end; index += 1) {
    const glyph = glyphs[index]
    if (!glyph || glyph.size.width <= 0 || glyph.size.height <= 0) continue
    rects.push({ origin: glyph.origin, size: glyph.size })
  }
  return mergeLineRects(rects)
}
