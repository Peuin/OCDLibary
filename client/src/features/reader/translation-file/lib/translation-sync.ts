/**
 * Position mapping between an original and an attached translation (design doc §4).
 * One way only: the original drives, the translation follows while locked. Pure functions here;
 * the coordinator below adds timing, generations and lock state.
 */
import type { TranslationFileFormat } from '../api/translation-files.types'

export type SyncPairKind = 'epub-epub' | 'pdf-pdf' | 'cross'

export function syncPairKind(original: TranslationFileFormat, translation: TranslationFileFormat): SyncPairKind {
  if (original === 'epub' && translation === 'epub') return 'epub-epub'
  if (original === 'pdf' && translation === 'pdf') return 'pdf-pdf'
  return 'cross'
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

// ---------------------------------------------------------------------------------------------
// EPUB + EPUB: chapter anchors with linear interpolation between them
// ---------------------------------------------------------------------------------------------

export interface OutlineEntry {
  label: string
  /** 0 for top level. */
  level: number
  /** Where the entry starts, as a fraction of the whole book; null when it could not be resolved. */
  fraction: number | null
  /** Opaque navigation target for the owning view (href, page index…). */
  target?: string | number
}

export interface AnchorPair {
  original: number
  translation: number
}

export interface ChapterMapping {
  /** Strictly increasing on both sides, always starting at (0,0) and ending at (1,1). */
  anchors: AnchorPair[]
  /** True when no chapter could be matched, so the mapping is whole-book percentage. */
  estimated: boolean
}

const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 }

function romanValue(token: string): number | null {
  const lower = token.toLowerCase()
  if (!/^[ivxlcdm]+$/.test(lower)) return null
  let total = 0
  for (let index = 0; index < lower.length; index++) {
    const current = ROMAN[lower[index] as string] ?? 0
    const next = ROMAN[lower[index + 1] as string] ?? 0
    total += current < next ? -current : current
  }
  return total > 0 && total < 4000 ? total : null
}

/**
 * The chapter/part number a label carries, independent of language: "Chapter 3", "Chương 3",
 * "III. …", "3 — …". Words are never compared across languages.
 */
export function chapterNumber(label: string): number | null {
  const text = label.trim()
  if (!text) return null
  const digits = text.match(/(?:^|[^\p{L}\p{N}])(\d{1,4})(?=$|[^\p{N}])/u)
  if (digits?.[1]) return Number(digits[1])
  const roman = text.match(/(?:^|[\s.(—–-])([ivxlcdmIVXLCDM]{1,7})(?=$|[\s.:)—–-])/)
  if (roman?.[1]) return romanValue(roman[1])
  return null
}

/** Resolved, in reading order, without duplicate destinations. The displayed tree is untouched. */
function usableEntries(outline: OutlineEntry[], level: number): (OutlineEntry & { fraction: number })[] {
  const seen = new Set<number>()
  const out: (OutlineEntry & { fraction: number })[] = []
  for (const entry of outline) {
    if (entry.level !== level || entry.fraction === null || !Number.isFinite(entry.fraction)) continue
    const key = Math.round(entry.fraction * 1e6)
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ ...entry, fraction: clamp(entry.fraction, 0, 1) })
  }
  return out.sort((a, b) => a.fraction - b.fraction)
}

function numbersUnique(entries: { label: string }[]): Map<number, number> {
  const counts = new Map<number, number>()
  const indexOf = new Map<number, number>()
  entries.forEach((entry, index) => {
    const number = chapterNumber(entry.label)
    if (number === null) return
    counts.set(number, (counts.get(number) ?? 0) + 1)
    indexOf.set(number, index)
  })
  for (const [number, count] of counts) if (count > 1) indexOf.delete(number)
  return indexOf
}

/** Keeps only pairs that move forward on both sides, so interpolation never runs backwards. */
function monotonic(pairs: AnchorPair[]): AnchorPair[] {
  const out: AnchorPair[] = []
  for (const pair of pairs.sort((a, b) => a.original - b.original)) {
    const last = out.at(-1)
    if (!last || (pair.original > last.original && pair.translation > last.translation)) out.push(pair)
  }
  return out
}

/**
 * Pairs chapters that carry the same unique number at the same level, in order. When neither side
 * numbers its chapters but both have the same count, pairs them by position (`byOrder`).
 */
