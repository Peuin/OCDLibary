export const SEGMENT_TAGS = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'blockquote', 'figcaption', 'td'] as const

export const TRANSLATION_ATTR = 'data-bo-translation'
export const SEGMENT_STATE_ATTR = 'data-bo-translation-state'
/** Inline so it survives the book's own stylesheet and needs no extra style element per section. */
const INTERLEAVED_STYLE = 'display:block;margin:0.35em 0 0;opacity:0.75;font-style:italic;text-indent:0'

/** Request limits mirrored from the batch DTO on the server. */
export const MAX_SEGMENTS_PER_REQUEST = 80
export const MAX_SEGMENT_CHARS = 4000
export const MAX_REQUEST_CHARS = 30000

const SEGMENT_SELECTOR = SEGMENT_TAGS.join(',')
const LETTER_PATTERN = /\p{L}/u

export interface Segment {
  id: string
  element: Element
  text: string
}

export function normalizeSegmentText(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** A segment worth sending: it carries at least one letter, so bare numbers and ornaments are skipped. */
export function isTranslatableText(text: string): boolean {
  return LETTER_PATTERN.test(text)
}

function isInsideTranslation(element: Element): boolean {
  return element.closest(`[${TRANSLATION_ATTR}]`) !== null
}

/** Source text of an element, leaving out any translation already interleaved into it. */
export function sourceTextOf(element: Element): string {
  let text = ''
  const walker = element.ownerDocument.createTreeWalker(element, 4 /* NodeFilter.SHOW_TEXT */)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement
    if (parent && isInsideTranslation(parent)) continue
    text += node.nodeValue ?? ''
  }
  return normalizeSegmentText(text)
}

function hasNestedSegment(element: Element): boolean {
  for (const child of element.querySelectorAll(SEGMENT_SELECTOR)) {
    if (!isInsideTranslation(child)) return true
  }
  return false
}

/**
 * The leaf text blocks of a section, in document order. A block that holds another block (a
 * blockquote of paragraphs, a list item with a nested list) is skipped in favour of its children,
 * so no text is sent twice.
 */
export function extractSegments(root: Document | Element, sectionIndex: number): Segment[] {
  const scope = 'body' in root && root.body ? root.body : root
  const segments: Segment[] = []
  for (const element of scope.querySelectorAll(SEGMENT_SELECTOR)) {
    if (isInsideTranslation(element) || hasNestedSegment(element)) continue
    const text = sourceTextOf(element)
    if (!text || !isTranslatableText(text)) continue
    segments.push({ id: `${sectionIndex}:${segments.length}`, element, text })
  }
  return segments
}

function directTextNodes(element: Element): Text[] {
  const nodes: Text[] = []
  const walker = element.ownerDocument.createTreeWalker(element, 4 /* NodeFilter.SHOW_TEXT */)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement
    if (parent && isInsideTranslation(parent)) continue
    if (node.nodeValue && node.nodeValue.trim()) nodes.push(node as Text)
  }
  return nodes
}

/**
 * Replaces the visible text of a block without touching the block element itself, so CFIs computed
 * against the original section still resolve in the translated one.
 */
export function applySegmentTranslation(element: Element, translated: string): void {
  const nodes = directTextNodes(element)
  if (nodes.length === 1) {
    nodes[0]!.nodeValue = translated
    return
  }
  // Inline markup (em, a, span) cannot be mapped onto a translation whose word order differs, so
  // the inline formatting is dropped and the block keeps only the translated text.
  element.textContent = translated
}

/**
 * Appends the translation as the last child of the segment rather than as a sibling. Earlier
 * children keep their CFI step indices, so a position saved inside the original text still resolves
 * in a book opened without the interleaved copy.
 */
export function appendInterleavedTranslation(element: Element, translated: string): Element {
  const existing = element.querySelector(`:scope > [${TRANSLATION_ATTR}]`)
  if (existing) {
    existing.textContent = translated
    return existing
  }
  const doc = element.ownerDocument
  const node = doc.createElementNS(element.namespaceURI ?? 'http://www.w3.org/1999/xhtml', 'p')
  node.setAttribute(TRANSLATION_ATTR, '')
  node.setAttribute('style', INTERLEAVED_STYLE)
  node.textContent = translated
  element.appendChild(node)
  return node
}

