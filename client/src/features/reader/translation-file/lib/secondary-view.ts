import type { SecondaryTarget, SyncLocator } from './translation-sync-coordinator'
import type { OutlineEntry } from './translation-sync'
import type { FlatTocEntry } from './foliate-safe-book'

/** What the pane needs from whichever renderer shows the attachment. */
export interface SecondaryViewHandle {
  seek: (target: SecondaryTarget) => unknown
  prev: () => void
  next: () => void
  goToOutline: (entry: OutlineEntry) => void
}

export type SecondaryViewEmits = {
  ready: [handle: SecondaryViewHandle | null]
  relocate: [loc: SyncLocator]
  outline: [entries: OutlineEntry[]]
  failed: [code: 'OPEN_FAILED' | 'UNSAFE' | 'NOT_FOUND' | 'FORBIDDEN']
}

/** Resolves each TOC entry to the fraction where it starts, in parallel, tolerating failures. */
export async function resolveOutline(
  entries: FlatTocEntry[],
  fractionOf: (href: string) => Promise<number | null> | number | null,
): Promise<OutlineEntry[]> {
  return Promise.all(
    entries.map(async (entry) => {
      let fraction: number | null = null
      try {
        const value = await fractionOf(entry.href)
        fraction = typeof value === 'number' && Number.isFinite(value) ? value : null
      } catch {
        fraction = null
      }
      return { label: entry.label, level: entry.level, fraction, target: entry.href }
    }),
  )
}
