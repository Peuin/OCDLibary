import { computed, onScopeDispose, ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { useDebounceFn, useLocalStorage } from '@vueuse/core'
import { Permission } from '@bookorbit/types'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import {
  getTranslationPreferences,
  getTranslationStatus,
  updateTranslationPreferences,
  type ParallelLayout,
  type TranslationPreferences,
  type TranslationStatus,
} from '../api/translation.api'
import { removeInterleavedTranslations } from '../lib/segment-extractor'
import {
  clampSplitRatio,
  createInterleavedProgressGuard,
  createParallelSync,
  resolveEffectiveLayout,
  type ParallelPosition,
} from '../lib/parallel-sync'
import { useSectionTranslator } from './useSectionTranslator'

export type ParallelTab = 'original' | 'translation'

export interface ParallelPaneHandle {
  goTo: (pos: ParallelPosition) => unknown
}

export interface PrimaryContent {
  doc: Document
  index: number
}

export interface ParallelReaderOptions {
  bookFileId: number
  /** False for formats other than EPUB and for an opened translation, where the feature stays hidden. */
  supported: MaybeRefOrGetter<boolean>
  isDesktop: MaybeRefOrGetter<boolean>
  allowInterleaved?: boolean
  sourceLang?: MaybeRefOrGetter<string | undefined>
  goPrimary?: (pos: ParallelPosition) => unknown
  getPrimaryContents?: () => PrimaryContent[]
}

const DEFAULT_PREFERENCES: TranslationPreferences = { targetLang: 'vi', layout: 'split', syncScroll: true }
const PREFERENCE_SAVE_DELAY_MS = 600

export function useParallelReader(options: ParallelReaderOptions) {
  const { hasPermission } = usePermissions()
  // Reading AI translations the server already made for this book only needs access to the book,
  // which opening the reader proves, and works with the provider switched off. Asking the provider
  // for new text needs both the AI permission and a configured provider.
  const status = shallowRef<TranslationStatus | null>(null)
  const canTranslate = computed(() => hasPermission(Permission.ReaderAiTranslate))
  const canGenerate = computed(() => canTranslate.value && status.value?.enabled === true)
  const reuseOnly = computed(() => !canGenerate.value)
  const enabled = ref(false)
  const layout = ref<ParallelLayout>(DEFAULT_PREFERENCES.layout)
  const targetLang = ref(DEFAULT_PREFERENCES.targetLang)
  const syncScroll = ref(DEFAULT_PREFERENCES.syncScroll)
  const activeTab = ref<ParallelTab>('original')
  const storedRatio = useLocalStorage('bookorbit.reader.parallelSplitRatio', 0.5)
  const splitRatio = computed({
    get: () => clampSplitRatio(storedRatio.value),
    set: (value: number) => {
      storedRatio.value = clampSplitRatio(value)
    },
  })
  let preferencesLoaded = false

  const languages = computed(() => status.value?.languages ?? [])
  const available = computed(() => toValue(options.supported) && status.value !== null && languages.value.length > 0)
  const effectiveLayout = computed(() =>
    resolveEffectiveLayout(layout.value === 'interleaved' && options.allowInterleaved === false ? 'split' : layout.value, toValue(options.isDesktop)),
  )
  const active = computed(() => available.value && enabled.value)
  const showPane = computed(() => active.value && effectiveLayout.value !== 'interleaved')
  const interleavedActive = computed(() => active.value && effectiveLayout.value === 'interleaved')
  const showTabs = computed(() => active.value && effectiveLayout.value === 'tabs')
  const paneVisible = computed(() => showPane.value && (effectiveLayout.value === 'split' || activeTab.value === 'translation'))

  let pane: ParallelPaneHandle | null = null
  const sync = createParallelSync({
    goPrimary: (pos) => options.goPrimary?.(pos),
    goSecondary: (pos) => pane?.goTo(pos),
    isEnabled: () => showPane.value && pane !== null,
    isTwoWay: () => syncScroll.value,
  })
  const progressGuard = createInterleavedProgressGuard()

  const interleaver = useSectionTranslator({
    bookFileId: options.bookFileId,
    targetLang,
    sourceLang: options.sourceLang,
    reuseOnly,
  })

  async function init() {
    if (!toValue(options.supported)) return
    try {
      status.value = await getTranslationStatus()
    } catch {
      status.value = null
      return
    }
    try {
      const preferences = await getTranslationPreferences()
      layout.value = preferences.layout
      syncScroll.value = preferences.syncScroll
      targetLang.value = preferences.targetLang
    } catch {
      // Defaults are fine; the first change the user makes writes a preference row.
    }
    if (!languages.value.some((language) => language.code === targetLang.value)) {
      targetLang.value = languages.value[0]?.code ?? DEFAULT_PREFERENCES.targetLang
    }
    preferencesLoaded = true
  }

  const savePreferences = useDebounceFn(async () => {
    try {
      await updateTranslationPreferences({ targetLang: targetLang.value, layout: layout.value, syncScroll: syncScroll.value })
    } catch {
      // A preference that fails to save only costs the user re-picking it next time.
    }
  }, PREFERENCE_SAVE_DELAY_MS)

  watch([targetLang, layout, syncScroll], () => {
    if (preferencesLoaded) void savePreferences()
  })

  function toggle() {
    if (!available.value) return
    enabled.value = !enabled.value
    if (enabled.value) activeTab.value = effectiveLayout.value === 'tabs' ? 'translation' : 'original'
  }

  function setLayout(next: ParallelLayout) {
    layout.value = next
  }

  function setTargetLang(next: string) {
    targetLang.value = next
  }

  function setSyncScroll(next: boolean) {
    syncScroll.value = next
  }

  function setActiveTab(next: ParallelTab) {
    activeTab.value = next
    if (next === 'translation') sync.alignSecondary()
  }

  function setSplitRatio(next: number) {
    splitRatio.value = next
  }

  function registerPane(handle: ParallelPaneHandle | null) {
    pane = handle
    if (handle) sync.alignSecondary()
  }

  function onPrimaryRelocate(pos: ParallelPosition | null | undefined) {
    sync.onPrimaryRelocate(pos)
  }

  function onSecondaryRelocate(pos: ParallelPosition | null | undefined) {
    sync.onSecondaryRelocate(pos)
  }

  /** What the progress tracker should save for a relocation of the original view. */
  function progressRelocate<T extends { cfi?: string | null; range?: Range | null }>(detail: T): T {
    return progressGuard.resolve(detail, interleavedActive.value)
  }

  function onPrimaryChapterLoad(doc: Document, index: number | undefined) {
    if (!interleavedActive.value || index === undefined) return
    void interleaver.translateDocument(doc, index, 'interleave')
  }

  function interleaveRenderedSections() {
    for (const content of options.getPrimaryContents?.() ?? []) void interleaver.translateDocument(content.doc, content.index, 'interleave')
  }

  function clearRenderedInterleave() {
    interleaver.abortAll()
    for (const content of options.getPrimaryContents?.() ?? []) removeInterleavedTranslations(content.doc)
  }

  watch(interleavedActive, (on) => {
    if (on) interleaveRenderedSections()
    else clearRenderedInterleave()
  })

  watch(targetLang, () => {
    if (!interleavedActive.value) return
    clearRenderedInterleave()
    interleaveRenderedSections()
  })

  onScopeDispose(() => sync.dispose())

  return {
    available,
    canTranslate,
    canGenerate,
    reuseOnly,
    status,
    languages,
    enabled,
    layout,
    effectiveLayout,
    targetLang,
    syncScroll,
    activeTab,
    splitRatio,
    showPane,
    showTabs,
    paneVisible,
    interleavedActive,
    interleaveError: interleaver.error,
    interleavePending: interleaver.pendingSections,
    interleaveSharedMissing: interleaver.sharedMissing,
    init,
    toggle,
    setLayout,
    setTargetLang,
    setSyncScroll,
    setActiveTab,
    setSplitRatio,
    registerPane,
    onPrimaryRelocate,
    onSecondaryRelocate,
    onPrimaryChapterLoad,
    progressRelocate,
  }
}

export type ParallelReader = ReturnType<typeof useParallelReader>
