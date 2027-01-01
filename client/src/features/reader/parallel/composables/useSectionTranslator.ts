import { onScopeDispose, ref, toValue, type MaybeRefOrGetter } from 'vue'
import { ApiError } from '@/lib/api-json'
import { reuseTranslationBatch, translateBatch, type TranslationBatchRequest, type TranslationBatchResponse } from '../api/translation.api'
import {
  appendInterleavedTranslation,
  applySegmentTranslation,
  chunkForRequests,
  extractSegments,
  SEGMENT_STATE_ATTR,
  splitLongText,
  type Segment,
  type TextItem,
} from '../lib/segment-extractor'

export type TranslateMode = 'replace' | 'interleave'

type BatchRequester = (request: TranslationBatchRequest, signal?: AbortSignal) => Promise<TranslationBatchResponse>

export interface SectionTranslatorOptions {
  bookFileId: MaybeRefOrGetter<number>
  targetLang: MaybeRefOrGetter<string>
  sourceLang?: MaybeRefOrGetter<string | undefined>
  /** Asks the provider for new text. Used only when `reuseOnly` is false. */
  request?: BatchRequester
  /** Reads shared translations from the server cache. Used only when `reuseOnly` is true. */
  reuseRequest?: BatchRequester
  /**
   * True for a reader who may read the book but not start AI translation. Only translations the
   * server already has for this book are shown; anything it would have to translate stays as the
   * original text, and a refusal for those is not an error.
   */
  reuseOnly?: MaybeRefOrGetter<boolean>
  /** Called whenever translated text replaced original text in a rendered section, e.g. to re-anchor after the reflow. */
  onApplied?: (doc: Document, sectionIndex: number) => void
}

const SESSION_CACHE_LIMIT = 5000
/** Shared by every reader in the tab, so the split pane and interleaved mode reuse each other's work. */
const sessionCache = new Map<string, string>()

function cacheKey(targetLang: string, text: string): string {
  return `${targetLang}\u0000${text}`
}

function remember(key: string, value: string) {
  if (sessionCache.has(key)) sessionCache.delete(key)
  sessionCache.set(key, value)
  if (sessionCache.size > SESSION_CACHE_LIMIT) {
    const oldest = sessionCache.keys().next().value
    if (oldest !== undefined) sessionCache.delete(oldest)
  }
}

export function clearTranslationSessionCache() {
  sessionCache.clear()
}

function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 403)
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException ? error.name === 'AbortError' : (error as { name?: string } | null)?.name === 'AbortError'
}

interface InFlight {
  controller: AbortController
  doc: Document
  sectionIndex: number
}

