<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { AlertTriangle, Database, LoaderCircle, Pause, Play, RefreshCw, RotateCcw } from '@lucide/vue'
import { Permission } from '@bookorbit/types'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { useContentIndexAdmin } from '../composables/useContentIndexAdmin'
import type { ContentIndexFileItem } from '@bookorbit/types'

const { t } = useI18n()
const admin = useContentIndexAdmin()
const { hasPermission } = usePermissions()
const canToggleFeature = computed(() => hasPermission(Permission.ManageAppSettings))

const enabled = computed({
  get: () => admin.status.value?.enabled ?? true,
  set: (value: boolean) => {
    void admin.setFeatureEnabled(value)
  },
})
const statusEntries = computed(() => [
  { key: 'pending', value: admin.counts.value.pending ?? 0 },
  { key: 'processing', value: admin.counts.value.processing ?? 0 },
  { key: 'indexed', value: admin.counts.value.indexed ?? 0 },
  { key: 'failed', value: admin.counts.value.failed ?? 0 },
  { key: 'unsupported', value: admin.counts.value.unsupported ?? 0 },
])
const progressLabel = computed(() => `${admin.progressPercent.value.toFixed(0)}%`)
const pauseLabel = computed(() => (admin.status.value?.paused ? t('contentIndex.resume') : t('contentIndex.pause')))
const showPrevious = computed(() => admin.filesPage.value > 1)
const showNext = computed(() => admin.filesPage.value < admin.totalPages.value)

onMounted(() => {
  void admin.initialize()
  admin.startPolling()
})

function handleLibraryChange(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  admin.selectLibrary(value ? Number(value) : null)
}

function handleFileStatusChange(event: Event) {
  admin.selectFileStatus((event.target as HTMLSelectElement).value as 'failed' | 'unsupported')
}

function handleRefresh() {
  void admin.refresh()
}

function handleBackfill() {
  void admin.startBackfill()
}

function handlePauseResume() {
  if (admin.status.value?.paused) void admin.resume()
  else void admin.pause()
}

function handleRetry(file: ContentIndexFileItem) {
  void admin.retryFile(file.bookFileId)
}

function handlePreviousPage() {
  admin.goToFilesPage(admin.filesPage.value - 1)
}

