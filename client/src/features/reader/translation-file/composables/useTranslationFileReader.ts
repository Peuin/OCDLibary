import { computed, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import { clampSplitRatio } from '../../parallel/lib/parallel-sync'
import type { TranslationFile, TranslationFileFormat } from '../api/translation-files.types'
import type { AlignmentKey } from '../lib/alignment-storage'
import { useTranslationFiles } from './useTranslationFiles'

export type TranslationSource = 'off' | 'ai' | 'file'
export type TranslationFileTab = 'original' | 'translation'

export interface TranslationFileReaderOptions {
  bookId: number
  sourceFileId: number
  originalFormat: TranslationFileFormat
  /** False in peek mode, for an opened AI translation, or any format other than EPUB/PDF. */
  supported: MaybeRefOrGetter<boolean>
  isDesktop: MaybeRefOrGetter<boolean>
  /** `?translationFile=` from the Files tab: open beside this attachment straight away. */
  initialFileId?: string | null
  userId?: MaybeRefOrGetter<number | string | null | undefined>
  sourceVersion?: MaybeRefOrGetter<string | number | null | undefined>
}

/**
 * Reader state for the "Tệp dịch" source. Works without any AI provider or AI permission: the
 * list endpoint alone decides what is shown. Never sends the attachment anywhere but the pane.
 */
export function useTranslationFileReader(options: TranslationFileReaderOptions) {
  const files = useTranslationFiles(options.bookId, { immediate: false })
  const active = ref(false)
  const selectedId = ref<string | null>(null)
  const activeTab = ref<TranslationFileTab>('original')
  // Same stored ratio as the AI split, so the divider stays where the reader left it.
  const storedRatio = useLocalStorage('bookorbit.reader.parallelSplitRatio', 0.5)
  const splitRatio = computed({
    get: () => clampSplitRatio(storedRatio.value),
    set: (value: number) => {
      storedRatio.value = clampSplitRatio(value)
    },
  })

  const supported = computed(() => toValue(options.supported))
  const hasFiles = computed(() => files.items.value.length > 0)
  /** The source picker appears once there is something to read or something the reader may attach. */
  const menuAvailable = computed(() => supported.value && files.loaded.value && (hasFiles.value || files.canUpload.value))
  const selectedFile = computed<TranslationFile | null>(() => files.items.value.find((file) => file.id === selectedId.value) ?? null)
  const selectedLanguage = computed(() => selectedFile.value?.language ?? files.items.value[0]?.language ?? null)
  const editions = computed(() => files.items.value.filter((file) => file.language === selectedLanguage.value))
  const layout = computed<'split' | 'tabs'>(() => (toValue(options.isDesktop) ? 'split' : 'tabs'))
  const showPane = computed(() => supported.value && active.value && selectedFile.value !== null)
  const showTabs = computed(() => showPane.value && layout.value === 'tabs')
  const paneVisible = computed(() => showPane.value && (layout.value === 'split' || activeTab.value === 'translation'))

  function firstOfLanguage(language: string | null): TranslationFile | null {
    return files.items.value.find((file) => file.language === language) ?? null
  }

  function select(id: string) {
    if (!files.items.value.some((file) => file.id === id)) return
    selectedId.value = id
  }

  function selectLanguage(language: string) {
    const file = firstOfLanguage(language)
    if (file) selectedId.value = file.id
  }

  function activate(id?: string | null) {
    if (!supported.value) return false
    const target = (id && files.items.value.find((file) => file.id === id)) || selectedFile.value || files.items.value[0] || null
    if (!target) return false
    selectedId.value = target.id
    active.value = true
    activeTab.value = layout.value === 'tabs' ? 'translation' : 'original'
    return true
  }

  function deactivate() {
    active.value = false
    activeTab.value = 'original'
  }

  function setActiveTab(tab: TranslationFileTab) {
    activeTab.value = tab
  }

  function setSplitRatio(ratio: number) {
    splitRatio.value = ratio
  }

  function alignmentKey(file: TranslationFile): AlignmentKey {
    return {
      userId: toValue(options.userId),
      bookId: options.bookId,
      sourceFileId: options.sourceFileId,
      sourceVersion: toValue(options.sourceVersion),
      attachmentId: file.id,
      attachmentVersion: `${file.sizeBytes}-${file.createdAt}`,
    }
  }

  async function init() {
    if (!supported.value) return
    await files.refresh()
    if (options.initialFileId && files.items.value.some((file) => file.id === options.initialFileId)) activate(options.initialFileId)
  }

  // An attachment deleted while open only closes the pane; it never falls back to AI.
  watch(
    () => files.items.value.map((file) => file.id).join(','),
    () => {
      if (selectedId.value && !files.items.value.some((file) => file.id === selectedId.value)) {
        selectedId.value = null
        deactivate()
      }
    },
  )

  return {
    files,
    active,
    selectedId,
    selectedFile,
    selectedLanguage,
    editions,
    hasFiles,
    menuAvailable,
    layout,
    activeTab,
    splitRatio,
    showPane,
    showTabs,
    paneVisible,
    init,
    select,
    selectLanguage,
    activate,
    deactivate,
    setActiveTab,
    setSplitRatio,
    alignmentKey,
  }
}

export type TranslationFileReader = ReturnType<typeof useTranslationFileReader>

export interface AiSourceControls {
  available: Ref<boolean>
  enabled: Ref<boolean>
  /** Flips the AI pane; must not cancel background book translation jobs. */
  toggle: () => void
}

/** The current source, derived so AI and File can never both be on. */
export function currentSource(ai: Pick<AiSourceControls, 'enabled'> | null, file: Pick<TranslationFileReader, 'active'>): TranslationSource {
  if (file.active.value) return 'file'
  if (ai?.enabled.value) return 'ai'
  return 'off'
}

/**
 * Switches source. Turning AI off goes through its own toggle, which aborts the pane's requests and
 * removes interleaved paragraphs; turning File on never starts AI, and failures never fall back to it.
 */
export function switchTranslationSource(next: TranslationSource, ai: AiSourceControls | null, file: TranslationFileReader, fileId?: string | null) {
  if (next === 'file') {
    if (ai?.enabled.value) ai.toggle()
    file.activate(fileId)
    return
  }
  file.deactivate()
  if (next === 'ai') {
    if (ai && ai.available.value && !ai.enabled.value) ai.toggle()
    return
  }
  if (ai?.enabled.value) ai.toggle()
}

/** Keeps the two sources exclusive when the AI menu's own switch is used. */
export function bindExclusiveSources(ai: AiSourceControls, file: TranslationFileReader) {
  // Sync, so a quick off→on flip between ticks still closes the file pane.
  watch(
    ai.enabled,
    (on) => {
      if (on && file.active.value) file.deactivate()
    },
    { flush: 'sync' },
  )
}
