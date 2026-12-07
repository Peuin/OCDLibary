import { computed, onScopeDispose, ref } from 'vue'
import { i18n } from '@/i18n'
import { errorMessage } from '@/lib/api-json'
import { translateBatch, type TranslationLanguage } from '../../parallel/api/translation.api'
import { translateWithGoogle } from '../services/google-translate'
import { translateWithAzure } from '../services/azure-translate'
import { SUPPORTED_LANGUAGES, TRANSLATION_CHAR_LIMIT } from '../services/translation.types'
import type { TranslationResult } from '../services/translation.types'

const STORAGE_KEY = 'translation_target_lang'
const DEFAULT_LANG = 'en'

function loadPersistedLang(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored && SUPPORTED_LANGUAGES.some((l) => l.code === stored)) {
      return stored
    }
  } catch {
    // localStorage unavailable (e.g. SSR or private mode)
  }
  return DEFAULT_LANG
}

function persistLang(code: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, code)
  } catch {
    // ignore
  }
}

export interface BatchSelectionOptions {
  bookFileId: number
  targetLang: string
  languages: TranslationLanguage[]
}

export function useTranslation(getBatchOptions?: () => BatchSelectionOptions | undefined) {
  const targetLang = ref(getBatchOptions?.()?.targetLang ?? loadPersistedLang())
  const supportedLanguages = computed(() => getBatchOptions?.()?.languages ?? SUPPORTED_LANGUAGES)
  let request: AbortController | undefined
  const loading = ref(false)
  const error = ref<string | null>(null)
  const result = ref<TranslationResult | null>(null)

  function setTargetLang(code: string): void {
    targetLang.value = code
    if (!getBatchOptions?.()) persistLang(code)
  }

  async function translate(text: string, lang: string): Promise<void> {
    const trimmed = text.trim()

    if (trimmed.length > TRANSLATION_CHAR_LIMIT) {
      error.value = `Selection is too long. Please select ${TRANSLATION_CHAR_LIMIT} characters or fewer.`
      result.value = null
      return
    }

    if (!trimmed) {
      error.value = 'Nothing to translate.'
      result.value = null
      return
    }

    loading.value = true
    error.value = null
    result.value = null

    const batch = getBatchOptions?.()
    if (batch) {
      const controller = new AbortController()
      request = controller
      try {
        const response = await translateBatch(
          { bookFileId: batch.bookFileId, targetLang: lang, segments: [{ id: 'selection', text: trimmed }] },
          controller.signal,
        )
        const translatedText = response.segments.find(({ id }) => id === 'selection')?.text
        if (controller.signal.aborted) return
        if (translatedText?.trim()) result.value = { translatedText, detectedSourceLang: '', provider: 'AI' }
        else error.value = i18n.global.t('reader.parallel.errors.translateFailed')
      } catch (reason) {
        if (!controller.signal.aborted) error.value = errorMessage(reason, 'reader.parallel.errors.translateFailed')
      } finally {
        if (request === controller) {
          request = undefined
          loading.value = false
        }
      }
      return
    }

    try {
      const res = await translateWithGoogle(trimmed, lang)
      result.value = res
    } catch {
      try {
        const res = await translateWithAzure(trimmed, lang)
        result.value = res
      } catch {
        error.value = 'Translation failed. Check your connection and try again.'
      }
    } finally {
      loading.value = false
    }
  }

  function reset(): void {
    request?.abort()
    request = undefined
    loading.value = false
    error.value = null
    result.value = null
  }

  onScopeDispose(reset)

  return {
    supportedLanguages,
    targetLang,
    loading,
    error,
    result,
    setTargetLang,
    translate,
    reset,
  }
}