export function removeInterleavedTranslations(root: Document | Element): number {
  const nodes = root.querySelectorAll(`[${TRANSLATION_ATTR}]`)
  for (const node of nodes) node.remove()
  return nodes.length
}

export function isNodeInTranslation(node: Node | null | undefined): boolean {
  if (!node) return false
  const element = node.nodeType === 1 ? (node as Element) : node.parentElement
  return element ? isInsideTranslation(element) : false
}

const ANCHOR_FALLBACK_SELECTOR = 'div,section,article,aside,header,footer,figure,table,ul,ol,dl,pre,hr,img,svg'

/**
 * The block that holds a reading position, used to re-anchor after translation. Translation only
 * rewrites the text inside a segment and never the segment element itself, so this element stays
 * the same connected node while character offsets inside it stop being valid. A position inside an
 * interleaved translation anchors to the source block that carries it.
 */
export function findAnchorBlock(node: Node | null | undefined): Element | null {
  if (!node) return null
  let element = node.nodeType === 1 ? (node as Element) : node.parentElement
  if (!element) return null
  const translation = element.closest(`[${TRANSLATION_ATTR}]`)
  if (translation) element = translation.parentElement
  if (!element) return null
  const segment = element.closest(SEGMENT_SELECTOR)
  if (segment && !isInsideTranslation(segment)) return segment
  const block = element.closest(ANCHOR_FALLBACK_SELECTOR)
  if (block) return block
  const body = element.ownerDocument.body
  return body && body.contains(element) ? body : null
}

/** A collapsed range at the start of a block: a structural position with no character offset. */
export function blockStartRange(element: Element): Range {
  const range = element.ownerDocument.createRange()
  range.setStart(element, 0)
  range.collapse(true)
  return range
}

export interface RelocateAnchorSource {
  cfi?: string | null
  range?: Range | null
  index?: number
  section?: { current: number }
}

export interface CfiResolver {
  getCFI?: (index: number, range: Range) => string | null
}

/**
 * A block-level position for cross-view sync. A relocate CFI carries a character offset that stops
 * being meaningful once translation changes text length or flattens inline markup, so the driven
 * view resolves it at the block start instead. Block elements are never replaced, so the path
 * resolves identically in the original and the translated document. Falls back to the raw CFI.
 */
export function relocateAnchorCfi(detail: RelocateAnchorSource, view: CfiResolver | null | undefined): string | null {
  const block = findAnchorBlock(detail.range?.startContainer)
  const index = detail.index ?? detail.section?.current
  if (block && index !== undefined && view?.getCFI) {
    try {
      const cfi = view.getCFI(index, blockStartRange(block))
      if (cfi) return cfi
    } catch {
      /* resolved below via the raw CFI */
    }
  }
  return detail.cfi ?? null
}

/** Splits text that is too long for one request item at sentence ends, falling back to hard cuts. */
export function splitLongText(text: string, maxChars = MAX_SEGMENT_CHARS): string[] {
  if (text.length <= maxChars) return [text]
  const sentences = text.match(/[^.!?。！？]+[.!?。！？]*\s*/g) ?? [text]
  const pieces: string[] = []
  let current = ''
  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) pieces.push(current)
      current = ''
      for (let start = 0; start < sentence.length; start += maxChars) pieces.push(sentence.slice(start, start + maxChars))
      continue
    }
    if (current.length + sentence.length > maxChars) {
      pieces.push(current)
      current = ''
    }
    current += sentence
  }
  if (current) pieces.push(current)
  return pieces.map((piece) => piece.trim()).filter(Boolean)
}

export interface TextItem {
  id: string
  text: string
}

/** Groups items into request-sized batches that respect the server's item and character limits. */
export function chunkForRequests(items: TextItem[], maxItems = MAX_SEGMENTS_PER_REQUEST, maxChars = MAX_REQUEST_CHARS): TextItem[][] {
  const batches: TextItem[][] = []
  let current: TextItem[] = []
  let currentChars = 0
  for (const item of items) {
    if (current.length > 0 && (current.length >= maxItems || currentChars + item.text.length > maxChars)) {
      batches.push(current)
      current = []
      currentChars = 0
    }
    current.push(item)
    currentChars += item.text.length
  }
  if (current.length > 0) batches.push(current)
  return batches
}
