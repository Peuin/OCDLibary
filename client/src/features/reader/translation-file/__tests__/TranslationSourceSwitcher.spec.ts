import { enableAutoUnmount, flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { effectScope, nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TranslationSourceMenu from '../components/TranslationSourceMenu.vue'
import {
  bindExclusiveSources,
  currentSource,
  switchTranslationSource,
  useTranslationFileReader,
  type AiSourceControls,
} from '../composables/useTranslationFileReader'
import type { TranslationFile, TranslationFileList } from '../api/translation-files.types'

const { listTranslationFiles } = vi.hoisted(() => ({ listTranslationFiles: vi.fn<(bookId: number) => Promise<TranslationFileList>>() }))
vi.mock('../api/translation-files.api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/translation-files.api')>()),
  listTranslationFiles,
}))

function file(overrides: Partial<TranslationFile> = {}): TranslationFile {
  return {
    id: 'vi-1',
    bookId: 8,
    language: 'vi',
    label: null,
    originalName: 'vi.epub',
    format: 'epub',
    sizeBytes: 10,
    createdAt: '2027-01-01T00:00:00Z',
    canDownload: true,
    canDelete: false,
    ...overrides,
  }
}

function makeAi(available: boolean, enabled = false) {
  const state = { available: ref(available), enabled: ref(enabled) }
  const toggle = vi.fn<() => void>(() => {
    state.enabled.value = !state.enabled.value
  })
  return { ...state, toggle } satisfies AiSourceControls
}

function setup(options: { isDesktop?: boolean; initialFileId?: string | null; supported?: boolean } = {}) {
  const scope = effectScope()
  const reader = scope.run(() =>
    useTranslationFileReader({
      bookId: 8,
      sourceFileId: 21,
      originalFormat: 'epub',
      supported: () => options.supported ?? true,
      isDesktop: () => options.isDesktop ?? true,
      initialFileId: options.initialFileId ?? null,
      userId: () => 4,
    }),
  )!
  return { reader, scope }
}

enableAutoUnmount(afterEach)

describe('Reader translation source (Tắt / Dịch bằng AI / Tệp dịch)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('works without any AI provider: the file source opens on its own', async () => {
    listTranslationFiles.mockResolvedValue({ items: [file()], canUpload: false, maxBytes: 0 })
    const { reader, scope } = setup()
    await reader.init()
    const ai = makeAi(false)
    expect(reader.menuAvailable.value).toBe(true)

    switchTranslationSource('file', ai, reader)
    expect(currentSource(ai, reader)).toBe('file')
    expect(reader.showPane.value).toBe(true)
    expect(ai.toggle).not.toHaveBeenCalled()

    switchTranslationSource('ai', ai, reader)
    // AI is unavailable: the pane closes and nothing falls back to AI.
    expect(currentSource(ai, reader)).toBe('off')
    expect(ai.toggle).not.toHaveBeenCalled()
    scope.stop()
  })

  it('switching AI → File turns the AI pane off (its own toggle aborts requests and interleaving)', async () => {
    listTranslationFiles.mockResolvedValue({ items: [file()], canUpload: false, maxBytes: 0 })
    const { reader, scope } = setup()
    await reader.init()
    const ai = makeAi(true, true)
    scope.run(() => bindExclusiveSources(ai, reader))

    switchTranslationSource('file', ai, reader)
    expect(ai.toggle).toHaveBeenCalledTimes(1)
    expect(ai.enabled.value).toBe(false)
    expect(currentSource(ai, reader)).toBe('file')

    // Turning AI back on from its own menu closes the file pane.
    ai.enabled.value = true
    await nextTick()
    expect(reader.active.value).toBe(false)
    expect(currentSource(ai, reader)).toBe('ai')

    switchTranslationSource('off', ai, reader)
    expect(currentSource(ai, reader)).toBe('off')
    scope.stop()
  })

  it('opens straight on the attachment named by the Files tab link', async () => {
    listTranslationFiles.mockResolvedValue({ items: [file(), file({ id: 'en-1', language: 'en' })], canUpload: false, maxBytes: 0 })
    const { reader, scope } = setup({ initialFileId: 'en-1', isDesktop: false })
    await reader.init()
    expect(reader.selectedFile.value?.id).toBe('en-1')
    expect(reader.showTabs.value).toBe(true)
    expect(reader.activeTab.value).toBe('translation')
    expect(reader.paneVisible.value).toBe(true)
    reader.setActiveTab('original')
    expect(reader.paneVisible.value).toBe(false)
    expect(reader.showPane.value).toBe(true)
    scope.stop()
  })

  it('closes the pane without falling back to AI when the open attachment disappears', async () => {
    listTranslationFiles.mockResolvedValue({ items: [file()], canUpload: false, maxBytes: 0 })
    const { reader, scope } = setup()
    await reader.init()
    reader.activate('vi-1')
    listTranslationFiles.mockResolvedValue({ items: [], canUpload: false, maxBytes: 0 })
    await reader.files.refresh()
    await nextTick()
    expect(reader.active.value).toBe(false)
    expect(reader.selectedFile.value).toBeNull()
    scope.stop()
  })

  it('stays hidden in peek mode and when nothing can be shown or attached', async () => {
    listTranslationFiles.mockResolvedValue({ items: [], canUpload: false, maxBytes: 0 })
    const peek = setup({ supported: false })
    await peek.reader.init()
    expect(listTranslationFiles).not.toHaveBeenCalled()
    expect(peek.reader.menuAvailable.value).toBe(false)
    peek.scope.stop()

    const empty = setup()
    await empty.reader.init()
    expect(empty.reader.menuAvailable.value).toBe(false)
    empty.scope.stop()
  })

  it('keys alignment by user, book, original and attachment version', async () => {
    listTranslationFiles.mockResolvedValue({ items: [file()], canUpload: false, maxBytes: 0 })
    const { reader, scope } = setup()
    await reader.init()
    expect(reader.alignmentKey(file())).toEqual({
      userId: 4,
      bookId: 8,
      sourceFileId: 21,
      sourceVersion: undefined,
      attachmentId: 'vi-1',
      attachmentVersion: '10-2027-01-01T00:00:00Z',
    })
    scope.stop()
  })
})