function handleNextPage() {
  admin.goToFilesPage(admin.filesPage.value + 1)
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h2 class="flex items-center gap-2 text-lg font-semibold text-foreground">
          <Database :size="20" class="text-primary" />{{ t('contentIndex.title') }}
        </h2>
        <p class="mt-1 text-sm text-muted-foreground">{{ t('contentIndex.description') }}</p>
      </div>
      <button
        type="button"
        class="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm text-foreground hover:bg-accent disabled:opacity-50"
        :disabled="admin.loading.value"
        @click="handleRefresh"
      >
        <RefreshCw :size="15" :class="admin.loading.value ? 'animate-spin' : ''" />{{ t('contentIndex.refresh') }}
      </button>
    </div>

    <div
      v-if="admin.error.value"
      class="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      <AlertTriangle :size="16" />{{ admin.error.value }}
    </div>

    <section class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <div class="rounded-lg border border-border bg-card p-4">
        <div class="flex items-center justify-between gap-3">
          <div>
            <h3 class="font-medium text-foreground">{{ t('contentIndex.featureEnabled') }}</h3>
            <p class="mt-1 text-xs text-muted-foreground">{{ t('contentIndex.featureEnabledDescription') }}</p>
          </div>
          <ToggleSwitch v-model="enabled" :disabled="!canToggleFeature || admin.actionBusy.value" />
        </div>
        <p v-if="!canToggleFeature" class="mt-2 text-xs text-muted-foreground">{{ t('contentIndex.featurePermissionHint') }}</p>

        <label class="mt-5 block text-sm font-medium text-foreground" for="content-index-library">{{ t('contentIndex.library') }}</label>
        <select
          id="content-index-library"
          class="mt-2 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          :value="admin.libraryId.value ?? ''"
          @change="handleLibraryChange"
        >
          <option value="">{{ t('contentIndex.allLibraries') }}</option>
          <option v-for="library in admin.libraries.value" :key="library.id" :value="library.id">{{ library.name }}</option>
        </select>

        <div class="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            class="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
            :disabled="admin.actionBusy.value"
            @click="handleBackfill"
          >
            <Play :size="15" />{{ t('contentIndex.startBackfill') }}
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground disabled:opacity-50"
            :disabled="admin.actionBusy.value || !admin.status.value"
            @click="handlePauseResume"
          >
            <Pause v-if="!admin.status.value?.paused" :size="15" /><Play v-else :size="15" />{{ pauseLabel }}
          </button>
        </div>
      </div>

      <div class="rounded-lg border border-border bg-card p-4">
        <div class="flex items-center justify-between gap-3">
          <h3 class="font-medium text-foreground">{{ t('contentIndex.progress') }}</h3>
          <span class="text-sm text-muted-foreground">{{ progressLabel }}</span>
        </div>
        <div class="mt-3 h-2 overflow-hidden rounded-full bg-muted">
          <div class="h-full rounded-full bg-primary transition-all" :style="{ width: progressLabel }" />
        </div>
        <div class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div v-for="entry in statusEntries" :key="entry.key" class="rounded-md bg-muted/50 p-3">
            <div class="text-xs text-muted-foreground">{{ t(`contentIndex.status.${entry.key}`) }}</div>
            <div class="mt-1 text-lg font-semibold text-foreground">{{ entry.value }}</div>
          </div>
        </div>
      </div>
    </section>

    <section class="rounded-lg border border-border bg-card">
      <div class="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 class="font-medium text-foreground">{{ t('contentIndex.problemFiles') }}</h3>
          <p class="mt-1 text-xs text-muted-foreground">{{ t('contentIndex.problemFilesDescription') }}</p>
        </div>
        <select
          class="rounded-md border border-border bg-background px-3 py-2 text-sm"
          :value="admin.fileStatus.value"
          @change="handleFileStatusChange"
        >
          <option value="failed">{{ t('contentIndex.status.failed') }}</option>
          <option value="unsupported">{{ t('contentIndex.status.unsupported') }}</option>
        </select>
      </div>

      <div v-if="admin.filesLoading.value" class="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
        <LoaderCircle :size="17" class="animate-spin" />{{ t('contentIndex.loadingFiles') }}
      </div>
      <div v-else-if="admin.files.value.length === 0" class="p-8 text-center text-sm text-muted-foreground">
        {{ t('contentIndex.noProblemFiles') }}
      </div>
      <div v-else class="overflow-x-auto">
        <table class="w-full min-w-[720px] text-sm">
          <thead class="border-b border-border text-left text-xs text-muted-foreground">
            <tr>
              <th class="px-4 py-3 font-medium">{{ t('contentIndex.table.book') }}</th>
              <th class="px-4 py-3 font-medium">{{ t('contentIndex.table.format') }}</th>
              <th class="px-4 py-3 font-medium">{{ t('contentIndex.table.status') }}</th>
              <th class="px-4 py-3 font-medium">{{ t('contentIndex.table.reason') }}</th>
              <th class="px-4 py-3 text-right font-medium">{{ t('contentIndex.table.actions') }}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border">
            <tr v-for="file in admin.files.value" :key="file.bookFileId">
              <td class="max-w-72 px-4 py-3">
                <div class="truncate font-medium text-foreground">{{ file.title }}</div>
                <div class="truncate text-xs text-muted-foreground">{{ file.authors.join(', ') }}</div>
              </td>
              <td class="px-4 py-3 uppercase text-muted-foreground">{{ file.format }}</td>
              <td class="px-4 py-3">{{ t(`contentIndex.status.${file.status}`) }}</td>
              <td class="max-w-80 px-4 py-3">
                <span class="line-clamp-2 text-xs text-muted-foreground">{{ file.lastError || file.reason || '-' }}</span>
              </td>
              <td class="px-4 py-3 text-right">
                <button
                  type="button"
                  class="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50"
                  :disabled="admin.retryingFileId.value === file.bookFileId"
                  @click="handleRetry(file)"
                >
                  <RotateCcw :size="13" :class="admin.retryingFileId.value === file.bookFileId ? 'animate-spin' : ''" />{{ t('contentIndex.retry') }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="flex items-center justify-between border-t border-border px-4 py-3 text-sm text-muted-foreground">
        <span>{{ t('contentIndex.pageInfo', { page: admin.filesPage.value, total: admin.totalPages.value, count: admin.filesTotal.value }) }}</span>
        <div class="flex gap-2">
          <button
            type="button"
            class="rounded-md border border-border px-2.5 py-1.5 text-xs disabled:opacity-50"
            :disabled="!showPrevious"
            @click="handlePreviousPage"
          >
            {{ t('contentIndex.previous') }}
          </button>
          <button
            type="button"
            class="rounded-md border border-border px-2.5 py-1.5 text-xs disabled:opacity-50"
            :disabled="!showNext"
            @click="handleNextPage"
          >
            {{ t('contentIndex.next') }}
          </button>
        </div>
      </div>
    </section>
  </div>
</template>
