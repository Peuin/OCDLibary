import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import * as translationApi from '../../api/translation.api'
import { useParallelReader, type PrimaryContent } from '../useParallelReader'
import type { ParallelPosition } from '../../lib/parallel-sync'
import { TRANSLATION_ATTR } from '../../lib/segment-extractor'
import { clearTranslationSessionCache } from '../useSectionTranslator'

const permissions = vi.hoisted(() => ({ granted: new Set<string>(['reader_ai_translate']) }))

vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: (name: string) => permissions.granted.has(name) }),
}))

const STATUS = {
  enabled: true,
  languages: [
    { code: 'vi', name: 'Vietnamese' },
    { code: 'fr', name: 'French' },
  ],
}

function setup(options: { supported?: boolean; desktop?: boolean; contents?: PrimaryContent[] } = {}) {
  const isDesktop = ref(options.desktop ?? true)
  const goPrimary = vi.fn<(pos: ParallelPosition) => unknown>()
  const scope = effectScope()
  const reader = scope.run(() =>
    useParallelReader({
      bookFileId: 12,
      supported: options.supported ?? true,
      isDesktop,
      goPrimary,
      getPrimaryContents: () => options.contents ?? [],
    }),
  )!
  return { reader, isDesktop, goPrimary, scope }
}

describe('useParallelReader', () => {
  beforeEach(() => {
    permissions.granted = new Set(['reader_ai_translate'])
    localStorage.clear()
    clearTranslationSessionCache()
    vi.spyOn(translationApi, 'getTranslationStatus').mockResolvedValue(STATUS)
    vi.spyOn(translationApi, 'getTranslationPreferences').mockResolvedValue({ targetLang: 'fr', layout: 'split', syncScroll: true })
    vi.spyOn(translationApi, 'updateTranslationPreferences').mockImplementation(async (preferences) => preferences)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('is available once the server enables translation for a permitted user', async () => {
    const { reader, scope } = setup()
    expect(reader.available.value).toBe(false)
    await reader.init()
    expect(reader.available.value).toBe(true)
    expect(reader.targetLang.value).toBe('fr')
    scope.stop()
  })

  it('lets a reader without the ReaderAiTranslate permission read shared translations only', async () => {
    permissions.granted = new Set()
    const { reader, scope } = setup()
    await reader.init()
    expect(translationApi.getTranslationStatus).toHaveBeenCalledTimes(1)
    expect(reader.available.value).toBe(true)
    expect(reader.canTranslate.value).toBe(false)
    expect(reader.reuseOnly.value).toBe(true)
    reader.toggle()
    expect(reader.enabled.value).toBe(true)
    expect(reader.showPane.value).toBe(true)
    scope.stop()
  })

  it('lets a permitted reader ask for new translations', async () => {
    const { reader, scope } = setup()
    await reader.init()
    expect(reader.reuseOnly.value).toBe(false)
    expect(reader.canGenerate.value).toBe(true)
    scope.stop()
  })

  it('interleaves only shared text for a reader without the permission, leaving the rest as written', async () => {
    permissions.granted = new Set()
    const doc = new DOMParser().parseFromString('<html><body><p>Shared line</p><p>New line</p></body></html>', 'text/html')
    const generate = vi.spyOn(translationApi, 'translateBatch')
    const batch = vi.spyOn(translationApi, 'reuseTranslationBatch').mockImplementation(async (request) => ({
      segments: request.segments.map((segment) => ({ id: segment.id, text: `[vi] ${segment.text}`, cached: segment.text === 'Shared line' })),
    }))
    vi.mocked(translationApi.getTranslationPreferences).mockResolvedValue({ targetLang: 'vi', layout: 'interleaved', syncScroll: true })
    const { reader, scope } = setup({ contents: [{ doc, index: 0 }] })
    await reader.init()
    reader.toggle()
    await nextTick()
    await vi.waitFor(() => expect(batch).toHaveBeenCalled())
    await vi.waitFor(() => expect(doc.querySelectorAll(`[${TRANSLATION_ATTR}]`)).toHaveLength(1))
    expect(doc.querySelector(`[${TRANSLATION_ATTR}]`)?.textContent).toBe('[vi] Shared line')
    expect(reader.interleaveSharedMissing.value).toBe(true)
    expect(generate).not.toHaveBeenCalled()
    scope.stop()
  })

  it('reads shared translations only while the provider is switched off, even with the AI permission', async () => {
    vi.mocked(translationApi.getTranslationStatus).mockResolvedValue({ ...STATUS, enabled: false })
    const doc = new DOMParser().parseFromString('<html><body><p>Shared line</p><p>New line</p></body></html>', 'text/html')
    const generate = vi.spyOn(translationApi, 'translateBatch')
    const reuse = vi.spyOn(translationApi, 'reuseTranslationBatch').mockImplementation(async (request) => ({
      segments: request.segments.map((segment) => ({ id: segment.id, text: `[vi] ${segment.text}`, cached: segment.text === 'Shared line' })),
    }))
    vi.mocked(translationApi.getTranslationPreferences).mockResolvedValue({ targetLang: 'vi', layout: 'interleaved', syncScroll: true })
    const { reader, scope } = setup({ contents: [{ doc, index: 0 }] })
    await reader.init()

    expect(reader.available.value).toBe(true)
    expect(reader.canTranslate.value).toBe(true)
    expect(reader.canGenerate.value).toBe(false)
    expect(reader.reuseOnly.value).toBe(true)
    reader.toggle()
    expect(reader.enabled.value).toBe(true)
    await vi.waitFor(() => expect(doc.querySelectorAll(`[${TRANSLATION_ATTR}]`)).toHaveLength(1))
    expect(doc.querySelector(`[${TRANSLATION_ATTR}]`)?.textContent).toBe('[vi] Shared line')
    expect(reuse).toHaveBeenCalled()
    expect(generate).not.toHaveBeenCalled()
    scope.stop()
  })

  it('stays hidden when the translation status cannot be loaded', async () => {
    vi.mocked(translationApi.getTranslationStatus).mockRejectedValue(new Error('offline'))
    const { reader, scope } = setup()
    await reader.init()
    expect(reader.available.value).toBe(false)
    reader.toggle()
    expect(reader.enabled.value).toBe(false)
    scope.stop()
  })

  it('stays hidden when the server offers no language', async () => {
    vi.mocked(translationApi.getTranslationStatus).mockResolvedValue({ enabled: false, languages: [] })
    const { reader, scope } = setup()
    await reader.init()
    expect(reader.available.value).toBe(false)
    scope.stop()
  })

  it('stays hidden for unsupported books such as an opened translation', async () => {
    const { reader, scope } = setup({ supported: false })
    await reader.init()
    expect(reader.available.value).toBe(false)
    expect(translationApi.getTranslationStatus).not.toHaveBeenCalled()
    scope.stop()
  })

  it('falls back to the first offered language when the saved one is not offered', async () => {
    vi.mocked(translationApi.getTranslationPreferences).mockResolvedValue({ targetLang: 'xx', layout: 'tabs', syncScroll: false })
    const { reader, scope } = setup()
    await reader.init()
    expect(reader.targetLang.value).toBe('vi')
    expect(reader.layout.value).toBe('tabs')
    expect(reader.syncScroll.value).toBe(false)
    scope.stop()
  })

  it('shows two columns on desktop and tabs on phones', async () => {
    const { reader, isDesktop, scope } = setup()
    await reader.init()
    reader.toggle()
    expect(reader.showPane.value).toBe(true)
    expect(reader.effectiveLayout.value).toBe('split')
    expect(reader.paneVisible.value).toBe(true)
    expect(reader.showTabs.value).toBe(false)

    isDesktop.value = false
    expect(reader.effectiveLayout.value).toBe('tabs')
    expect(reader.showTabs.value).toBe(true)
    expect(reader.paneVisible.value).toBe(false)
    reader.setActiveTab('translation')
    expect(reader.paneVisible.value).toBe(true)
    scope.stop()
  })

  it('needs no pane in interleaved mode', async () => {
    const { reader, scope } = setup()
    await reader.init()
    reader.setLayout('interleaved')
    reader.toggle()
    expect(reader.showPane.value).toBe(false)
    expect(reader.interleavedActive.value).toBe(true)
    scope.stop()
  })

  it('saves preference changes, debounced', async () => {
    vi.useFakeTimers()
    const { reader, scope } = setup()
    await reader.init()
    reader.setTargetLang('vi')
    reader.setLayout('tabs')
    await nextTick()
    await vi.advanceTimersByTimeAsync(1000)
    expect(translationApi.updateTranslationPreferences).toHaveBeenCalledTimes(1)
    expect(translationApi.updateTranslationPreferences).toHaveBeenCalledWith({ targetLang: 'vi', layout: 'tabs', syncScroll: true })
    scope.stop()
  })

  it('drives the registered pane from the original relocations', async () => {
    const { reader, scope } = setup()
    await reader.init()
    reader.toggle()
    const goTo = vi.fn<(pos: ParallelPosition) => unknown>()
    reader.registerPane({ goTo })
    reader.onPrimaryRelocate({ fraction: 0.4, cfi: 'epubcfi(/6/8!/4/2)' })
    await Promise.resolve()
    expect(goTo).toHaveBeenCalledWith({ fraction: 0.4, cfi: 'epubcfi(/6/8!/4/2)' })
    scope.stop()
  })

  it('interleaves the rendered sections when turned on and removes them when turned off', async () => {
    vi.spyOn(translationApi, 'translateBatch').mockImplementation(async (request) => ({
      segments: request.segments.map((segment) => ({ id: segment.id, text: `vi:${segment.text}`, cached: false })),
    }))
    const doc = new DOMParser().parseFromString('<html><body><p>Hello</p></body></html>', 'text/html')
    const { reader, scope } = setup({ contents: [{ doc, index: 0 }] })
    await reader.init()
    reader.setLayout('interleaved')
    reader.toggle()
    await nextTick()
    await vi.waitFor(() => expect(doc.querySelector(`[${TRANSLATION_ATTR}]`)?.textContent).toBe('vi:Hello'))

    reader.toggle()
    await nextTick()
    expect(doc.querySelector(`[${TRANSLATION_ATTR}]`)).toBeNull()
    scope.stop()
  })
})