export function buildChapterMapping(original: OutlineEntry[], translation: OutlineEntry[], options: { byOrder?: boolean } = {}): ChapterMapping {
  const pairs: AnchorPair[] = [{ original: 0, translation: 0 }]
  const levels = new Set(original.map((entry) => entry.level))
  let matched = 0
  for (const level of [...levels].sort((a, b) => a - b)) {
    const left = usableEntries(original, level)
    const right = usableEntries(translation, level)
    if (!left.length || !right.length) continue
    const leftNumbers = numbersUnique(left)
    const rightNumbers = numbersUnique(right)
    let levelMatches = 0
    for (const [number, leftIndex] of leftNumbers) {
      const rightIndex = rightNumbers.get(number)
      if (rightIndex === undefined) continue
      pairs.push({ original: (left[leftIndex] as { fraction: number }).fraction, translation: (right[rightIndex] as { fraction: number }).fraction })
      levelMatches++
    }
    if (!levelMatches && options.byOrder !== false && left.length === right.length && left.length > 1) {
      left.forEach((entry, index) => pairs.push({ original: entry.fraction, translation: (right[index] as { fraction: number }).fraction }))
      levelMatches = left.length
    }
    matched += levelMatches
    // The top-most level that matched is the most reliable; deeper levels only add noise.
    if (levelMatches) break
  }
  pairs.push({ original: 1, translation: 1 })
  const anchors = monotonic(pairs)
  if (anchors[0]?.original !== 0) anchors.unshift({ original: 0, translation: 0 })
  if (anchors.at(-1)?.original !== 1) anchors.push({ original: 1, translation: 1 })
  return { anchors, estimated: matched === 0 }
}

/** b + (x−a)·(d−b)/(c−a) between the two anchors around x. */
export function interpolate(mapping: ChapterMapping, fraction: number): number {
  const x = clamp(fraction, 0, 1)
  const anchors = mapping.anchors
  for (let index = 0; index < anchors.length - 1; index++) {
    const from = anchors[index] as AnchorPair
    const to = anchors[index + 1] as AnchorPair
    if (x < from.original || x > to.original) continue
    const span = to.original - from.original
    if (span <= 0 || to.translation <= from.translation) return from.translation
    return from.translation + ((x - from.original) * (to.translation - from.translation)) / span
  }
  return x
}

/** Maps an original fraction, then shifts by the manual offset y₀ − map(x₀), kept within [0,1]. */
export function mapEpubFraction(mapping: ChapterMapping, fraction: number, offset = 0): number {
  return clamp(interpolate(mapping, fraction) + offset, 0, 1)
}

export function epubOffsetAt(mapping: ChapterMapping, originalFraction: number, translationFraction: number): number {
  return clamp(translationFraction, 0, 1) - interpolate(mapping, originalFraction)
}

// ---------------------------------------------------------------------------------------------
// PDF + PDF: physical pages, 1-based
// ---------------------------------------------------------------------------------------------

export type PdfSyncMode = 'page' | 'ratio'

/** Page the translation should show before the offset is applied. */
export function basePdfPage(page: number, originalTotal: number, translationTotal: number, mode: PdfSyncMode): number {
  const p = Math.max(1, Math.round(page))
  const m = Math.max(1, Math.round(translationTotal))
  if (mode === 'page') return p
  const n = Math.max(1, Math.round(originalTotal))
  if (n === 1) return 1
  return 1 + Math.round(((p - 1) * (m - 1)) / (n - 1))
}

export function mapPdfPage(page: number, originalTotal: number, translationTotal: number, mode: PdfSyncMode, offset = 0): number {
  const m = Math.max(1, Math.round(translationTotal))
  return clamp(basePdfPage(page, originalTotal, translationTotal, mode) + Math.round(offset), 1, m)
}

/** Offset that makes the current pair the reference point ("Căn tại đây"): q − base(p). */
export function pdfOffsetAt(page: number, translationPage: number, originalTotal: number, translationTotal: number, mode: PdfSyncMode): number {
  return Math.round(translationPage) - basePdfPage(page, originalTotal, translationTotal, mode)
}

/** Suggest percentage mode when page counts differ by more than this share. */
export const RATIO_MODE_SUGGEST_THRESHOLD = 0.15

export function suggestRatioMode(originalTotal: number, translationTotal: number): boolean {
  const n = Math.max(1, originalTotal)
  const m = Math.max(1, translationTotal)
  return Math.abs(n - m) / Math.max(n, m) > RATIO_MODE_SUGGEST_THRESHOLD
}

// ---------------------------------------------------------------------------------------------
// Cross format: one-shot "go to the same %"
// ---------------------------------------------------------------------------------------------

/** (p−1)/(N−1); a single-page document is at 0. */
export function pageToFraction(page: number, total: number): number {
  const n = Math.max(1, Math.round(total))
  if (n === 1) return 0
  return clamp((Math.round(page) - 1) / (n - 1), 0, 1)
}

export function fractionToPage(fraction: number, total: number): number {
  const n = Math.max(1, Math.round(total))
  return clamp(1 + Math.round(clamp(fraction, 0, 1) * (n - 1)), 1, n)
}
