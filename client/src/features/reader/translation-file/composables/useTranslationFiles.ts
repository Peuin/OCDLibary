import { computed, ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { SUPPORTED_LOCALES } from '@bookorbit/types'
import { formatLanguageName } from '@/i18n/formatters'
import { deleteTranslationFile, listTranslationFiles, TranslationFileError } from '../api/translation-files.api'
import type { TranslationFile, TranslationFileErrorCode } from '../api/translation-files.types'

/** Extra tags the library is likely to hold that are not UI locales (Latin for liturgical texts). */
const EXTRA_LANGUAGES = ['la', 'el', 'he']

export interface LanguageOption {
  code: string
  name: string
}

export function translationLanguageOptions(): LanguageOption[] {
  const codes = [...new Set<string>(['vi', 'en', ...SUPPORTED_LOCALES, ...EXTRA_LANGUAGES])]
  const collator = new Intl.Collator()
  const [first, second, ...rest] = codes.map((code) => ({ code, name: formatLanguageName(code) || code }))
  // Vietnamese and English first: the library's own readers and the usual source language.
  return [first as LanguageOption, second as LanguageOption, ...rest.sort((a, b) => collator.compare(a.name, b.name))]
}

export function languageLabel(code: string): string {
  return formatLanguageName(code) || code
}

/** "Tiếng Việt · Ấn bản 2024" style title for one attachment. */
export function translationFileTitle(file: Pick<TranslationFile, 'language' | 'label' | 'originalName'>): string {
  const language = languageLabel(file.language)
  return file.label ? `${language} · ${file.label}` : language
}

export function errorCodeOf(reason: unknown): TranslationFileErrorCode {
  return reason instanceof TranslationFileError ? reason.code : 'UNKNOWN'
}

/** The book's attached translations, shared by the Files tab and the reader. */
export function useTranslationFiles(bookId: MaybeRefOrGetter<number>, options: { immediate?: boolean } = {}) {
  const items = ref<TranslationFile[]>([])
  const canUpload = ref(false)
  const maxBytes = ref(0)
  const loading = ref(false)
  const loaded = ref(false)
  const error = shallowRef<TranslationFileErrorCode | null>(null)
  let controller: AbortController | null = null
  let sequence = 0

  const languages = computed(() => {
    const seen = new Map<string, number>()
    for (const item of items.value) seen.set(item.language, (seen.get(item.language) ?? 0) + 1)
    return [...seen.entries()].map(([code, count]) => ({ code, name: languageLabel(code), count }))
  })

  async function refresh() {
    controller?.abort()
    const current = new AbortController()
    controller = current
    const run = ++sequence
    loading.value = true
    error.value = null
    try {
      const list = await listTranslationFiles(toValue(bookId), current.signal)
      if (run !== sequence) return
      items.value = [...list.items].sort((a, b) => a.language.localeCompare(b.language) || b.createdAt.localeCompare(a.createdAt))
      canUpload.value = list.canUpload
      maxBytes.value = list.maxBytes
      loaded.value = true
    } catch (reason) {
      if (run !== sequence || current.signal.aborted) return
      error.value = errorCodeOf(reason)
    } finally {
      if (run === sequence) loading.value = false
    }
  }

  async function remove(id: string) {
    await deleteTranslationFile(toValue(bookId), id)
    items.value = items.value.filter((item) => item.id !== id)
  }

  function add(file: TranslationFile) {
    items.value = [file, ...items.value.filter((item) => item.id !== file.id)]
  }

  function abort() {
    controller?.abort()
    controller = null
  }

  if (options.immediate !== false) {
    watch(
      () => toValue(bookId),
      (id) => {
        if (Number.isFinite(id) && id > 0) void refresh()
      },
      { immediate: true },
    )
  }

  return { items, canUpload, maxBytes, loading, loaded, error, languages, refresh, remove, add, abort }
}

export type TranslationFilesState = ReturnType<typeof useTranslationFiles>
