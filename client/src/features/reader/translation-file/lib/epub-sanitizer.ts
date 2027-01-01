/**
 * Hardening for attached translation EPUBs (design doc §3). Uploaded books are untrusted, so every
 * (X)HTML/SVG/CSS resource is parsed and cleaned before Foliate turns it into a blob URL, and each
 * document gets a strict CSP as its first head child. The iframe itself runs without
 * `allow-scripts` (see foliate `safe-mode`), so this is the second of two locks, not the only one.
 *
 * Runs after Foliate has rewritten in-book references to `blob:` URLs, which is why only `blob:`,
 * `data:` images/fonts and in-document/relative references survive.
 */

export const TRANSLATION_CSP = [
  "default-src 'none'",
  "script-src 'none'",
  "connect-src 'none'",
  "style-src 'unsafe-inline' blob:",
  'img-src blob: data:',
  'font-src blob: data:',
  'media-src blob: data:',
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

export const CSP_META_ATTR = 'data-bo-translation-csp'

const XHTML = 'application/xhtml+xml'
const HTML = 'text/html'
const SVG = 'image/svg+xml'
const CSS = 'text/css'
const XLINK_NS = 'http://www.w3.org/1999/xlink'
const XHTML_NS = 'http://www.w3.org/1999/xhtml'

/** Elements that can run code, load remote content, submit data or navigate the frame. */
const BLOCKED_ELEMENTS = new Set([
  'script',
  'noscript',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'portal',
  'form',
  'input',
  'button',
  'select',
  'textarea',
  'option',
  'datalist',
  'base',
  'template',
  'dialog',
  'handler',
  'listener',
  // SVG animation can rewrite attributes (e.g. href) after sanitising; static SVG does not need it.
  'animate',
  'animatemotion',
  'animatetransform',
  'set',
  'discard',
])

const URL_ATTRIBUTES = new Set([
  'href',
  'src',
  'poster',
  'data',
  'action',
  'formaction',
  'background',
  'cite',
  'longdesc',
  'lowsrc',
  'dynsrc',
  'manifest',
  'icon',
  'codebase',
  'archive',
  'usemap',
])
const DROPPED_ATTRIBUTES = new Set(['srcdoc', 'ping', 'target', 'formaction', 'action', 'autofocus', 'contenteditable', 'http-equiv'])

function schemeOf(value: string): string | null {
  // Browsers ignore ASCII whitespace and control characters inside a scheme ("java\tscript:").
  let compact = ''
  for (const char of value) {
    const code = char.charCodeAt(0)
    if (code > 0x20 && (code < 0x7f || code > 0x9f)) compact += char
  }
  compact = compact.toLowerCase()
  const match = compact.match(/^([a-z][a-z0-9+.-]*):/)
  return match?.[1] ?? null
}

/** `data:` is fine for passive media only; `data:text/html` or `data:image/svg+xml` in a link is not. */
function isPassiveData(value: string): boolean {
  return /^\s*data:(image\/(png|jpe?g|gif|webp|avif|bmp)|font\/|application\/(font|x-font|vnd\.ms-opentype))/i.test(value)
}

export type UrlContext = 'link' | 'resource'

/**
 * Whether a URL may stay. Links may point inside the book (relative path or #fragment) so Foliate
 * can turn them into in-reader navigation; resources may only be the blob URLs Foliate produced.
 */
export function isSafeUrl(value: string | null | undefined, context: UrlContext): boolean {
  if (value === null || value === undefined) return true
  const trimmed = value.trim()
  if (!trimmed) return true
  const scheme = schemeOf(trimmed)
  // Blob URLs are only ever the ones Foliate minted in this origin for in-book resources.
  if (scheme === 'blob') return true
  if (scheme === 'data') return context === 'resource' && isPassiveData(trimmed)
  if (scheme !== null) return false
  // Protocol-relative URLs are remote.
  if (trimmed.startsWith('//') || trimmed.startsWith('\\\\')) return false
  return context === 'link'
}

function isSafeSrcset(value: string): boolean {
  return value
    .split(',')
    .map((part) => part.trim().split(/\s+/)[0] ?? '')
    .every((url) => !url || isSafeUrl(url, 'resource'))
}

const CSS_URL = /url\(\s*(['"]?)(.*?)\1\s*\)/gi
const CSS_IMPORT = /@import\s+(?:url\()?\s*(['"]?)([^'")\s;]+)\1\s*\)?[^;]*;?/gi

/** Drops remote `url()`s and `@import`s and legacy script-in-CSS hooks; keeps the author's styling. */
export function sanitizeCss(css: string): string {
  return css
    .replace(CSS_IMPORT, (match, _quote: string, url: string) => (isSafeUrl(url, 'resource') ? match : ''))
    .replace(CSS_URL, (match, _quote: string, url: string) => (isSafeUrl(url, 'resource') || url.trim().startsWith('#') ? match : 'none'))
    .replace(/expression\s*\(/gi, 'invalid(')
    .replace(/-moz-binding\s*:[^;}]*/gi, '')
    .replace(/behavior\s*:[^;}]*/gi, '')
    .replace(/javascript\s*:/gi, '')
}

function sanitizeAttributes(element: Element) {
  const tag = element.localName.toLowerCase()
  for (const attribute of Array.from(element.attributes)) {
    const name = attribute.name.toLowerCase()
    const local = attribute.localName.toLowerCase()
    if (name.startsWith('on') || DROPPED_ATTRIBUTES.has(local)) {
      element.removeAttributeNode(attribute)
      continue
    }
    if (local === 'style') {
      element.setAttribute(attribute.name, sanitizeCss(attribute.value))
      continue
    }
    if (local === 'srcset') {
      if (!isSafeSrcset(attribute.value)) element.removeAttributeNode(attribute)
      continue
    }
    if (URL_ATTRIBUTES.has(local)) {
      const context: UrlContext = local === 'href' && (tag === 'a' || tag === 'area') ? 'link' : 'resource'
      // SVG <use>/<image> and <link> must resolve to a blob or stay inside the document.
      const value = attribute.value.trim()
      const allowed = isSafeUrl(value, context) || (value.startsWith('#') && context === 'resource' && tag !== 'link')
      if (!allowed) element.removeAttributeNode(attribute)
    }
  }
}

function sanitizeElement(element: Element): boolean {
  const tag = element.localName.toLowerCase()
  if (BLOCKED_ELEMENTS.has(tag)) return false
  if (tag === 'meta') {
    // Refresh and any other http-equiv can navigate or weaken policy; ours is added later.
    if (element.hasAttribute('http-equiv') && !element.hasAttribute(CSP_META_ATTR)) return false
  }
  if (tag === 'link') {
    const rel = (element.getAttribute('rel') ?? '').toLowerCase().split(/\s+/)
    const href = element.getAttribute('href')
    if (!rel.includes('stylesheet') || !href || !isSafeUrl(href, 'resource')) return false
  }
  if (tag === 'style' && element.textContent) element.textContent = sanitizeCss(element.textContent)
  sanitizeAttributes(element)
  return true
}

function walk(root: Element) {
  const stack: Element[] = [root]
  while (stack.length) {
    const element = stack.pop() as Element
    for (const child of Array.from(element.children)) {
      if (sanitizeElement(child)) stack.push(child)
      else child.remove()
    }
  }
}

function removeUnsafeProcessingInstructions(doc: Document) {
  for (const node of Array.from(doc.childNodes)) {
    if (node.nodeType !== 7) continue
    const data = (node as ProcessingInstruction).data
    const href = data.match(/href\s*=\s*['"]([^'"]*)['"]/i)?.[1]
    if (href !== undefined && !isSafeUrl(href, 'resource')) node.parentNode?.removeChild(node)
  }
}

function ensureCsp(doc: Document, isXml: boolean) {
  const root = doc.documentElement
  if (!root || root.localName.toLowerCase() !== 'html') return
  let head = doc.querySelector('head')
  if (!head) {
    head = isXml ? doc.createElementNS(XHTML_NS, 'head') : doc.createElement('head')
    root.insertBefore(head, root.firstChild)
  }
  for (const existing of Array.from(head.querySelectorAll(`meta[${CSP_META_ATTR}]`))) existing.remove()
  const meta = isXml ? doc.createElementNS(XHTML_NS, 'meta') : doc.createElement('meta')
  meta.setAttribute('http-equiv', 'Content-Security-Policy')
  meta.setAttribute('content', TRANSLATION_CSP)
  meta.setAttribute(CSP_META_ATTR, '')
  // Must precede every stylesheet and image so nothing loads before the policy applies.
  head.insertBefore(meta, head.firstChild)
}

export function isMarkupType(type: string | null | undefined): boolean {
  return type === XHTML || type === HTML || type === SVG
}

/**
 * Cleans one (X)HTML or SVG document and returns its serialisation. Throws when the document cannot
 * be parsed, so the caller refuses to render rather than showing something unchecked.
 */
export function sanitizeMarkup(source: string, type: string): string {
  const parseType = (type === HTML ? HTML : type === SVG ? SVG : XHTML) as DOMParserSupportedType
  let doc = new DOMParser().parseFromString(source, parseType)
  let isXml = parseType !== HTML
  if (isXml && doc.getElementsByTagName('parsererror').length > 0) {
    if (parseType === SVG) throw new Error('Invalid SVG document')
    // Foliate falls back to the HTML parser for broken XHTML; do the same so the result matches.
    doc = new DOMParser().parseFromString(source, HTML)
    isXml = false
  }
  const root = doc.documentElement
  if (!root) throw new Error('Empty document')
  removeUnsafeProcessingInstructions(doc)
  if (!sanitizeElement(root)) throw new Error('Blocked root element')
  walk(root)
  // Also strip xlink:href set through the namespace API that attribute names may hide.
  for (const element of Array.from(doc.querySelectorAll('*'))) {
    const xlink = element.getAttributeNS(XLINK_NS, 'href')
    if (xlink !== null && !isSafeUrl(xlink, element.localName === 'a' ? 'link' : 'resource') && !xlink.trim().startsWith('#')) {
      element.removeAttributeNS(XLINK_NS, 'href')
    }
  }
  ensureCsp(doc, isXml)
  if (!isXml) return `<!DOCTYPE html>\n${root.outerHTML}`
  return new XMLSerializer().serializeToString(doc)
}

/** Foliate loader event detail (`book.transformTarget` → `data`). */
interface LoaderDataDetail {
  data: unknown
  type: unknown
  readonly name?: string
}

interface LoaderLoadDetail {
  type?: string
  isScript?: boolean
  allow: unknown
}

async function toText(data: unknown): Promise<string | null> {
  const value = await data
  if (typeof value === 'string') return value
  if (value instanceof Blob) return value.text()
  return null
}

/** Transforms one loader payload: markup and CSS are cleaned, scripts are emptied. */
export async function transformResource(data: unknown, type: string): Promise<unknown> {
  if (/javascript|ecmascript/i.test(type)) return ''
  if (isMarkupType(type)) {
    const text = await toText(data)
    if (text === null) throw new Error('Unreadable document')
    return sanitizeMarkup(text, type)
  }
  if (type === CSS) {
    const text = await toText(data)
    return text === null ? '' : sanitizeCss(text)
  }
  return data
}

export interface SafeBook {
  transformTarget?: EventTarget
}

/**
 * Hooks the sanitiser into a Foliate EPUB before it renders anything. Returns false when the book
 * does not expose the loader hooks, in which case it must not be opened.
 */
export function installSafeTransform(book: SafeBook | null | undefined): boolean {
  const target = book?.transformTarget
  if (!target || typeof target.addEventListener !== 'function') return false
  target.addEventListener('load', (event) => {
    const detail = (event as CustomEvent<LoaderLoadDetail>).detail
    if (detail?.isScript) detail.allow = false
  })
  target.addEventListener('data', (event) => {
    const detail = (event as CustomEvent<LoaderDataDetail>).detail
    if (!detail) return
    const type = typeof detail.type === 'string' ? detail.type : ''
    detail.data = transformResource(detail.data, type)
  })
  return true
}

/** True when an iframe could run scripts; the translation pane refuses to show such a frame. */
export function frameAllowsScripts(frame: Element | null | undefined): boolean {
  if (!frame) return false
  const sandbox = frame.getAttribute('sandbox')
  if (sandbox === null) return true
  return sandbox.split(/\s+/).includes('allow-scripts')
}
