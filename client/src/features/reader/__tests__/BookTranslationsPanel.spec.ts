import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import * as translationApi from '../parallel/api/translation.api'
import type { BookTranslationJob } from '../parallel/api/translation.api'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import BookTranslationsPanel from '../BookTranslationsPanel.vue'

const routerPush = vi.hoisted(() => vi.fn<(location: unknown) => Promise<void>>())
const permissions = vi.hoisted(() => ({ granted: new Set<string>(['reader_ai_translate']) }))
const download = vi.hoisted(() => vi.fn<(url: string, fileName: string) => Promise<void>>())

vi.mock('vue-router', () => ({ useRouter: () => ({ push: routerPush }) }))
vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: (name: string) => permissions.granted.has(name) }),
}))
vi.mock('@/lib/download', () => ({ downloadFromUrl: download }))
vi.mock('vue-sonner', () => ({
  toast: { success: vi.fn<(message: string) => void>(), error: vi.fn<(message: string) => void>(), info: vi.fn<(message: string) => void>() },
}))

const LANGUAGES = [
  { code: 'vi', name: 'Vietnamese' },
  { code: 'fr', name: 'French' },
]

function job(overrides: Partial<BookTranslationJob> = {}): BookTranslationJob {
  return {
    id: 5,
    bookFileId: 12,
    targetLang: 'vi',
    providerId: 1,
    status: 'ready',
    totalSegments: 200,
    doneSegments: 200,
    errorCode: null,
    lastError: null,
    sizeBytes: 1000,
    origin: 'manual',
    updatedAt: '2026-12-07T00:00:00Z',
    stale: false,
    ...overrides,
  }
}

async function mountPanel(props: Record<string, unknown> = {}) {
  const wrapper = mount(BookTranslationsPanel, {
    props: { bookId: 3, fileId: 12, pageCount: 100, languages: LANGUAGES, ...props },
    global: { stubs: { teleport: true } },
  })
  await flushPromises()
  return wrapper
}

