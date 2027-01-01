import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import type { TranslationBatchRequest, TranslationBatchResponse } from '../../api/translation.api'
import { ApiError } from '@/lib/api-json'
import { clearTranslationSessionCache, useSectionTranslator } from '../useSectionTranslator'
import { SEGMENT_STATE_ATTR, TRANSLATION_ATTR } from '../../lib/segment-extractor'

function parse(body: string): Document {
  return new DOMParser().parseFromString(`<html><body>${body}</body></html>`, 'text/html')
}

function fakeTranslate(request: TranslationBatchRequest): TranslationBatchResponse {
  return { segments: request.segments.map((segment) => ({ id: segment.id, text: `[${request.targetLang}] ${segment.text}`, cached: false })) }
}

const generate = vi.fn<(request: TranslationBatchRequest, signal?: AbortSignal) => Promise<TranslationBatchResponse>>()

function setup(request = vi.fn<(request: TranslationBatchRequest, signal?: AbortSignal) => Promise<TranslationBatchResponse>>(), reuseOnly = false) {
  const targetLang = ref('vi')
  const scope = effectScope()
  const translator = scope.run(() =>
    useSectionTranslator({ bookFileId: 12, targetLang, reuseOnly, ...(reuseOnly ? { request: generate, reuseRequest: request } : { request }) }),
  )!
  return { translator, request, targetLang, scope }
}

