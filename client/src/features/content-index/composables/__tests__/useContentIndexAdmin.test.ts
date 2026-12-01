import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiMock = vi.hoisted(() => vi.fn<(input: string, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api: apiMock }))

import { useContentIndexAdmin } from '../useContentIndexAdmin'

const statusPayload = {
  libraryId: null,
  enabled: true,
  paused: false,
  counts: { indexed: 4, failed: 1 },
  embedCounts: { indexed: 4 },
  totalFiles: 5,
  processedFiles: 4,
  progressPercent: 80,
}
const filesPayload = {
  page: 1,
  pageSize: 20,
  total: 1,
  items: [
    {
      bookFileId: 10,
      bookId: 2,
      libraryId: 1,
      title: 'Broken',
      authors: [],
      format: 'pdf',
      status: 'failed',
      embedStatus: 'failed',
      attemptCount: 2,
      chunkCount: 0,
    },
  ],
}

function response(data: unknown): Response {
  return { ok: true, json: () => Promise.resolve(data) } as Response
}

describe('useContentIndexAdmin', () => {
  beforeEach(() => {
    apiMock.mockReset()
    apiMock.mockImplementation((input) => {
      if (input === '/api/v1/libraries') return Promise.resolve(response([]))
      if (input.startsWith('/api/v1/content-index/status')) return Promise.resolve(response(statusPayload))
      if (input.startsWith('/api/v1/content-index/files?')) return Promise.resolve(response(filesPayload))
      return Promise.resolve(response({ ok: true }))
    })
  })

  it('loads status, libraries and problem files', async () => {
    const admin = useContentIndexAdmin()
    await admin.initialize()

    expect(admin.status.value?.progressPercent).toBe(80)
    expect(admin.files.value).toHaveLength(1)
    expect(apiMock).toHaveBeenCalledWith('/api/v1/content-index/status', undefined)
    expect(apiMock).toHaveBeenCalledWith(expect.stringContaining('status=failed'), undefined)
  })

  it.each([
    ['startBackfill', '/api/v1/content-index/backfill'],
    ['pause', '/api/v1/content-index/pause'],
    ['resume', '/api/v1/content-index/resume'],
  ] as const)('posts %s', async (method, url) => {
    const admin = useContentIndexAdmin()
    await admin[method]()

    expect(apiMock).toHaveBeenCalledWith(url, { method: 'POST' })
  })

  it('retries a file and patches the feature setting', async () => {
    const admin = useContentIndexAdmin()
    await admin.initialize()
    await admin.retryFile(10)
    await admin.setFeatureEnabled(false)

    expect(apiMock).toHaveBeenCalledWith('/api/v1/content-index/files/10/retry', { method: 'POST' })
    expect(apiMock).toHaveBeenCalledWith('/api/v1/app-settings/content_search_enabled', expect.objectContaining({ method: 'PATCH' }))
  })
})