describe('BookTranslationsPanel', () => {
  beforeEach(() => {
    permissions.granted = new Set(['reader_ai_translate'])
    routerPush.mockReset()
    download.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('offers read and download for a ready translation', async () => {
    vi.spyOn(translationApi, 'listBookTranslationJobs').mockResolvedValue([job()])
    const wrapper = await mountPanel()

    await wrapper.find('[data-testid="book-translation-read"]').trigger('click')
    expect(routerPush).toHaveBeenCalledWith({
      name: 'reader',
      params: { bookId: 3, fileId: 12 },
      query: { format: 'epub', translation: '5' },
    })

    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Download')!
      .trigger('click')
    expect(download).toHaveBeenCalledWith('/api/v1/books/3/files/12/translations/5/download', 'translation-vi.epub')
  })

  it('shows progress for a running job', async () => {
    vi.spyOn(translationApi, 'listBookTranslationJobs').mockResolvedValue([job({ status: 'processing', doneSegments: 50 })])
    const wrapper = await mountPanel()

    expect(wrapper.text()).toContain('50 / 200 segments')
    expect(wrapper.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('25')
    expect(wrapper.text()).toContain('Cancel translation')
  })

  it('only offers languages without a running or ready job, with a cost estimate', async () => {
    vi.spyOn(translationApi, 'listBookTranslationJobs').mockResolvedValue([job()])
    const wrapper = await mountPanel()

    const options = wrapper.findAll('#book-translation-language option').map((option) => option.attributes('value'))
    expect(options).toEqual(['fr'])
    expect(wrapper.text()).toContain('180,000 characters')
  })

  it('creates a job after confirming the cost warning', async () => {
    vi.spyOn(translationApi, 'listBookTranslationJobs').mockResolvedValue([])
    vi.spyOn(translationApi, 'estimateBookTranslation').mockRejectedValue(new Error('offline'))
    const create = vi
      .spyOn(translationApi, 'createBookTranslationJob')
      .mockResolvedValue(job({ status: 'pending', doneSegments: 0, totalSegments: null }))
    const wrapper = await mountPanel()

    await wrapper.find('[data-testid="book-translation-create"]').trigger('click')
    await flushPromises()
    const dialog = wrapper.findAllComponents(ConfirmDialog)[0]!
    expect(dialog.props('open')).toBe(true)
    expect(dialog.props('title')).toBe('Translate the whole book?')
    expect(dialog.props('description')).toContain('about 180,000 characters')
    expect(create).not.toHaveBeenCalled()

    dialog.vm.$emit('confirm')
    await flushPromises()

    expect(create).toHaveBeenCalledWith(3, 12, 'vi')
    expect(dialog.props('open')).toBe(false)
  })

  it('warns with the server count of segments and characters when it is available', async () => {
    vi.spyOn(translationApi, 'listBookTranslationJobs').mockResolvedValue([])
    const estimate = vi
      .spyOn(translationApi, 'estimateBookTranslation')
      .mockResolvedValue({ targetLang: 'vi', totalSegments: 1234, totalCharacters: 456789 })
    const wrapper = await mountPanel()

    await wrapper.find('[data-testid="book-translation-create"]').trigger('click')
    await flushPromises()
    const dialog = wrapper.findAllComponents(ConfirmDialog)[0]!

    expect(estimate).toHaveBeenCalledWith(3, 12, 'vi')
    expect(dialog.props('confirmDisabled')).toBe(false)
    expect(dialog.props('description')).toContain('456,789 characters (1,234 segments)')
  })

  it('does not offer an outdated translation for reading and lets the language be requested again', async () => {
    vi.spyOn(translationApi, 'listBookTranslationJobs').mockResolvedValue([job({ stale: true })])
    const wrapper = await mountPanel()

    expect(wrapper.find('[data-testid="book-translation-read"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Outdated')
    expect(wrapper.text()).toContain('The book file changed')
    expect(wrapper.findAll('#book-translation-language option').map((option) => option.attributes('value'))).toEqual(['vi', 'fr'])
  })

  it('marks automatic jobs with a badge and leaves manual ones plain', async () => {
    vi.spyOn(translationApi, 'listBookTranslationJobs').mockResolvedValue([job(), job({ id: 6, targetLang: 'fr', origin: 'auto' })])
    const wrapper = await mountPanel()

    const badges = wrapper.findAll('[data-testid="book-translation-auto-badge"]')
    expect(badges).toHaveLength(1)
    expect(badges[0]!.text()).toBe('Automatic')
  })

  it('shows nothing, existing jobs included, without the translate permission', async () => {
    permissions.granted = new Set()
    const list = vi.spyOn(translationApi, 'listBookTranslationJobs').mockResolvedValue([job()])
    const status = vi.spyOn(translationApi, 'getTranslationStatus').mockResolvedValue({ enabled: true, languages: LANGUAGES })
    const wrapper = await mountPanel({ languages: undefined })

    expect(list).not.toHaveBeenCalled()
    expect(status).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="book-translations-panel"]').exists()).toBe(false)
  })

  it('shows nothing, existing jobs included, when the server has translation switched off', async () => {
    const list = vi.spyOn(translationApi, 'listBookTranslationJobs').mockResolvedValue([job()])
    vi.spyOn(translationApi, 'getTranslationStatus').mockResolvedValue({ enabled: false, languages: [] })
    const wrapper = await mountPanel({ languages: undefined })

    expect(list).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="book-translations-panel"]').exists()).toBe(false)
  })

  it('shows nothing when the translation status cannot be loaded', async () => {
    const list = vi.spyOn(translationApi, 'listBookTranslationJobs').mockResolvedValue([job()])
    vi.spyOn(translationApi, 'getTranslationStatus').mockRejectedValue(new Error('offline'))
    const wrapper = await mountPanel({ languages: undefined })

    expect(list).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="book-translations-panel"]').exists()).toBe(false)
  })

  it('loads the language list itself on the book page', async () => {
    vi.spyOn(translationApi, 'listBookTranslationJobs').mockResolvedValue([])
    const status = vi.spyOn(translationApi, 'getTranslationStatus').mockResolvedValue({ enabled: true, languages: LANGUAGES })
    const wrapper = await mountPanel({ languages: undefined })

    expect(status).toHaveBeenCalledTimes(1)
    expect(wrapper.findAll('#book-translation-language option')).toHaveLength(2)
  })
})
