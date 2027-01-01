/**
 * Client for `/api/v1/intro` (SPEC SCRUM-129 §4). Reader calls (`R`) need a session; admin calls
 * (`A`) also need ManageAppSettings without DemoRestricted, which the server enforces. The editor
 * reuses the admin helpers directly, so every endpoint of the contract lives here.
 */
import type { HoaThienLienFolder, HoaThienLienImage, HoaThienLienImagePage } from '@bookorbit/types'
import { api } from '@/lib/api'
import { i18n } from '@/i18n'
import type {
  IntroCommunityResponse,
  IntroMediaAsset,
  IntroMediaPage,
  IntroPageCommunity,
  IntroReadSnapshot,
  IntroSectionKey,
  IntroSections,
  IntroSnapshot,
} from './introTypes'

export const INTRO_ENDPOINT = '/api/v1/intro'

/** Error codes the server sends in the body of a 409. */
export const INTRO_CONFLICT = 'INTRO_CONFLICT'
export const INTRO_DUPLICATE_ID = 'INTRO_DUPLICATE_ID'

interface IntroErrorBody {
  code?: unknown
  errorCode?: unknown
  currentRevision?: unknown
  message?: unknown
}

/**
 * A failed intro request. `code` is the server's stable code (`INTRO_CONFLICT`, ...); `message` is
 * always client copy, never the server's English text, so it is safe to show.
 */
export class IntroApiError extends Error {
  readonly status: number
  readonly code: string | null
  readonly currentRevision: number | null

  constructor(message: string, status: number, code: string | null, currentRevision: number | null) {
    super(message)
    this.name = 'IntroApiError'
    this.status = status
    this.code = code
    this.currentRevision = currentRevision
  }

  get isConflict(): boolean {
    return this.status === 409 && this.code === INTRO_CONFLICT
  }
}

const STATUS_MESSAGES: Record<number, string> = {
  400: 'intro.errors.invalid',
  403: 'intro.errors.forbidden',
  404: 'intro.errors.notFound',
  409: 'intro.errors.conflict',
  413: 'intro.errors.tooLarge',
  415: 'intro.errors.unsupportedType',
  422: 'intro.errors.unprocessable',
  429: 'intro.errors.rateLimited',
  503: 'intro.errors.unavailable',
}

async function introError(response: Response): Promise<IntroApiError> {
  const body = (await response.json().catch(() => null)) as IntroErrorBody | null
  const rawCode = body?.code ?? body?.errorCode
  const code = typeof rawCode === 'string' ? rawCode : null
  const currentRevision = typeof body?.currentRevision === 'number' ? body.currentRevision : null
  const key = code === INTRO_DUPLICATE_ID ? 'intro.errors.duplicateId' : (STATUS_MESSAGES[response.status] ?? 'intro.errors.generic')
  return new IntroApiError(i18n.global.t(key), response.status, code, currentRevision)
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await api(`${INTRO_ENDPOINT}${path}`, init)
  if (!response.ok) throw await introError(response)
  return (await response.json()) as T
}

function json(method: 'POST' | 'PUT' | 'PATCH', payload: unknown, signal?: AbortSignal): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal }
}

// ── Reader (R) ──────────────────────────────────────────────────────────────

/** `GET /` — visible sections only, community summaries, revision 0 while the DB holds defaults. */
export function fetchIntro(signal?: AbortSignal): Promise<IntroReadSnapshot> {
  return request<IntroReadSnapshot>('', { signal })
}

/** `GET /communities/:id` — full popup details. 404 when the community or the section is hidden. */
export function fetchIntroCommunity(id: string, signal?: AbortSignal): Promise<IntroCommunityResponse> {
  return request<IntroCommunityResponse>(`/communities/${encodeURIComponent(id)}`, { signal })
}

/** `GET /media/:uuid` — a saved, visible image. Session cookie auth, like the gallery files. */
export function introMediaUrl(id: string): string {
  return `${INTRO_ENDPOINT}/media/${encodeURIComponent(id)}`
}

/** Folder of Settings → Hình ảnh that section 5 shows as its gallery. */
export const INTRO_GALLERY_FOLDER: HoaThienLienFolder = 'hinh-anh'
/** The server's largest page; the gallery shows one page, newest first like the settings grid. */
export const INTRO_GALLERY_LIMIT = 100

