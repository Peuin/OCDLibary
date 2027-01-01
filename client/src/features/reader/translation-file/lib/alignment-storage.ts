import type { AlignmentState } from './translation-sync-coordinator'

/**
 * Alignment is remembered for the reading session only (Peuin, decision 5). The key names every
 * input the mapping depends on, so a different original, a replaced translation or another user
 * never inherits an offset that was measured for something else.
 */
export interface AlignmentKey {
  userId: number | string | null | undefined
  bookId: number
  sourceFileId: number
  /** Changes when the original file is replaced; size or hash, whatever the caller has. */
  sourceVersion?: string | number | null
  attachmentId: string
  /** Changes when the attachment content changes. */
  attachmentVersion?: string | number | null
}

const PREFIX = 'bo.translationFile.alignment.v1'

export function alignmentStorageKey(key: AlignmentKey): string {
  return [PREFIX, key.userId ?? 'anon', key.bookId, key.sourceFileId, key.sourceVersion ?? '-', key.attachmentId, key.attachmentVersion ?? '-']
    .map((part) => encodeURIComponent(String(part)))
    .join(':')
}

function storage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

export function loadAlignment(key: AlignmentKey): Partial<AlignmentState> | null {
  const raw = storage()?.getItem(alignmentStorageKey(key))
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<AlignmentState>
    const out: Partial<AlignmentState> = {}
    if (typeof value.locked === 'boolean') out.locked = value.locked
    if (typeof value.offset === 'number' && Number.isFinite(value.offset)) out.offset = value.offset
    if (value.pdfMode === 'page' || value.pdfMode === 'ratio') out.pdfMode = value.pdfMode
    return out
  } catch {
    return null
  }
}

export function saveAlignment(key: AlignmentKey, state: AlignmentState): void {
  try {
    storage()?.setItem(alignmentStorageKey(key), JSON.stringify(state))
  } catch {
    // Full or disabled storage only costs re-aligning next time.
  }
}

export function clearAlignment(key: AlignmentKey): void {
  try {
    storage()?.removeItem(alignmentStorageKey(key))
  } catch {
    // Nothing to clear.
  }
}
