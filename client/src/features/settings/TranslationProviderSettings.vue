<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { CheckCircle2, Loader2, Plus, Star, XCircle } from '@lucide/vue'
import { Permission } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import LoadErrorPanel from '@/components/LoadErrorPanel.vue'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { errorMessage } from '@/lib/api-json'
import { SECRET_INPUT_ATTRS } from '@/lib/secret-input'
import type { TranslationProvider, TranslationProviderType } from '@/features/reader/parallel/api/translation.api'
import TranslationAutoSettings from './TranslationAutoSettings.vue'
import {
  MAX_MIN_DELAY_MS,
  draftFromProvider,
  emptyProviderDraft,
  isValidBaseUrl,
  needsModel,
  useTranslationProviders,
  type TranslationProviderDraft,
} from './composables/useTranslationProviders'

const { t } = useI18n()
const { hasPermission } = usePermissions()
const canManage = computed(() => hasPermission(Permission.ManageAppSettings))

const { providers, loading, loadFailed, testingId, deletingId, testResults, load, save, setDefault, remove, test } = useTranslationProviders()

const formOpen = ref(false)
const editing = ref<TranslationProvider | null>(null)
const draft = ref<TranslationProviderDraft>(emptyProviderDraft())
const saving = ref(false)
const pendingDeletion = ref<TranslationProvider | null>(null)

const KNOWN_TEST_ERRORS = new Set([
  'unauthorized',
  'model_not_found',
  'timeout',
  'connect_failed',
  'invalid_response',
  'throttled',
  'busy',
  'language_not_loaded',
])
const showModel = computed(() => needsModel(draft.value.type))
const baseUrlPlaceholder = computed(() => (draft.value.type === 'libretranslate' ? 'http://libretranslate:5000' : 'https://api.openai.com/v1'))

function testErrorMessage(code: string | null | undefined): string {
  if (code && KNOWN_TEST_ERRORS.has(code)) return t(`settings.admin.translation.testErrors.${code}`)
  return code || t('settings.admin.translation.testFailed')
}

function providerSummary(provider: TranslationProvider): string {
  const kind = t(`settings.admin.translation.types.${provider.type}`)
  return needsModel(provider.type) ? `${kind} · ${provider.baseUrl} · ${provider.model}` : `${kind} · ${provider.baseUrl}`
}

function handleTypeChange(event: Event) {
  draft.value.type = (event.target as HTMLSelectElement).value as TranslationProviderType
}

function setMinDelay(value: string | number) {
  const parsed = Number(value)
  draft.value.minDelayMs = Number.isFinite(parsed) ? Math.min(MAX_MIN_DELAY_MS, Math.max(0, Math.round(parsed))) : 0
}

const apiKeyPlaceholder = computed(() =>
  editing.value?.hasApiKey ? t('settings.admin.translation.apiKeySaved') : t('settings.admin.translation.apiKeyPlaceholder'),
)

onMounted(async () => {
  if (canManage.value) await load()
})

function handleAdd() {
  editing.value = null
  draft.value = { ...emptyProviderDraft(), isDefault: providers.value.length === 0 }
  formOpen.value = true
}

function handleEdit(provider: TranslationProvider) {
  editing.value = provider
  draft.value = draftFromProvider(provider)
  formOpen.value = true
}

function handleCancelForm() {
  formOpen.value = false
  editing.value = null
}

async function handleSubmit() {
  const current = draft.value
  if (!current.name.trim() || (needsModel(current.type) && !current.model.trim())) {
    toast.error(t('settings.admin.translation.formRequired'))
    return
  }
  if (!isValidBaseUrl(current.baseUrl)) {
    toast.error(t('settings.admin.translation.invalidBaseUrl'))
    return
  }
  saving.value = true
  try {
    await save(current, editing.value?.id)
    toast.success(t('settings.admin.translation.saved'))
    handleCancelForm()
  } catch (reason) {
    toast.error(errorMessage(reason, 'settings.admin.translation.saveFailed'))
  } finally {
    saving.value = false
  }
}

async function handleSetDefault(provider: TranslationProvider) {
  try {
    await setDefault(provider)
  } catch (reason) {
    toast.error(errorMessage(reason, 'settings.admin.translation.saveFailed'))
  }
}

async function handleTest(provider: TranslationProvider) {
  await test(provider)
}

function handleRequestDelete(provider: TranslationProvider) {
  pendingDeletion.value = provider
}

function handleCancelDelete() {
  pendingDeletion.value = null
}

