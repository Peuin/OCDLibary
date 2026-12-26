import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_HOA_THIEN_LIEN_IMAGE_BYTES, type HoaThienLienDetails } from '@bookorbit/types'
import { useHoaThienLien } from '../useHoaThienLien'

const api = vi.hoisted(() => vi.fn<(input: string, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api }))

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status })
}

const image = { id: 1, originalFileName: 'sen.png', format: 'png', width: 10, height: 10, fileSize: 5, createdAt: '2026-01-01T00:00:00Z' }

describe('useHoaThienLien', () => {
  beforeEach(() => api.mockReset())

  it('loads one page', async () => {
    api.mockResolvedValue(json({ items: [image], total: 30, page: 0, size: 24 }))
    const store = useHoaThienLien()
    await store.load()
    expect(api).toHaveBeenCalledWith('/api/v1/hoa-thien-lien?folder=hoa-thien-lien&page=0&size=24')
    expect(store.images.value).toEqual([image])
    expect(store.pageCount.value).toBe(2)
  })

  it('reports each rejected file and reloads after a partial success', async () => {
    const huge = new File([], 'huge.png')
    Object.defineProperty(huge, 'size', { value: MAX_HOA_THIEN_LIEN_IMAGE_BYTES + 1 })
    api
      .mockResolvedValueOnce(json(image, 201))
      .mockResolvedValueOnce(json({}, 409))
      .mockResolvedValueOnce(json({}, 400))
      .mockResolvedValueOnce(json({ items: [image], total: 1, page: 0, size: 24 }))
    const store = useHoaThienLien()

    const failures = await store.upload([new File(['a'], 'ok.png'), new File(['b'], 'dup.png'), new File(['c'], 'bad.png'), huge])

    expect(failures).toEqual([
      { fileName: 'dup.png', reason: 'duplicate' },
      { fileName: 'bad.png', reason: 'unsupported' },
      { fileName: 'huge.png', reason: 'tooLarge' },
    ])
    expect(store.images.value).toEqual([image])
    expect(store.uploading.value).toBe(false)
  })

  it('steps back when the last page empties after a delete', async () => {
    const store = useHoaThienLien()
    api.mockResolvedValueOnce(json({ items: [image], total: 25, page: 1, size: 24 }))
    await store.load(1)
    api
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ items: [], total: 24, page: 1, size: 24 }))
      .mockResolvedValueOnce(json({ items: [image], total: 24, page: 0, size: 24 }))

    expect(await store.remove(1)).toBe(true)
    expect(store.page.value).toBe(0)
    expect(store.images.value).toEqual([image])
    expect(store.loading.value).toBe(false)
  })

  it('saves texts and refreshes only that image', async () => {
    const store = useHoaThienLien()
    api.mockResolvedValueOnce(json({ items: [image, { ...image, id: 2 }], total: 2, page: 0, size: 24 }))
    await store.load()
    const details: HoaThienLienDetails = { title: 'New title', description: 'Text', date: '13/12' }
    api.mockResolvedValueOnce(json({ ...image, ...details }))
    expect(await store.updateDetails(1, details)).toBe(true)
    expect(api.mock.calls.at(-1)![1]?.method).toBe('PATCH')
    expect(JSON.parse(String(api.mock.calls.at(-1)![1]?.body))).toEqual(details)
    expect(store.images.value.map((item) => item.title)).toEqual(['New title', undefined])
  })

  it('lists and uploads within its own folder', async () => {
    api.mockResolvedValueOnce(json(image, 201)).mockResolvedValueOnce(json({ items: [image], total: 1, page: 0, size: 24 }))
    await useHoaThienLien('hinh-anh').upload([new File(['a'], 'a.png')])
    expect(api.mock.calls.map(([url]) => url)).toEqual([
      '/api/v1/hoa-thien-lien/upload?folder=hinh-anh',
      '/api/v1/hoa-thien-lien?folder=hinh-anh&page=0&size=24',
    ])
  })

  it('flags a failed load', async () => {
    api.mockResolvedValue(json({}, 500))
    const store = useHoaThienLien()
    await store.load()
    expect(store.loadFailed.value).toBe(true)
  })
})
