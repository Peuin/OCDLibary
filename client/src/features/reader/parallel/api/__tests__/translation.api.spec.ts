import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api }))

import { reuseTranslationBatch, translateBatch } from '../translation.api'

const REQUEST = { bookFileId: 12, targetLang: 'vi', sourceLang: 'en', segments: [{ id: '0.0', text: 'Hello' }] }
const RESPONSE = { segments: [{ id: '0.0', text: 'Xin chào', cached: true }] }

describe('translation batch endpoints', () => {
  beforeEach(() => {
    api.mockReset()
    api.mockImplementation(async () => new Response(JSON.stringify(RESPONSE), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  })

  it('reads shared translations from the cache-only endpoint with the same batch body', async () => {
    await expect(reuseTranslationBatch(REQUEST)).resolves.toEqual(RESPONSE)
    const [url, init] = api.mock.calls[0]!
    expect(url).toBe('/api/v1/translation/batch/reuse')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual(REQUEST)
  })

  it('keeps new translations on the provider endpoint', async () => {
    await translateBatch(REQUEST)
    expect(api.mock.calls[0]![0]).toBe('/api/v1/translation/batch')
  })
})
