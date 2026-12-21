import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import * as translationApi from '@/features/reader/parallel/api/translation.api'
import type { TranslationProvider } from '@/features/reader/parallel/api/translation.api'
import TranslationProviderSettings from '../TranslationProviderSettings.vue'
import { providerPayload } from '../composables/useTranslationProviders'

const permissions = vi.hoisted(() => ({ granted: new Set<string>(['manage_app_settings']) }))

vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: (name: string) => permissions.granted.has(name) }),
}))

vi.mock('vue-sonner', () => ({
  toast: { success: vi.fn<(message: string) => void>(), error: vi.fn<(message: string) => void>(), info: vi.fn<(message: string) => void>() },
}))

const OPENAI: TranslationProvider = {
  id: 1,
  name: 'OpenAI',
  type: 'openai-compatible',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  isDefault: true,
  maxConcurrency: 2,
  minDelayMs: 0,
  hasApiKey: true,
  createdAt: '2026-12-07T00:00:00Z',
  updatedAt: '2026-12-07T00:00:00Z',
}

const OLLAMA: TranslationProvider = { ...OPENAI, id: 2, name: 'Ollama', baseUrl: 'http://localhost:11434/v1', isDefault: false, hasApiKey: false }

async function mountSettings() {
  const wrapper = mount(TranslationProviderSettings, { global: { stubs: { teleport: true } } })
  await flushPromises()
  return wrapper
}

