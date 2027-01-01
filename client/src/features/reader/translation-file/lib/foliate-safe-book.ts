import { frameAllowsScripts, installSafeTransform, type SafeBook } from './epub-sanitizer'

/** Loads Foliate's custom element once; the main reader may already have done it. */
export async function ensureFoliate(): Promise<void> {
  if (customElements.get('foliate-view')) return
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.type = 'module'
    script.src = '/assets/foliate/view.js'
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Failed to load foliate/view.js'))
    document.head.appendChild(script)
  })
  await customElements.whenDefined('foliate-view')
}

export interface FoliateTocItem {
  label?: string
  href?: string
  subitems?: FoliateTocItem[] | null
}

export interface SafeFoliateBook extends SafeBook {
  toc?: FoliateTocItem[]
  sections?: unknown[]
  rendition?: { layout?: string }
  destroy?: () => void
}

export class UnsafeBookError extends Error {
  constructor() {
    super('Translation file cannot be isolated')
    this.name = 'UnsafeBookError'
  }
}

type MakeBook = (file: File) => Promise<SafeFoliateBook>

/**
 * Builds the Foliate book for an attached EPUB with the sanitiser hooked in before any section is
 * turned into a blob. Refuses anything that is not an EPUB with loader hooks.
 */
export async function makeSafeEpubBook(bytes: ArrayBuffer, name: string): Promise<SafeFoliateBook> {
  await ensureFoliate()
  const makeBook = (window as unknown as { makeBook?: MakeBook }).makeBook
  if (typeof makeBook !== 'function') throw new UnsafeBookError()
  const book = await makeBook(new File([bytes], name, { type: 'application/epub+zip' }))
  if (!book || !Array.isArray(book.sections) || !installSafeTransform(book)) {
    book?.destroy?.()
    throw new UnsafeBookError()
  }
  return book
}

/** True when a rendered section frame is script-free, i.e. safe mode took effect. */
export function isIsolatedDocument(doc: Document | null | undefined): boolean {
  const frame = doc?.defaultView?.frameElement
  return Boolean(frame) && !frameAllowsScripts(frame)
}

export interface FlatTocEntry {
  label: string
  level: number
  href: string
}

export function flattenToc(items: FoliateTocItem[] | null | undefined, level = 0): FlatTocEntry[] {
  return (items ?? []).flatMap((item) => [
    ...(item.href ? [{ label: (item.label ?? '').trim(), level, href: item.href }] : []),
    ...flattenToc(item.subitems, level + 1),
  ])
}
