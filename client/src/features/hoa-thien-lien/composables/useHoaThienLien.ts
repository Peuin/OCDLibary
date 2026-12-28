import { computed, ref } from 'vue'
import {
  HOA_THIEN_LIEN_MIME_TYPES,
  MAX_HOA_THIEN_LIEN_IMAGE_BYTES,
  type HoaThienLienDetails,
  type HoaThienLienFolder,
  type HoaThienLienImage,
  type HoaThienLienImagePage,
} from '@bookorbit/types'
import { api } from '@/lib/api'

const ENDPOINT = '/api/v1/hoa-thien-lien'
const PAGE_SIZE = 24

export async function patchImageDetails(id: number, details: HoaThienLienDetails): Promise<HoaThienLienImage | null> {
  const res = await api(`${ENDPOINT}/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(details),
  })
  if (!res.ok) return null
  return res.json()
}

export const HOA_THIEN_LIEN_ACCEPT = Object.values(HOA_THIEN_LIEN_MIME_TYPES).join(',')

export type HoaThienLienUploadError = 'tooLarge' | 'duplicate' | 'unsupported' | 'failed'

export interface HoaThienLienUploadFailure {
  fileName: string
  reason: HoaThienLienUploadError
}

export function hoaThienLienImageUrl(id: number): string {
  return `${ENDPOINT}/${id}/file`
}

export function hoaThienLienThumbnailUrl(id: number): string {
  return `${ENDPOINT}/${id}/thumbnail`
}

export function useHoaThienLien(folder: HoaThienLienFolder = 'hoa-thien-lien') {
  const images = ref<HoaThienLienImage[]>([])
  const total = ref(0)
  const page = ref(0)
  const loading = ref(false)
  const loadFailed = ref(false)
  const uploading = ref(false)
  const uploadDone = ref(0)
  const uploadTotal = ref(0)

  const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))

  let latestLoad = 0

  async function load(targetPage = page.value): Promise<void> {
    const requestId = ++latestLoad
    loading.value = true
    loadFailed.value = false
    try {
      const res = await api(`${ENDPOINT}?folder=${folder}&page=${targetPage}&size=${PAGE_SIZE}`)
      if (!res.ok) throw new Error('load failed')
      const data: HoaThienLienImagePage = await res.json()
      if (requestId !== latestLoad) return

      const lastPage = Math.max(0, Math.ceil(data.total / PAGE_SIZE) - 1)
      if (targetPage > lastPage) {
        await load(lastPage)
        return
      }
      images.value = data.items
      total.value = data.total
      page.value = targetPage
    } catch {
      if (requestId === latestLoad) loadFailed.value = true
    } finally {
      if (requestId === latestLoad) loading.value = false
    }
  }

  async function uploadOne(file: File): Promise<HoaThienLienUploadError | null> {
    if (file.size > MAX_HOA_THIEN_LIEN_IMAGE_BYTES) return 'tooLarge'
    const body = new FormData()
    body.append('file', file)
    try {
      const res = await api(`${ENDPOINT}/upload?folder=${folder}`, { method: 'POST', body })
      if (res.ok) return null
      if (res.status === 409) return 'duplicate'
      return res.status === 400 ? 'unsupported' : 'failed'
    } catch {
      return 'failed'
    }
  }

  async function upload(files: File[]): Promise<HoaThienLienUploadFailure[]> {
    if (uploading.value || files.length === 0) return []
    const failures: HoaThienLienUploadFailure[] = []
    uploading.value = true
    uploadDone.value = 0
    uploadTotal.value = files.length
    try {
      for (const file of files) {
        const reason = await uploadOne(file)
        if (reason) failures.push({ fileName: file.name, reason })
        uploadDone.value++
      }
    } finally {
      uploading.value = false
    }
    if (failures.length < files.length) await load(0)
    return failures
  }

  async function updateDetails(id: number, details: HoaThienLienDetails): Promise<boolean> {
    try {
      const updated = await patchImageDetails(id, details)
      if (!updated) return false
      images.value = images.value.map((image) => (image.id === id ? updated : image))
      return true
    } catch {
      return false
    }
  }

  async function remove(id: number): Promise<boolean> {
    try {
      const res = await api(`${ENDPOINT}/${id}`, { method: 'DELETE' })
      if (!res.ok && res.status !== 404) return false
    } catch {
      return false
    }
    await load()
    return true
  }

  return { images, total, page, pageCount, loading, loadFailed, uploading, uploadDone, uploadTotal, load, upload, updateDetails, remove }
}