export function useSectionTranslator(options: SectionTranslatorOptions) {
  const generateRequest = options.request ?? translateBatch
  const reuseRequest = options.reuseRequest ?? reuseTranslationBatch
  const pendingSections = ref(0)
  const error = ref<unknown>(null)
  /** Set once a reuse-only reader meets text that has no shared translation yet. */
  const sharedMissing = ref(false)
  /** Text a reuse-only reader cannot get translated, so it is not asked for again on every page. */
  const unavailable = new Set<string>()
  const reuseOnly = () => toValue(options.reuseOnly ?? false)
  // A reader without the AI permission never reaches the provider endpoint, only the cache-only one.
  const request: BatchRequester = (body, signal) => (reuseOnly() ? reuseRequest(body, signal) : generateRequest(body, signal))
  const inFlight = new Set<InFlight>()
  let prefetchController: AbortController | null = null
  const prefetched = new Set<string>()

  function lookup(text: string): string | undefined {
    return sessionCache.get(cacheKey(toValue(options.targetLang), text))
  }

  /**
   * Translates unique texts that are not cached yet and calls `onText` as each request returns, so
   * the reader fills in page by page instead of waiting for the whole section.
   */
  async function translateTexts(texts: string[], signal: AbortSignal, onText?: (text: string, translated: string) => void) {
    const targetLang = toValue(options.targetLang)
    const missing = [...new Set(texts)].filter((text) => {
      const key = cacheKey(targetLang, text)
      return !sessionCache.has(key) && !unavailable.has(key)
    })
    if (missing.length === 0) return

    const pieces = new Map<string, { text: string; parts: (string | null)[] }>()
    const items: TextItem[] = []
    missing.forEach((text, textIndex) => {
      const parts = splitLongText(text)
      pieces.set(String(textIndex), { text, parts: parts.map(() => null) })
      parts.forEach((part, partIndex) => items.push({ id: `${textIndex}.${partIndex}`, text: part }))
    })

    const markUnavailable = (ids: Iterable<string>) => {
      for (const id of ids) {
        const entry = pieces.get(id.split('.')[0] ?? '')
        if (entry) unavailable.add(cacheKey(targetLang, entry.text))
      }
      sharedMissing.value = true
    }

    for (const batch of chunkForRequests(items)) {
      signal.throwIfAborted()
      let response: TranslationBatchResponse
      try {
        response = await request(
          {
            bookFileId: toValue(options.bookFileId),
            targetLang,
            ...(toValue(options.sourceLang) ? { sourceLang: toValue(options.sourceLang) } : {}),
            segments: batch,
          },
          signal,
        )
      } catch (reason) {
        if (!reuseOnly() || !isForbidden(reason)) throw reason
        markUnavailable(batch.map((item) => item.id))
        continue
      }
      const answered = new Set<string>()
      for (const result of response.segments) {
        const [textIndex, partIndex] = result.id.split('.')
        const entry = textIndex !== undefined ? pieces.get(textIndex) : undefined
        const part = Number(partIndex)
        if (!entry || !Number.isInteger(part) || part < 0 || part >= entry.parts.length) continue
        // A reuse-only reader shows shared translations only, never text the server made up for them.
        if (reuseOnly() && result.cached !== true) continue
        answered.add(result.id)
        entry.parts[part] = result.text
        if (entry.parts.every((value) => value !== null)) {
          const translated = entry.parts.join(' ')
          remember(cacheKey(targetLang, entry.text), translated)
          onText?.(entry.text, translated)
        }
      }
      if (reuseOnly()) {
        const unanswered = batch.filter((item) => !answered.has(item.id)).map((item) => item.id)
        if (unanswered.length > 0) markUnavailable(unanswered)
      }
    }
  }

  function abortStale(sectionIndex: number) {
    for (const job of inFlight) {
      const detached = !job.doc.defaultView
      if (detached || Math.abs(job.sectionIndex - sectionIndex) > 1) job.controller.abort()
    }
  }

  function applyTranslation(segment: Segment, translated: string, mode: TranslateMode) {
    if (mode === 'interleave') appendInterleavedTranslation(segment.element, translated)
    else applySegmentTranslation(segment.element, translated)
    segment.element.removeAttribute(SEGMENT_STATE_ATTR)
  }

  /**
   * Translates one rendered section in place. Cached text is applied at once; the rest is marked
   * pending so the pane can dim it until its translation arrives.
   */
  async function translateDocument(doc: Document, sectionIndex: number, mode: TranslateMode = 'replace'): Promise<void> {
    abortStale(sectionIndex)
    const segments = extractSegments(doc, sectionIndex)
    if (segments.length === 0) return

    const byText = new Map<string, Segment[]>()
    for (const segment of segments) {
      const cached = lookup(segment.text)
      if (cached !== undefined) {
        applyTranslation(segment, cached, mode)
        continue
      }
      if (mode === 'replace') segment.element.setAttribute(SEGMENT_STATE_ATTR, 'pending')
      const group = byText.get(segment.text)
      if (group) group.push(segment)
      else byText.set(segment.text, [segment])
    }
    if (byText.size === 0) return

    const job: InFlight = { controller: new AbortController(), doc, sectionIndex }
    inFlight.add(job)
    pendingSections.value++
    try {
      await translateTexts([...byText.keys()], job.controller.signal, (text, translated) => {
        for (const segment of byText.get(text) ?? []) applyTranslation(segment, translated, mode)
        options.onApplied?.(doc, sectionIndex)
      })
      error.value = null
    } catch (reason) {
      if (!isAbortError(reason)) error.value = reason
    } finally {
      for (const group of byText.values()) for (const segment of group) segment.element.removeAttribute(SEGMENT_STATE_ATTR)
      inFlight.delete(job)
      pendingSections.value--
    }
  }

  /** Warms the cache for a section that is not on screen yet. Nothing is rendered. */
  async function prefetch(sectionIndex: number, loadDocument: () => Promise<Document | null | undefined>): Promise<void> {
    const key = `${toValue(options.targetLang)}:${sectionIndex}`
    if (prefetched.has(key)) return
    prefetched.add(key)
    prefetchController?.abort()
    const controller = new AbortController()
    prefetchController = controller
    try {
      const doc = await loadDocument()
      if (!doc || controller.signal.aborted) return
      const texts = extractSegments(doc, sectionIndex).map((segment) => segment.text)
      await translateTexts(texts, controller.signal)
    } catch (reason) {
      prefetched.delete(key)
      if (!isAbortError(reason)) error.value = reason
    } finally {
      if (prefetchController === controller) prefetchController = null
    }
  }

  function abortAll() {
    for (const job of inFlight) job.controller.abort()
    prefetchController?.abort()
    prefetchController = null
    prefetched.clear()
  }

  /** Forgets what was unavailable, e.g. after the reader's permissions or language changed. */
  function resetUnavailable() {
    unavailable.clear()
    sharedMissing.value = false
  }

  onScopeDispose(abortAll)

  return { translateDocument, prefetch, translateTexts, lookup, abortAll, resetUnavailable, pendingSections, error, sharedMissing }
}