describe('TranslationSourceMenu', () => {
  function mountMenu(props: Partial<InstanceType<typeof TranslationSourceMenu>['$props']> = {}) {
    return mount(TranslationSourceMenu, {
      props: {
        bookId: 8,
        source: 'off',
        aiAvailable: false,
        files: [file(), file({ id: 'vi-2', label: 'Ấn bản 2024' }), file({ id: 'en-1', language: 'en' })],
        canUpload: true,
        selectedId: 'vi-1',
        showTabs: false,
        activeTab: 'original',
        ...props,
      },
      attachTo: document.body,
      global: { stubs: { RouterLink: RouterLinkStub } },
    })
  }

  async function open(wrapper: ReturnType<typeof mountMenu>) {
    await wrapper.get('[data-testid="translation-source-trigger"]').trigger('click')
    await flushPromises()
  }

  it('offers Off / AI / File and disables AI when it is not set up', async () => {
    const wrapper = mountMenu()
    await open(wrapper)
    const ai = document.body.querySelector<HTMLButtonElement>('[data-testid="translation-source-ai"]')!
    expect(ai.getAttribute('aria-disabled')).toBe('true')
    expect(ai.textContent).toContain('not set up')
    ai.click()
    document.body.querySelector<HTMLButtonElement>('[data-testid="translation-source-file"]')!.click()
    await flushPromises()
    expect(wrapper.emitted('update:source')).toEqual([['file']])
  })

  it('picks language, then edition within that language', async () => {
    const wrapper = mountMenu({ source: 'file' })
    await open(wrapper)
    const language = document.body.querySelector<HTMLSelectElement>('[data-testid="translation-file-language"]')!
    const edition = document.body.querySelector<HTMLSelectElement>('[data-testid="translation-file-edition"]')!
    expect([...edition.options].map((option) => option.value)).toEqual(['vi-1', 'vi-2'])
    edition.value = 'vi-2'
    edition.dispatchEvent(new Event('change'))
    language.value = 'en'
    language.dispatchEvent(new Event('change'))
    await flushPromises()
    expect(wrapper.emitted('select')).toHaveLength(2)
    expect(wrapper.emitted('select')).toEqual(expect.arrayContaining([['vi-2'], ['en-1']]))
  })

  it('points to the Files tab when there is nothing attached yet', async () => {
    const wrapper = mountMenu({ files: [], selectedId: null })
    await open(wrapper)
    expect(document.body.querySelector('[data-testid="translation-source-file"]')?.getAttribute('aria-disabled')).toBe('true')
    const link = wrapper.findComponent(RouterLinkStub)
    expect(link.props('to')).toEqual({ name: 'book-detail', params: { bookId: 8 }, query: { tab: 'files' } })
  })

  it('shows Original / Translation tabs on mobile', async () => {
    const wrapper = mountMenu({ source: 'file', showTabs: true })
    const tabs = wrapper.get('[data-testid="translation-file-tabs"]').findAll('[role="tab"]')
    await tabs[1]!.trigger('click')
    expect(wrapper.emitted('update:activeTab')).toEqual([['translation']])
  })
})
