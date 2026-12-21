<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { Languages, Loader2, Search } from '@lucide/vue'
import { Permission, type TranslationLanguage } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import LoadErrorPanel from '@/components/LoadErrorPanel.vue'
import { useAuth } from '@/features/auth/composables/useAuth'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { errorMessage } from '@/lib/api-json'
import { getTranslationStatus } from '@/features/reader/parallel/api/translation.api'
import {
  MAX_QUEUE_LIMIT,
  MIN_QUEUE_LIMIT,
  clampQueueLimit,
  searchRunAsCandidates,
  useTranslationAutoSettings,
  type RunAsCandidate,
} from './composables/useTranslationAutoSettings'

const { t } = useI18n()
const { hasPermission } = usePermissions()
const { user } = useAuth()
const canManage = computed(() => hasPermission(Permission.ManageAppSettings))
const canSearchUsers = computed(() => hasPermission(Permission.ManageUsers))

const { settings, loading, loadFailed, saving, backfilling, load, save, estimateBackfill, backfill } = useTranslationAutoSettings()

const enabled = ref(false)
const targetLang = ref('vi')
const runAsUserId = ref<number | null>(null)
const queueLimit = ref(3)
const languages = ref<TranslationLanguage[]>([{ code: 'vi', name: 'Vietnamese' }])
const userSearch = ref('')
const searching = ref(false)
const searchResults = ref<RunAsCandidate[]>([])
const backfillEstimate = ref<number | null>(null)
const estimating = ref(false)

const runAsOptions = computed<RunAsCandidate[]>(() => {
  const options = new Map<number, RunAsCandidate>()
  if (user.value)
    options.set(user.value.id, { id: user.value.id, label: t('settings.admin.translation.auto.runAsMe', { name: user.value.username }) })
  for (const candidate of searchResults.value) if (!options.has(candidate.id)) options.set(candidate.id, candidate)
  const saved = settings.value?.runAsUserId
  if (saved != null && !options.has(saved)) options.set(saved, { id: saved, label: t('settings.admin.translation.auto.runAsUser', { id: saved }) })
  return [...options.values()]
})

const enabledAtLabel = computed(() => (settings.value?.enabledAt ? new Date(settings.value.enabledAt).toLocaleString() : null))
const backfillOpen = computed(() => backfillEstimate.value !== null)
const backfillDescription = computed(() => t('settings.admin.translation.auto.backfillConfirm', { count: backfillEstimate.value ?? 0 }))

function applySettings() {
  if (!settings.value) return
  enabled.value = settings.value.enabled
  targetLang.value = settings.value.targetLang
  runAsUserId.value = settings.value.runAsUserId
  queueLimit.value = settings.value.queueLimit
}

onMounted(async () => {
  if (!canManage.value) return
  await load()
  applySettings()
  try {
    const status = await getTranslationStatus()
    if (status.languages.length) languages.value = status.languages
  } catch {
    // The default target stays selectable; the server validates the code either way.
  }
})

async function handleRetry() {
  await load()
  applySettings()
}

function handleQueueLimit(value: string | number) {
  queueLimit.value = clampQueueLimit(value)
}

function handleRunAsChange(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  runAsUserId.value = value ? Number(value) : null
}

async function handleSearchUsers() {
  searching.value = true
  try {
    searchResults.value = await searchRunAsCandidates(userSearch.value)
  } catch (reason) {
    toast.error(errorMessage(reason, 'settings.admin.translation.auto.userSearchFailed'))
  } finally {
    searching.value = false
  }
}

async function handleSave() {
  if (enabled.value && runAsUserId.value === null) {
    toast.error(t('settings.admin.translation.auto.runAsRequired'))
    return
  }
  try {
    await save({ enabled: enabled.value, targetLang: targetLang.value, runAsUserId: runAsUserId.value, queueLimit: queueLimit.value })
    applySettings()
    toast.success(t('settings.admin.translation.auto.saved'))
  } catch (reason) {
    toast.error(errorMessage(reason, 'settings.admin.translation.auto.saveFailed'))
  }
}

async function handleRequestBackfill() {
  estimating.value = true
  try {
    backfillEstimate.value = (await estimateBackfill()).estimatedFiles
  } catch (reason) {
    toast.error(errorMessage(reason, 'settings.admin.translation.auto.backfillFailed'))
  } finally {
    estimating.value = false
  }
}

function handleCancelBackfill() {
  backfillEstimate.value = null
}

async function handleConfirmBackfill() {
  try {
    await backfill()
    toast.success(t('settings.admin.translation.auto.backfillStarted'))
  } catch (reason) {
    toast.error(errorMessage(reason, 'settings.admin.translation.auto.backfillFailed'))
  } finally {
    backfillEstimate.value = null
  }
}
</script>

