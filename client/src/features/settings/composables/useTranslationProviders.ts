import { computed, ref } from 'vue'
import {
  createTranslationProvider,
  deleteTranslationProvider,
  listTranslationProviders,
  testTranslationProvider,
  updateTranslationProvider,
  type TranslationProvider,
  type TranslationProviderInput,
  type TranslationProviderTestResult,
} from '@/features/reader/parallel/api/translation.api'

export interface TranslationProviderDraft {
  name: string
  baseUrl: string
  model: string
  apiKey: string
  maxConcurrency: number
  isDefault: boolean
}

export function emptyProviderDraft(): TranslationProviderDraft {
  return { name: '', baseUrl: '', model: '', apiKey: '', maxConcurrency: 2, isDefault: false }
}

export function draftFromProvider(provider: TranslationProvider): TranslationProviderDraft {
  return {
    name: provider.name,
    baseUrl: provider.baseUrl,
    model: provider.model,
    // The stored key never comes back to the browser, so an empty field on edit means "keep it".
    apiKey: '',
    maxConcurrency: provider.maxConcurrency,
    isDefault: provider.isDefault,
  }
}

export function isValidBaseUrl(value: string): boolean {
  try {
    const url = new URL(value.trim())
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/** The request body for a draft. A blank key is left out so the server keeps the stored one. */
export function providerPayload(draft: TranslationProviderDraft): TranslationProviderInput {
  const apiKey = draft.apiKey.trim()
  return {
    name: draft.name.trim(),
    baseUrl: draft.baseUrl.trim(),
    model: draft.model.trim(),
    maxConcurrency: draft.maxConcurrency,
    isDefault: draft.isDefault,
    ...(apiKey ? { apiKey } : {}),
  }
}

export function useTranslationProviders() {
  const providers = ref<TranslationProvider[]>([])
  const loading = ref(true)
  const loadFailed = ref(false)
  const testingId = ref<number | null>(null)
  const deletingId = ref<number | null>(null)
  const testResults = ref<Record<number, TranslationProviderTestResult>>({})

  const defaultProvider = computed(() => providers.value.find((provider) => provider.isDefault) ?? null)

  async function load() {
    loading.value = true
    loadFailed.value = false
    try {
      providers.value = await listTranslationProviders()
    } catch {
      loadFailed.value = true
    } finally {
      loading.value = false
    }
  }

  /** Only one provider is the default; the server enforces it, the list mirrors it without a reload. */
  function replace(updated: TranslationProvider) {
    const others = providers.value.filter((provider) => provider.id !== updated.id)
    const normalized = updated.isDefault ? others.map((provider) => (provider.isDefault ? { ...provider, isDefault: false } : provider)) : others
    const index = providers.value.findIndex((provider) => provider.id === updated.id)
    const next = [...normalized]
    next.splice(index === -1 ? next.length : index, 0, updated)
    providers.value = next
  }

  async function save(draft: TranslationProviderDraft, id?: number): Promise<TranslationProvider> {
    const payload = providerPayload(draft)
    const saved = id === undefined ? await createTranslationProvider(payload) : await updateTranslationProvider(id, payload)
    replace(saved)
    return saved
  }

  async function setDefault(provider: TranslationProvider) {
    replace(await updateTranslationProvider(provider.id, { isDefault: true }))
  }

  async function remove(provider: TranslationProvider) {
    deletingId.value = provider.id
    try {
      await deleteTranslationProvider(provider.id)
      providers.value = providers.value.filter((entry) => entry.id !== provider.id)
      testResults.value = Object.fromEntries(Object.entries(testResults.value).filter(([id]) => Number(id) !== provider.id))
    } finally {
      deletingId.value = null
    }
  }

  async function test(provider: TranslationProvider) {
    testingId.value = provider.id
    try {
      testResults.value = { ...testResults.value, [provider.id]: await testTranslationProvider(provider.id) }
    } catch (reason) {
      testResults.value = {
        ...testResults.value,
        [provider.id]: { ok: false, error: reason instanceof Error ? reason.message : null },
      }
    } finally {
      testingId.value = null
    }
  }

  return { providers, loading, loadFailed, testingId, deletingId, testResults, defaultProvider, load, save, setDefault, remove, test }
}