/**
 * `GET /api/v1/hoa-thien-lien?folder=hinh-anh`: the Settings → Hình ảnh library that section 5
 * mirrors, so adding, editing or removing a picture there changes the intro page on its next load.
 */
export async function fetchIntroGalleryImages(signal?: AbortSignal): Promise<HoaThienLienImage[]> {
  const response = await api(`/api/v1/hoa-thien-lien?folder=${INTRO_GALLERY_FOLDER}&page=0&size=${INTRO_GALLERY_LIMIT}`, { signal })
  if (!response.ok) throw await introError(response)
  const page = (await response.json()) as HoaThienLienImagePage
  return Array.isArray(page.items) ? page.items : []
}

// ── Admin (A) ───────────────────────────────────────────────────────────────

/** `GET /admin` — all seven keys, hidden ones included, full details. */
export function fetchIntroAdmin(signal?: AbortSignal): Promise<IntroSnapshot> {
  return request<IntroSnapshot>('/admin', { signal })
}

/** `PUT /admin` — save the whole page in one transaction. */
export function saveIntro(revision: number, sections: IntroSections): Promise<IntroSnapshot> {
  return request<IntroSnapshot>('/admin', json('PUT', { revision, sections }))
}

/** `PUT /admin/sections/:key` — replace one section, items included. Also used by "restore defaults". */
export function saveIntroSection<K extends IntroSectionKey>(key: K, revision: number, value: IntroSections[K]): Promise<IntroSnapshot> {
  return request<IntroSnapshot>(`/admin/sections/${key}`, json('PUT', { revision, value }))
}

/** `POST /admin/communities` — the client picks a UUID v4 id; the row goes last. */
export function createIntroCommunity(revision: number, item: IntroPageCommunity): Promise<IntroSnapshot> {
  return request<IntroSnapshot>('/admin/communities', json('POST', { revision, item }))
}

/** `PATCH /admin/communities/:id` — at least one field besides `id`; `schedule` replaces the array. */
export function patchIntroCommunity(id: string, revision: number, changes: Partial<Omit<IntroPageCommunity, 'id'>>): Promise<IntroSnapshot> {
  return request<IntroSnapshot>(`/admin/communities/${encodeURIComponent(id)}`, json('PATCH', { revision, changes }))
}

/** `DELETE /admin/communities/:id?revision=n` — drops the row and its image ref, renumbers the rest. */
export function deleteIntroCommunity(id: string, revision: number): Promise<IntroSnapshot> {
  const query = new URLSearchParams({ revision: String(revision) })
  return request<IntroSnapshot>(`/admin/communities/${encodeURIComponent(id)}?${query}`, { method: 'DELETE' })
}

/** `GET /admin/media?page&size` — manifest, attached and the actor's staged images, newest first. */
export function listIntroAdminMedia(page = 0, size = 24, signal?: AbortSignal): Promise<IntroMediaPage> {
  const query = new URLSearchParams({ page: String(page), size: String(Math.min(48, Math.max(1, size))) })
  return request<IntroMediaPage>(`/admin/media?${query}`, { signal })
}

/** `POST /admin/media/import` — an independent WebP copy of a `hinh-anh` gallery image. */
export function importIntroMedia(sourceId: number): Promise<IntroMediaAsset> {
  return request<IntroMediaAsset>('/admin/media/import', json('POST', { sourceId }))
}

/** `POST /admin/media` — multipart, one `file` field. Staged until a save attaches it. */
export function uploadIntroMedia(file: File, signal?: AbortSignal): Promise<IntroMediaAsset> {
  const body = new FormData()
  body.append('file', file)
  return request<IntroMediaAsset>('/admin/media', { method: 'POST', body, signal })
}

/** `GET /admin/media/:uuid` — preview of a manifest, attached or own staged image. */
export function introAdminMediaUrl(id: string): string {
  return `${INTRO_ENDPOINT}/admin/media/${encodeURIComponent(id)}`
}

/** True for an abort from an `AbortController`, which callers treat as "nothing happened". */
export function isAbortError(reason: unknown): boolean {
  return reason instanceof DOMException ? reason.name === 'AbortError' : reason instanceof Error && reason.name === 'AbortError'
}
