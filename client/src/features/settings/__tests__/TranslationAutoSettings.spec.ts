import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import * as translationApi from '@/features/reader/parallel/api/translation.api'
import type { TranslationAutoSettings as Settings } from '@bookorbit/types'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import TranslationAutoSettings from '../TranslationAutoSettings.vue'

const permissions = vi.hoisted(() => ({ granted: new Set<string>(['manage_app_settings']) }))

vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: (name: string) => permissions.granted.has(name) }),
}))

vi.mock('@/features/auth/composables/useAuth', async () => {
  const { ref } = await import('vue')
  return { useAuth: () => ({ user: ref({ id: 1, username: 'admin' }) }) }
})

vi.mock('vue-sonner', () => ({
  toast: { success: vi.fn<(message: string) => void>(), error: vi.fn<(message: string) => void>(), info: vi.fn<(message: string) => void>() },
}))

const SETTINGS: Settings = {
  enabled: false,
  targetLang: 'vi',
  runAsUserId: 1,
  queueLimit: 3,
  enabledAt: null,
  cursorFileId: 0,
  pendingAutoJobs: 2,
}

async function mountAuto() {
  const wrapper = mount(TranslationAutoSettings, { global: { stubs: { teleport: true } } })
  await flushPromises()
  return wrapper
}

describe('TranslationAutoSettings', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    permissions.granted = new Set(['manage_app_settings'])
    vi.spyOn(translationApi, 'getTranslationAutoSettings').mockResolvedValue(SETTINGS)
    vi.spyOn(translationApi, 'getTranslationStatus').mockResolvedValue({ enabled: true, languages: [{ code: 'vi', name: 'Vietnamese' }] })
  })

  it('is hidden and loads nothing without the app settings permission', async () => {
    permissions.granted = new Set()
    const wrapper = await mountAuto()
    expect(wrapper.find('[data-testid="translation-auto-settings"]').exists()).toBe(false)
    expect(translationApi.getTranslationAutoSettings).not.toHaveBeenCalled()
  })

  it('shows the pending automatic jobs', async () => {
    const wrapper = await mountAuto()
    expect(wrapper.find('[data-testid="translation-auto-pending"]').text()).toBe('2')
  })

  it('sends only the contract fields on save', async () => {
    const update = vi.spyOn(translationApi, 'updateTranslationAutoSettings').mockResolvedValue({ ...SETTINGS, enabled: true })
    const wrapper = await mountAuto()
    await wrapper.find('[data-testid="translation-auto-enabled"]').trigger('click')
    await wrapper.find('#translation-auto-queue').setValue('7')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(update).toHaveBeenCalledWith({ enabled: true, targetLang: 'vi', runAsUserId: 1, queueLimit: 7 })
  })

  it('calls backfill only after the admin confirms the estimate', async () => {
    vi.spyOn(translationApi, 'estimateTranslationBackfill').mockResolvedValue({ estimatedFiles: 812 })
    const backfill = vi.spyOn(translationApi, 'backfillTranslationLibrary').mockResolvedValue({ estimatedFiles: 812 })
    const wrapper = await mountAuto()

    await wrapper.find('[data-testid="translation-auto-backfill"]').trigger('click')
    await flushPromises()
    const dialog = wrapper.findComponent(ConfirmDialog)
    expect(dialog.props('open')).toBe(true)
    expect(dialog.props('description')).toContain('812')
    expect(backfill).not.toHaveBeenCalled()

    dialog.vm.$emit('confirm')
    await flushPromises()
    expect(backfill).toHaveBeenCalledTimes(1)
  })

  it('does not backfill when the confirmation is cancelled', async () => {
    vi.spyOn(translationApi, 'estimateTranslationBackfill').mockResolvedValue({ estimatedFiles: 5 })
    const backfill = vi.spyOn(translationApi, 'backfillTranslationLibrary')
    const wrapper = await mountAuto()

    await wrapper.find('[data-testid="translation-auto-backfill"]').trigger('click')
    await flushPromises()
    wrapper.findComponent(ConfirmDialog).vm.$emit('cancel')
    await flushPromises()
    expect(wrapper.findComponent(ConfirmDialog).props('open')).toBe(false)
    expect(backfill).not.toHaveBeenCalled()
  })
})
