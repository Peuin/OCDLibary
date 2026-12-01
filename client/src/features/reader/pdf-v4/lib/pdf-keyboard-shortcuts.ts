export interface PdfLetterShortcutHandlers {
  toggleSidebar: () => void
  toggleSearch: () => void
  /** Return false when bookmarks are unavailable so the key is left alone. */
  toggleBookmark: () => boolean
  /** Return false when fullscreen is unsupported so the key is left alone. */
  toggleFullscreen: () => boolean
  toggleHelp: () => void
}

export function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).matches !== 'function') return false
  const element = target as HTMLElement
  return element.matches('input, textarea, select, [contenteditable="true"]') || element.isContentEditable === true
}

/**
 * Single-key PDF shortcuts (`t`, `s`, `b`, `f`, `?`), the PDF counterpart of the EPUB keys.
 * Returns true when the key was handled (and its default prevented). Modified keys and typing
 * in a field are ignored so Ctrl/Cmd+F, Ctrl/Cmd+C and text entry keep working.
 */
export function handlePdfLetterShortcut(event: KeyboardEvent, handlers: PdfLetterShortcutHandlers): boolean {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return false
  if (isTextEntryTarget(event.target)) return false

  switch (event.key) {
    case 't':
      handlers.toggleSidebar()
      break
    case 's':
      handlers.toggleSearch()
      break
    case 'b':
      if (!handlers.toggleBookmark()) return false
      break
    case 'f':
      if (!handlers.toggleFullscreen()) return false
      break
    case '?':
      handlers.toggleHelp()
      break
    default:
      return false
  }

  event.preventDefault()
  return true
}
