import { ref } from 'vue'
import type { TranslationAutoSettings, TranslationAutoSettingsInput } from '@bookorbit/types'
import { apiJson } from '@/lib/api-json'
import {
  backfillTranslationLibrary,
  estimateTranslationBackfill,
  getTranslationAutoSettings,
  updateTranslationAutoSettings,
} from '@/features/reader/parallel/api/translation.api'

export const MIN_QUEUE_LIMIT = 1
export const MAX_QUEUE_LIMIT = 50
const USER_SEARCH_PAGE_SIZE = 20

export interface RunAsCandidate {
  id: number
  label: string
}

interface UserRow {
  id: number
  username: string
  name?: string | null
}

export function clampQueueLimit(value: unknown): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return 3
  return Math.min(MAX_QUEUE_LIMIT, Math.max(MIN_QUEUE_LIMIT, Math.round(parsed)))
}

/** One page of the user roster; the server still decides whether the account may translate. */
export async function searchRunAsCandidates(search: string): Promise<RunAsCandidate[]> {
  const params = new URLSearchParams({ page: '0', pageSize: String(USER_SEARCH_PAGE_SIZE) })
  if (search.trim()) params.set('search', search.trim())
  const data = await apiJson<{ users?: UserRow[]; items?: UserRow[] } | UserRow[]>(
    `/api/v1/users?${params.toString()}`,
    undefined,
    'settings.admin.translation.auto.userSearchFailed',
  )
  const rows = Array.isArray(data) ? data : (data.users ?? data.items ?? [])
  return rows.map((row) => ({ id: row.id, label: row.name ? `${row.name} (${row.username})` : row.username }))
}

export function useTranslationAutoSettings() {
  const settings = ref<TranslationAutoSettings | null>(null)
  const loading = ref(true)
  const loadFailed = ref(false)
  const saving = ref(false)
  const backfilling = ref(false)

  async function load() {
    loading.value = true
    loadFailed.value = false
    try {
      settings.value = await getTranslationAutoSettings()
    } catch {
      loadFailed.value = true
    } finally {
      loading.value = false
    }
  }

  async function save(input: TranslationAutoSettingsInput) {
    saving.value = true
    try {
      settings.value = await updateTranslationAutoSettings(input)
      return settings.value
    } finally {
      saving.value = false
    }
  }

  function estimateBackfill() {
    return estimateTranslationBackfill()
  }

  async function backfill() {
    backfilling.value = true
    try {
      const result = await backfillTranslationLibrary()
      settings.value = await getTranslationAutoSettings()
      return result
    } finally {
      backfilling.value = false
    }
  }

  return { settings, loading, loadFailed, saving, backfilling, load, save, estimateBackfill, backfill }
}