describe('TranslationProviderSettings', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    permissions.granted = new Set(['manage_app_settings'])
    vi.spyOn(translationApi, 'getTranslationAutoSettings').mockResolvedValue({
      enabled: false,
      targetLang: 'vi',
      runAsUserId: null,
      queueLimit: 3,
      enabledAt: null,
      cursorFileId: 0,
      pendingAutoJobs: 0,
    })
    vi.spyOn(translationApi, 'getTranslationStatus').mockResolvedValue({ enabled: true, languages: [{ code: 'vi', name: 'Vietnamese' }] })
  })

  it('lists providers with their default flag and key state', async () => {
    vi.spyOn(translationApi, 'listTranslationProviders').mockResolvedValue([OPENAI, OLLAMA])
    const wrapper = await mountSettings()

    const items = wrapper.findAll('[data-testid="translation-provider-list"] > li')
    expect(items).toHaveLength(2)
    expect(items[0]!.text()).toContain('Default')
    expect(items[0]!.text()).toContain('Saved')
    expect(items[1]!.text()).toContain('No API key')
    expect(items[1]!.text()).toContain('Make default')
  })

  it('does not load providers without the app settings permission', async () => {
    permissions.granted = new Set()
    const list = vi.spyOn(translationApi, 'listTranslationProviders').mockResolvedValue([])
    const wrapper = await mountSettings()

    expect(list).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('You do not have permission')
  })

  it('shows the saved-key badge on the masked key field when editing a provider with a key', async () => {
    vi.spyOn(translationApi, 'listTranslationProviders').mockResolvedValue([OPENAI])
    const wrapper = await mountSettings()

    const editButton = wrapper.findAll('button').find((button) => button.text() === 'Edit')!
    await editButton.trigger('click')

    const keyInput = wrapper.find('#translation-provider-key')
    // Masked with CSS rather than type=password, so browsers do not offer to save it as a login.
    expect(keyInput.attributes('type')).toBe('text')
    expect(keyInput.classes()).toContain('input-secret')
    expect(keyInput.attributes('placeholder')).toBe('Saved')
    expect((keyInput.element as HTMLInputElement).value).toBe('')
    expect(wrapper.find('[data-testid="translation-provider-key-saved"]').exists()).toBe(true)
  })

  it('keeps the stored key when the field is left empty on save', async () => {
    vi.spyOn(translationApi, 'listTranslationProviders').mockResolvedValue([OPENAI])
    const update = vi.spyOn(translationApi, 'updateTranslationProvider').mockResolvedValue({ ...OPENAI, model: 'gpt-4.1-mini' })
    const wrapper = await mountSettings()

    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Edit')!
      .trigger('click')
    await wrapper.find('#translation-provider-model').setValue('gpt-4.1-mini')
    await wrapper.find('[data-testid="translation-provider-form"]').trigger('submit')
    await flushPromises()

    expect(update).toHaveBeenCalledTimes(1)
    const [id, body] = update.mock.calls[0]!
    expect(id).toBe(1)
    expect(body).not.toHaveProperty('apiKey')
    expect(body).toMatchObject({ model: 'gpt-4.1-mini', baseUrl: 'https://api.openai.com/v1' })
  })

  it('runs the test translation and shows the result', async () => {
    vi.spyOn(translationApi, 'listTranslationProviders').mockResolvedValue([OPENAI])
    const test = vi.spyOn(translationApi, 'testTranslationProvider').mockResolvedValue({ ok: true, text: 'Xin chào thế giới' })
    const wrapper = await mountSettings()

    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Test')!
      .trigger('click')
    await flushPromises()

    expect(test).toHaveBeenCalledWith(1)
    expect(wrapper.text()).toContain('Test translation: Xin chào thế giới')
  })

  it('hides the model field for LibreTranslate and sends no model', async () => {
    vi.spyOn(translationApi, 'listTranslationProviders').mockResolvedValue([])
    const create = vi
      .spyOn(translationApi, 'createTranslationProvider')
      .mockResolvedValue({ ...OPENAI, id: 3, type: 'libretranslate', model: 'libretranslate', name: 'LT' })
    const wrapper = await mountSettings()

    await wrapper.find('[data-testid="translation-provider-add"]').trigger('click')
    expect(wrapper.find('[data-testid="translation-provider-model-field"]').exists()).toBe(true)
    await wrapper.find('[data-testid="translation-provider-type"]').setValue('libretranslate')
    expect(wrapper.find('[data-testid="translation-provider-model-field"]').exists()).toBe(false)
    await wrapper.find('[data-testid="translation-provider-type"]').setValue('openai-compatible')
    expect(wrapper.find('[data-testid="translation-provider-model-field"]').exists()).toBe(true)
    await wrapper.find('[data-testid="translation-provider-type"]').setValue('libretranslate')

    await wrapper.find('#translation-provider-name').setValue('LT')
    await wrapper.find('#translation-provider-url').setValue('http://libretranslate:5000')
    await wrapper.find('#translation-provider-delay').setValue('1500')
    await wrapper.find('[data-testid="translation-provider-form"]').trigger('submit')
    await flushPromises()

    expect(create).toHaveBeenCalledWith({
      type: 'libretranslate',
      name: 'LT',
      baseUrl: 'http://libretranslate:5000',
      maxConcurrency: 2,
      minDelayMs: 1500,
      isDefault: true,
    })
  })

  it('explains language_not_loaded from the test button', async () => {
    vi.spyOn(translationApi, 'listTranslationProviders').mockResolvedValue([{ ...OPENAI, type: 'libretranslate', model: 'libretranslate' }])
    vi.spyOn(translationApi, 'testTranslationProvider').mockResolvedValue({ ok: false, error: 'language_not_loaded' })
    const wrapper = await mountSettings()

    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Test')!
      .trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('LT_LOAD_ONLY')
  })

  it('makes another provider the default and clears the old flag locally', async () => {
    vi.spyOn(translationApi, 'listTranslationProviders').mockResolvedValue([OPENAI, OLLAMA])
    vi.spyOn(translationApi, 'updateTranslationProvider').mockResolvedValue({ ...OLLAMA, isDefault: true })
    const wrapper = await mountSettings()

    await wrapper
      .findAll('button')
      .find((button) => button.text() === 'Make default')!
      .trigger('click')
    await flushPromises()

    expect(translationApi.updateTranslationProvider).toHaveBeenCalledWith(2, { isDefault: true })
    const items = wrapper.findAll('[data-testid="translation-provider-list"] > li')
    expect(items[0]!.text()).not.toContain('Default')
    expect(items[1]!.text()).toContain('Default')
  })
})

describe('providerPayload', () => {
  it('trims fields and sends a key only when one was typed', () => {
    const base = {
      type: 'openai-compatible' as const,
      name: ' A ',
      baseUrl: ' https://x/v1 ',
      model: ' m ',
      apiKey: '  ',
      maxConcurrency: 2,
      minDelayMs: 0,
      isDefault: false,
    }
    expect(providerPayload(base)).toEqual({
      type: 'openai-compatible',
      name: 'A',
      baseUrl: 'https://x/v1',
      model: 'm',
      maxConcurrency: 2,
      minDelayMs: 0,
      isDefault: false,
    })
    expect(providerPayload({ ...base, apiKey: ' sk-1 ' })).toMatchObject({ apiKey: 'sk-1' })
  })
  it('leaves model out for LibreTranslate', () => {
    expect(
      providerPayload({
        type: 'libretranslate',
        name: 'LT',
        baseUrl: 'http://lt:5000',
        model: 'x',
        apiKey: '',
        maxConcurrency: 1,
        minDelayMs: 0,
        isDefault: false,
      }),
    ).not.toHaveProperty('model')
  })
})
