import { api } from '@/lib/api'
import type { IntroSnapshot, IntroSectionKey } from './model'
import { t, type Label } from './editorLocale'
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    const labels: Record<number, Label> = {
      400: 'badData',
      401: 'expired',
      403: 'denied',
      404: 'badData',
      409: 'badData',
      413: 'size',
      415: 'imageError',
      422: 'badData',
      429: 'rate',
    }
    super(t(labels[status] ?? 'failed'))
  }
}
const admin = '/api/v1/intro/admin'
const library = '/api/v1/hoa-thien-lien'
export const imageUrl = ({ id }: { id: string }) => admin + '/media/' + encodeURIComponent(id)
async function request<T>(url: string, method = 'GET', value?: unknown): Promise<T> {
  const init: RequestInit = { method, cache: 'no-store' }
  if (value instanceof FormData) init.body = value
  else if (value) {
    init.headers = { 'Content-Type': 'application/json' }
    init.body = JSON.stringify(value)
  }
  const response = await api(url, init)
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    throw new ApiError(response.status, error?.code ?? error?.errorCode ?? '')
  }
  return response.json()
}
export const read = () => request<IntroSnapshot>(admin)
export const write = ({ revision, sections }: IntroSnapshot, key?: IntroSectionKey) =>
  key
    ? request<IntroSnapshot>(admin + '/sections/' + key, 'PUT', { revision, value: sections[key] })
    : request<IntroSnapshot>(admin, 'PUT', { revision, sections })
export type Asset = { id: string | number; format?: string; title?: string | null; description?: string | null }
export const list = (external: boolean, page: number) =>
  request<{ items: Asset[]; total: number }>((external ? library + '?folder=hinh-anh&' : admin + '/media?') + 'page=' + page + '&size=24')
export const thumb = (id: Asset['id']) => (typeof id === 'number' ? library + '/' + id + '/thumbnail' : imageUrl({ id }))
export async function stage(source: File | string | number) {
  if (typeof source === 'string') return source
  const body = new FormData()
  if (typeof source === 'object') body.append('file', source)
  return (
    await (typeof source === 'number'
      ? request<{ id: string }>(admin + '/media/import', 'POST', { sourceId: source })
      : request<{ id: string }>(admin + '/media', 'POST', body))
  ).id
}