async function handleConfirmDelete() {
  const provider = pendingDeletion.value
  if (!provider) return
  try {
    await remove(provider)
    toast.success(t('settings.admin.translation.deleted'))
  } catch (reason) {
    toast.error(errorMessage(reason, 'settings.admin.translation.deleteFailed'))
  } finally {
    pendingDeletion.value = null
  }
}

async function handleRetry() {
  await load()
}

function setMaxConcurrency(value: string | number) {
  const parsed = Number(value)
  draft.value.maxConcurrency = Number.isFinite(parsed) ? Math.min(8, Math.max(1, Math.round(parsed))) : 2
}
</script>

<template>
  <div>
    <p v-if="!canManage" class="py-10 text-center text-sm text-muted-foreground">{{ t('settings.admin.translation.noPermission') }}</p>

    <div v-else-if="loading" class="flex items-center justify-center py-16">
      <Loader2 class="size-6 animate-spin text-muted-foreground" />
    </div>

    <LoadErrorPanel v-else-if="loadFailed" :message="t('settings.admin.translation.loadFailed')" @retry="handleRetry" />

    <template v-else>
      <header class="flex flex-wrap items-start justify-between gap-4">
        <div class="min-w-0">
          <h2 class="text-lg font-semibold text-foreground">{{ t('settings.admin.translation.title') }}</h2>
          <p class="mt-1 text-sm text-muted-foreground">{{ t('settings.admin.translation.subtitle') }}</p>
        </div>
        <Button data-testid="translation-provider-add" @click="handleAdd">
          <Plus class="size-4" />
          {{ t('settings.admin.translation.addProvider') }}
        </Button>
      </header>

      <form
        v-if="formOpen"
        class="mt-5 rounded-xl border border-border bg-card p-5"
        data-testid="translation-provider-form"
        @submit.prevent="handleSubmit"
      >
        <h3 class="font-semibold text-foreground">
          {{ editing ? t('settings.admin.translation.formEditTitle') : t('settings.admin.translation.formAddTitle') }}
        </h3>
        <div class="mt-4 grid gap-4 sm:grid-cols-2">
          <div class="space-y-1.5 sm:col-span-2">
            <label class="text-xs font-medium text-muted-foreground" for="translation-provider-type">{{
              t('settings.admin.translation.formType')
            }}</label>
            <select
              id="translation-provider-type"
              class="select-field w-full sm:w-72"
              data-testid="translation-provider-type"
              :value="draft.type"
              @change="handleTypeChange"
            >
              <option value="openai-compatible">{{ t('settings.admin.translation.types.openai-compatible') }}</option>
              <option value="libretranslate">{{ t('settings.admin.translation.types.libretranslate') }}</option>
            </select>
            <p v-if="draft.type === 'libretranslate'" class="text-xs text-muted-foreground">{{ t('settings.admin.translation.libreHint') }}</p>
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground" for="translation-provider-name">{{
              t('settings.admin.translation.formName')
            }}</label>
            <Input id="translation-provider-name" v-model="draft.name" :placeholder="t('settings.admin.translation.formNamePlaceholder')" required />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground" for="translation-provider-url">{{
              t('settings.admin.translation.formBaseUrl')
            }}</label>
            <Input id="translation-provider-url" v-model="draft.baseUrl" type="url" :placeholder="baseUrlPlaceholder" required />
          </div>
          <div v-if="showModel" class="space-y-1.5" data-testid="translation-provider-model-field">
            <label class="text-xs font-medium text-muted-foreground" for="translation-provider-model">{{
              t('settings.admin.translation.formModel')
            }}</label>
            <Input id="translation-provider-model" v-model="draft.model" placeholder="gpt-4o-mini" required />
          </div>
          <div class="space-y-1.5">
            <label class="flex items-center gap-2 text-xs font-medium text-muted-foreground" for="translation-provider-key">
              {{ t('settings.admin.translation.formApiKey') }}
              <span
                v-if="editing?.hasApiKey"
                class="rounded-full bg-primary/10 px-1.5 py-px text-[10px] font-semibold text-primary"
                data-testid="translation-provider-key-saved"
              >
                {{ t('settings.admin.translation.apiKeySaved') }}
              </span>
            </label>
            <Input
              id="translation-provider-key"
              v-model="draft.apiKey"
              v-bind="SECRET_INPUT_ATTRS"
              type="text"
              class="input-secret"
              :placeholder="apiKeyPlaceholder"
            />
            <p v-if="editing?.hasApiKey" class="text-xs text-muted-foreground">{{ t('settings.admin.translation.apiKeyKeep') }}</p>
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground" for="translation-provider-concurrency">
              {{ t('settings.admin.translation.formConcurrency') }}
            </label>
            <Input
              id="translation-provider-concurrency"
              :model-value="draft.maxConcurrency"
              type="number"
              min="1"
              max="8"
              @update:model-value="setMaxConcurrency"
            />
          </div>
          <div class="space-y-1.5">
            <label class="text-xs font-medium text-muted-foreground" for="translation-provider-delay">
              {{ t('settings.admin.translation.formMinDelay') }}
            </label>
            <Input
              id="translation-provider-delay"
              :model-value="draft.minDelayMs"
              type="number"
              min="0"
              :max="MAX_MIN_DELAY_MS"
              step="100"
              @update:model-value="setMinDelay"
            />
            <p class="text-xs text-muted-foreground">{{ t('settings.admin.translation.formMinDelayHint') }}</p>
          </div>
        </div>
        <label class="mt-4 flex items-center gap-2 text-sm text-foreground">
          <input v-model="draft.isDefault" type="checkbox" class="size-4 rounded border-border accent-primary" />
          {{ t('settings.admin.translation.formDefault') }}
        </label>
        <div class="mt-5 flex items-center gap-2">
          <Button type="submit" :disabled="saving">
            <Loader2 v-if="saving" class="size-4 animate-spin" />
            {{ t('common.save') }}
          </Button>
          <Button type="button" variant="outline" :disabled="saving" @click="handleCancelForm">{{ t('common.cancel') }}</Button>
        </div>
      </form>

      <p
        v-if="providers.length === 0 && !formOpen"
        class="mt-6 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground"
      >
        {{ t('settings.admin.translation.empty') }}
      </p>

      <ul v-else class="mt-5 flex flex-col gap-3" data-testid="translation-provider-list">
        <li v-for="provider in providers" :key="provider.id" class="rounded-xl border border-border bg-card p-4">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="flex items-center gap-2 font-medium text-foreground">
                {{ provider.name }}
                <span v-if="provider.isDefault" class="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                  {{ t('settings.admin.translation.default') }}
                </span>
              </p>
              <p class="mt-0.5 truncate text-xs text-muted-foreground">{{ providerSummary(provider) }}</p>
              <p class="mt-0.5 text-xs text-muted-foreground">
                {{ provider.hasApiKey ? t('settings.admin.translation.apiKeySaved') : t('settings.admin.translation.apiKeyNotSet') }}
              </p>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" :disabled="testingId === provider.id" @click="handleTest(provider)">
                <Loader2 v-if="testingId === provider.id" class="size-3.5 animate-spin" />
                {{ t('settings.admin.translation.test') }}
              </Button>
              <Button v-if="!provider.isDefault" size="sm" variant="outline" @click="handleSetDefault(provider)">
                <Star class="size-3.5" />
                {{ t('settings.admin.translation.makeDefault') }}
              </Button>
              <Button size="sm" variant="outline" @click="handleEdit(provider)">{{ t('common.edit') }}</Button>
              <Button size="sm" variant="destructive-ghost" :disabled="deletingId === provider.id" @click="handleRequestDelete(provider)">
                {{ t('common.delete') }}
              </Button>
            </div>
          </div>
          <p
            v-if="testResults[provider.id]"
            class="mt-3 flex items-start gap-1.5 text-xs"
            :class="testResults[provider.id]?.ok ? 'text-foreground' : 'text-destructive'"
            role="status"
          >
            <CheckCircle2 v-if="testResults[provider.id]?.ok" class="mt-px size-3.5 shrink-0 text-primary" aria-hidden="true" />
            <XCircle v-else class="mt-px size-3.5 shrink-0" aria-hidden="true" />
            <span v-if="testResults[provider.id]?.ok">{{
              t('settings.admin.translation.testOk', { text: testResults[provider.id]?.text ?? '' })
            }}</span>
            <span v-else>{{ testErrorMessage(testResults[provider.id]?.error) }}</span>
          </p>
        </li>
      </ul>
    </template>

    <TranslationAutoSettings v-if="canManage && !loading && !loadFailed" />

    <ConfirmDialog
      :open="pendingDeletion !== null"
      :title="t('settings.admin.translation.delete')"
      :description="pendingDeletion ? t('settings.admin.translation.deleteConfirm', { name: pendingDeletion.name }) : ''"
      :confirm-label="t('settings.admin.translation.delete')"
      :busy="deletingId !== null"
      @confirm="handleConfirmDelete"
      @cancel="handleCancelDelete"
    />
  </div>
</template>