<template>
  <section v-if="canManage" class="mt-8" data-testid="translation-auto-settings">
    <header class="min-w-0">
      <h2 class="flex items-center gap-2 text-lg font-semibold text-foreground">
        <Languages class="size-5 text-muted-foreground" aria-hidden="true" />
        {{ t('settings.admin.translation.auto.title') }}
      </h2>
      <p class="mt-1 text-sm text-muted-foreground">{{ t('settings.admin.translation.auto.subtitle') }}</p>
    </header>

    <div v-if="loading" class="flex items-center justify-center py-10">
      <Loader2 class="size-6 animate-spin text-muted-foreground" />
    </div>

    <LoadErrorPanel v-else-if="loadFailed" :message="t('settings.admin.translation.auto.loadFailed')" @retry="handleRetry" />

    <form v-else class="mt-4 rounded-xl border border-border bg-card p-5" @submit.prevent="handleSave">
      <label class="flex items-center justify-between gap-4 text-sm font-medium text-foreground">
        <span>{{ t('settings.admin.translation.auto.enabled') }}</span>
        <ToggleSwitch v-model="enabled" data-testid="translation-auto-enabled" />
      </label>

      <div class="mt-4 grid gap-4 sm:grid-cols-2">
        <div class="space-y-1.5">
          <label class="text-xs font-medium text-muted-foreground" for="translation-auto-target">{{
            t('settings.admin.translation.auto.targetLang')
          }}</label>
          <select id="translation-auto-target" v-model="targetLang" class="select-field w-full">
            <option v-for="language in languages" :key="language.code" :value="language.code">{{ language.name }}</option>
          </select>
        </div>
        <div class="space-y-1.5">
          <label class="text-xs font-medium text-muted-foreground" for="translation-auto-queue">{{
            t('settings.admin.translation.auto.queueLimit')
          }}</label>
          <Input
            id="translation-auto-queue"
            :model-value="queueLimit"
            type="number"
            :min="MIN_QUEUE_LIMIT"
            :max="MAX_QUEUE_LIMIT"
            @update:model-value="handleQueueLimit"
          />
          <p class="text-xs text-muted-foreground">{{ t('settings.admin.translation.auto.queueLimitHint') }}</p>
        </div>
        <div class="space-y-1.5 sm:col-span-2">
          <label class="text-xs font-medium text-muted-foreground" for="translation-auto-run-as">{{
            t('settings.admin.translation.auto.runAs')
          }}</label>
          <select
            id="translation-auto-run-as"
            class="select-field w-full"
            data-testid="translation-auto-run-as"
            :value="runAsUserId ?? ''"
            @change="handleRunAsChange"
          >
            <option value="">{{ t('settings.admin.translation.auto.runAsNone') }}</option>
            <option v-for="option in runAsOptions" :key="option.id" :value="option.id">{{ option.label }}</option>
          </select>
          <div v-if="canSearchUsers" class="flex gap-2">
            <Input
              v-model="userSearch"
              :placeholder="t('settings.admin.translation.auto.userSearchPlaceholder')"
              @keydown.enter.prevent="handleSearchUsers"
            />
            <Button type="button" variant="outline" :disabled="searching" @click="handleSearchUsers">
              <Loader2 v-if="searching" class="size-4 animate-spin" />
              <Search v-else class="size-4" />
              <span class="sr-only sm:not-sr-only">{{ t('settings.admin.translation.auto.userSearch') }}</span>
            </Button>
          </div>
          <p class="text-xs text-muted-foreground">{{ t('settings.admin.translation.auto.runAsHint') }}</p>
        </div>
      </div>

      <dl class="mt-4 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
        <div>
          <dt class="inline">{{ t('settings.admin.translation.auto.pendingJobs') }}:</dt>
          <dd class="inline font-medium text-foreground" data-testid="translation-auto-pending">{{ settings?.pendingAutoJobs ?? 0 }}</dd>
        </div>
        <div>
          <dt class="inline">{{ t('settings.admin.translation.auto.enabledAt') }}:</dt>
          <dd class="inline font-medium text-foreground">{{ enabledAtLabel ?? t('settings.admin.translation.auto.enabledAtNone') }}</dd>
        </div>
      </dl>

      <div class="mt-5 flex flex-wrap items-center gap-2">
        <Button type="submit" :disabled="saving">
          <Loader2 v-if="saving" class="size-4 animate-spin" />
          {{ t('common.save') }}
        </Button>
        <Button
          type="button"
          variant="outline"
          data-testid="translation-auto-backfill"
          :disabled="estimating || backfilling || !settings?.runAsUserId"
          @click="handleRequestBackfill"
        >
          <Loader2 v-if="estimating" class="size-4 animate-spin" />
          {{ t('settings.admin.translation.auto.backfill') }}
        </Button>
      </div>
    </form>

    <ConfirmDialog
      :open="backfillOpen"
      :title="t('settings.admin.translation.auto.backfill')"
      :description="backfillDescription"
      :confirm-label="t('settings.admin.translation.auto.backfillConfirmLabel')"
      :destructive="false"
      :busy="backfilling"
      @confirm="handleConfirmBackfill"
      @cancel="handleCancelBackfill"
    />
  </section>
</template>
