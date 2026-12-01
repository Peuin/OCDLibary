import { describe, expect, it } from 'vitest'
import type { PdfGlyphObject } from '@embedpdf/models'
import { extractContentHitRects } from '../content-hit'

function glyph(x: number, width = 4, y = 20): PdfGlyphObject {
  return { origin: { x, y }, size: { width, height: 10 } }
}

describe('extractContentHitRects', () => {
  it('uses exact glyph boxes for the requested character range', () => {
    const glyphs = [glyph(0), glyph(4), glyph(8), glyph(12), glyph(16)]

    expect(extractContentHitRects(glyphs, { charIndex: 1, charCount: 3 })).toEqual([{ origin: { x: 4, y: 20 }, size: { width: 12, height: 10 } }])
  })

  it('keeps separated lines as separate merged rectangles', () => {
    const glyphs = [glyph(0), glyph(4), glyph(0, 4, 40), glyph(4, 4, 40)]

    expect(extractContentHitRects(glyphs, { charIndex: 0, charCount: 4 })).toEqual([
      { origin: { x: 0, y: 20 }, size: { width: 8, height: 10 } },
      { origin: { x: 0, y: 40 }, size: { width: 8, height: 10 } },
    ])
  })

  it('skips empty glyphs and rejects invalid ranges', () => {
    const glyphs = [glyph(0), undefined, glyph(8)]

    expect(extractContentHitRects(glyphs, { charIndex: 0, charCount: 3 })).toEqual([{ origin: { x: 0, y: 20 }, size: { width: 12, height: 10 } }])
    expect(extractContentHitRects(glyphs, { charIndex: -1, charCount: 2 })).toEqual([])
    expect(extractContentHitRects(glyphs, { charIndex: 0, charCount: 0 })).toEqual([])
  })

  it('clamps very large character counts to the available glyphs', () => {
    const glyphs = [glyph(0), glyph(4), glyph(8)]

    expect(extractContentHitRects(glyphs, { charIndex: 1, charCount: 1_000_000_000 })).toEqual([
      { origin: { x: 4, y: 20 }, size: { width: 8, height: 10 } },
    ])
  })

  it('returns no rectangles when the start index is beyond the glyphs', () => {
    const glyphs = [glyph(0), glyph(4), glyph(8)]

    expect(extractContentHitRects(glyphs, { charIndex: glyphs.length, charCount: 10 })).toEqual([])
  })

  it('rejects character ranges that are not safe integers', () => {
    const glyphs = [glyph(0), glyph(4), glyph(8)]
    const unsafeInteger = Number.MAX_SAFE_INTEGER + 1

    expect(extractContentHitRects(glyphs, { charIndex: unsafeInteger, charCount: 1 })).toEqual([])
    expect(extractContentHitRects(glyphs, { charIndex: 0, charCount: unsafeInteger })).toEqual([])
  })
})