describe('useSectionTranslator', () => {
  beforeEach(() => {
    clearTranslationSessionCache()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('translates every segment of a section in place', async () => {
    const { translator, request } = setup()
    request.mockImplementation(async (body) => fakeTranslate(body))
    const doc = parse('<h1>Title</h1><p>Body text</p>')

    await translator.translateDocument(doc, 2)

    expect(doc.querySelector('h1')!.textContent).toBe('[vi] Title')
    expect(doc.querySelector('p')!.textContent).toBe('[vi] Body text')
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0]![0]).toMatchObject({ bookFileId: 12, targetLang: 'vi' })
    expect(request.mock.calls[0]![0]).not.toHaveProperty('sourceLang')
  })

  it('sends a repeated text once and fills every copy', async () => {
    const { translator, request } = setup()
    request.mockImplementation(async (body) => fakeTranslate(body))
    const doc = parse('<p>Same</p><p>Same</p><p>Other</p>')

    await translator.translateDocument(doc, 0)

    expect(request.mock.calls[0]![0].segments.map((segment) => segment.text)).toEqual(['Same', 'Other'])
    expect([...doc.querySelectorAll('p')].map((p) => p.textContent)).toEqual(['[vi] Same', '[vi] Same', '[vi] Other'])
  })

  it('serves a section seen before from the session cache without calling the API', async () => {
    const { translator, request } = setup()
    request.mockImplementation(async (body) => fakeTranslate(body))
    await translator.translateDocument(parse('<p>Cached line</p>'), 0)

    const again = parse('<p>Cached line</p>')
    await translator.translateDocument(again, 0)

    expect(request).toHaveBeenCalledTimes(1)
    expect(again.querySelector('p')!.textContent).toBe('[vi] Cached line')
  })

  it('keys the cache by target language', async () => {
    const { translator, request, targetLang } = setup()
    request.mockImplementation(async (body) => fakeTranslate(body))
    await translator.translateDocument(parse('<p>Hello</p>'), 0)
    targetLang.value = 'fr'
    const doc = parse('<p>Hello</p>')
    await translator.translateDocument(doc, 0)

    expect(request).toHaveBeenCalledTimes(2)
    expect(doc.querySelector('p')!.textContent).toBe('[fr] Hello')
  })

  it('marks segments pending while waiting and clears the mark afterwards', async () => {
    const { translator, request } = setup()
    let release: (value: TranslationBatchResponse) => void = () => {}
    request.mockImplementation((body) => new Promise((resolve) => (release = () => resolve(fakeTranslate(body)))))
    const doc = parse('<p>Wait</p>')

    const done = translator.translateDocument(doc, 0)
    await Promise.resolve()
    expect(doc.querySelector('p')!.getAttribute(SEGMENT_STATE_ATTR)).toBe('pending')
    expect(translator.pendingSections.value).toBe(1)

    release(fakeTranslate({ bookFileId: 1, targetLang: 'vi', segments: [] }))
    await done
    expect(doc.querySelector('p')!.hasAttribute(SEGMENT_STATE_ATTR)).toBe(false)
    expect(translator.pendingSections.value).toBe(0)
  })

  it('splits a section into request-sized batches', async () => {
    const { translator, request } = setup()
    request.mockImplementation(async (body) => fakeTranslate(body))
    const doc = parse(Array.from({ length: 85 }, (_, index) => `<p>Line ${index}</p>`).join(''))

    await translator.translateDocument(doc, 0)

    expect(request.mock.calls.map((call) => call[0].segments.length)).toEqual([80, 5])
    expect(doc.querySelectorAll('p')[84]!.textContent).toBe('[vi] Line 84')
  })

  it('aborts the request for a section the reader has already left', async () => {
    const { translator, request } = setup()
    const signals: AbortSignal[] = []
    request.mockImplementation(
      (_body, signal) =>
        new Promise((_resolve, reject) => {
          signals.push(signal!)
          signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        }),
    )

    const first = translator.translateDocument(parse('<p>Section one</p>'), 1)
    await Promise.resolve()
    const second = translator.translateDocument(parse('<p>Section nine</p>'), 9)
    await Promise.resolve()

    expect(signals[0]!.aborted).toBe(true)
    await first
    expect(translator.error.value).toBeNull()
    translator.abortAll()
    await second
  })

  it('reports failures other than aborts and leaves the original text', async () => {
    const { translator, request } = setup()
    request.mockRejectedValue(new Error('429'))
    const doc = parse('<p>Original</p>')

    await translator.translateDocument(doc, 0)

    expect(translator.error.value).toBeInstanceOf(Error)
    expect(doc.querySelector('p')!.textContent).toBe('Original')
    expect(doc.querySelector('p')!.hasAttribute(SEGMENT_STATE_ATTR)).toBe(false)
  })

  it('interleaves translations under the original text', async () => {
    const { translator, request } = setup()
    request.mockImplementation(async (body) => fakeTranslate(body))
    const doc = parse('<p>Hello</p>')

    await translator.translateDocument(doc, 0, 'interleave')

    const p = doc.querySelector('p')!
    expect(p.firstChild!.nodeValue).toBe('Hello')
    expect(p.querySelector(`[${TRANSLATION_ATTR}]`)!.textContent).toBe('[vi] Hello')
  })

  it('rejoins a long paragraph that had to be split across request items', async () => {
    const { translator, request } = setup()
    request.mockImplementation(async (body) => fakeTranslate(body))
    const sentence = `${'word '.repeat(150).trim()}. `
    const doc = parse(`<p>${sentence.repeat(6)}</p>`)

    await translator.translateDocument(doc, 0)

    const sent = request.mock.calls[0]![0].segments
    expect(sent.length).toBeGreaterThan(1)
    for (const item of sent) expect(item.text.length).toBeLessThanOrEqual(4000)
    expect(doc.querySelector('p')!.textContent!.startsWith('[vi] word')).toBe(true)
  })

  it('prefetches the next section into the cache without rendering it', async () => {
    const { translator, request } = setup()
    request.mockImplementation(async (body) => fakeTranslate(body))
    const next = parse('<p>Next chapter</p>')

    await translator.prefetch(4, async () => next)
    await translator.prefetch(4, async () => next)

    expect(request).toHaveBeenCalledTimes(1)
    expect(next.querySelector('p')!.textContent).toBe('Next chapter')

    const shown = parse('<p>Next chapter</p>')
    await translator.translateDocument(shown, 4)
    expect(request).toHaveBeenCalledTimes(1)
    expect(shown.querySelector('p')!.textContent).toBe('[vi] Next chapter')
  })
  describe('for a reader who may only reuse shared translations', () => {
    function readerSetup() {
      return setup(vi.fn<(request: TranslationBatchRequest, signal?: AbortSignal) => Promise<TranslationBatchResponse>>(), true)
    }

    beforeEach(() => {
      generate.mockReset()
    })

    it('asks only the cache-only endpoint, never the provider one', async () => {
      const { translator, request } = readerSetup()
      request.mockImplementation(async (body) => ({
        segments: body.segments.map((segment) => ({ id: segment.id, text: segment.text, cached: false })),
      }))

      await translator.translateDocument(parse('<p>Fresh</p>'), 0)

      expect(request).toHaveBeenCalledTimes(1)
      expect(request.mock.calls[0]![0]).toMatchObject({ bookFileId: 12, targetLang: 'vi', segments: [{ text: 'Fresh' }] })
      expect(generate).not.toHaveBeenCalled()
    })

    it('shows what the server already has for the book and leaves the rest as written', async () => {
      const { translator, request } = readerSetup()
      request.mockImplementation(async (body) => ({
        segments: body.segments.map((segment) => ({ id: segment.id, text: `[vi] ${segment.text}`, cached: segment.text === 'Shared' })),
      }))
      const doc = parse('<p>Shared</p><p>Fresh</p>')

      await translator.translateDocument(doc, 0)

      expect([...doc.querySelectorAll('p')].map((p) => p.textContent)).toEqual(['[vi] Shared', 'Fresh'])
      expect(doc.querySelectorAll(`[${SEGMENT_STATE_ATTR}]`)).toHaveLength(0)
      expect(translator.sharedMissing.value).toBe(true)
      expect(translator.error.value).toBeNull()
    })

    it('treats a refusal as nothing shared yet, not as an error, and does not ask again for the same text', async () => {
      const { translator, request } = readerSetup()
      request.mockRejectedValue(new ApiError('forbidden', 403, null, null))
      const doc = parse('<p>Fresh</p>')

      await translator.translateDocument(doc, 0)
      await translator.translateDocument(parse('<p>Fresh</p>'), 1)

      expect(doc.querySelector('p')!.textContent).toBe('Fresh')
      expect(translator.error.value).toBeNull()
      expect(translator.sharedMissing.value).toBe(true)
      expect(request).toHaveBeenCalledTimes(1)
    })

    it('still reports other failures', async () => {
      const { translator, request } = readerSetup()
      request.mockRejectedValue(new ApiError('boom', 500, null, null))

      await translator.translateDocument(parse('<p>Fresh</p>'), 0)

      expect(translator.error.value).toBeInstanceOf(ApiError)
    })

    it('asks again after the language or permission changes', async () => {
      const { translator, request } = readerSetup()
      request.mockRejectedValue(new ApiError('forbidden', 403, null, null))
      await translator.translateDocument(parse('<p>Fresh</p>'), 0)
      translator.resetUnavailable()
      expect(translator.sharedMissing.value).toBe(false)
      await translator.translateDocument(parse('<p>Fresh</p>'), 0)
      expect(request).toHaveBeenCalledTimes(2)
    })
  })

  it('applies new translations for a reader allowed to translate, cached or not', async () => {
    const { translator, request } = setup()
    request.mockImplementation(async (body) => fakeTranslate(body))
    const doc = parse('<p>Fresh</p>')
    await translator.translateDocument(doc, 0)
    expect(doc.querySelector('p')!.textContent).toBe('[vi] Fresh')
    expect(translator.sharedMissing.value).toBe(false)
  })
})
