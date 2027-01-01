<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { AlertTriangle, BookOpen, Download, Languages, Loader2, Trash2, X } from '@lucide/vue'
import { Permission } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { Select } from '@/components/ui/select'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { downloadFromUrl } from '@/lib/download'
import { errorMessage } from '@/lib/api-json'
import {
  bookTranslationDownloadUrl,
  estimateBookTranslation,
  getTranslationStatus,
  type BookTranslationJob,
  type TranslationJobEstimate,
  type TranslationLanguage,
} from './parallel/api/translation.api'
import { useBookTranslationJobs } from './parallel/composables/useBookTranslationJobs'
import { availableJobLanguages, estimateBookCharacters, isActiveJob, isReadableJob, jobProgressPercent } from './parallel/lib/book-translation'

const props = withDefaults(
  defineProps<{
    bookId: number
    fileId: number
    pageCount?: number | null
    sizeBytes?: number | null
    /** Passed by the reader, which already knows them; the book page loads them itself. */
    languages?: TranslationLanguage[]
    /** Passed by the reader with the languages: whether an AI provider is configured for new jobs. */
    providerEnabled?: boolean
  }>(),
  { providerEnabled: true },
)

const { t, n } = useI18n()
const router = useRouter()
const { hasPermission } = usePermissions()

// Translations already made for this book are shared with everyone who can read it, so listing,
// reading and downloading them needs no AI permission. Starting, cancelling or deleting a job spends
// or removes provider work, so those stay behind the AI permission and a configured provider.
const canTranslate = computed(() => hasPermission(Permission.ReaderAiTranslate))
const inReader = props.languages !== undefined
const translationEnabled = ref(inReader && props.providerEnabled)
const loadedLanguages = shallowRef<TranslationLanguage[]>([])
const languageList = computed(() => props.languages ?? loadedLanguages.value)

const canGenerate = computed(() => canTranslate.value && translationEnabled.value)

const { jobs, loading, loadFailed, busyJobId, creating, refresh, create, remove } = useBookTranslationJobs(
  () => props.bookId,
  () => props.fileId,
)

/** A reader without the AI permission has no use for failed, outdated or other unreadable jobs. */
const visibleJobs = computed(() => (canTranslate.value ? jobs.value : jobs.value.filter((job) => isReadableJob(job) || isActiveJob(job))))
const loaded = ref(false)

const selectableLanguages = computed(() => availableJobLanguages(languageList.value, jobs.value))
const selectedLang = ref('')
const confirmOpen = ref(false)
const estimating = ref(false)
const serverEstimate = shallowRef<TranslationJobEstimate | null>(null)
const pendingRemoval = ref<BookTranslationJob | null>(null)

const estimate = computed(() => estimateBookCharacters({ pageCount: props.pageCount, sizeBytes: props.sizeBytes }))
const canCreate = computed(() => canGenerate.value && selectableLanguages.value.length > 0)
// On the book page a reader only sees the panel when there is something to read. In the reader it
// was opened on purpose, so it always answers, even if only to say nothing is shared yet.
const visible = computed(() => canGenerate.value || visibleJobs.value.length > 0 || (inReader && loaded.value))

watch(
  selectableLanguages,
  (options) => {
    if (!options.some((language) => language.code === selectedLang.value)) selectedLang.value = options[0]?.code ?? ''
  },
  { immediate: true },
)

onMounted(async () => {
  const statusLoad = inReader
    ? Promise.resolve()
    : getTranslationStatus().then(
        (status) => {
          translationEnabled.value = status.enabled
          loadedLanguages.value = status.languages
        },
        () => {
          translationEnabled.value = false
        },
      )
  await Promise.all([statusLoad, refresh()])
  loaded.value = true
})

function languageName(code: string): string {
  return languageList.value.find((language) => language.code === code)?.name ?? code
}

function statusLabel(job: BookTranslationJob): string {
  if (job.status === 'ready' && job.stale) return t('reader.bookTranslations.status.stale')
  return t(`reader.bookTranslations.status.${job.status}`)
}

function progressLabel(job: BookTranslationJob): string {
  if (!job.totalSegments) return t('reader.bookTranslations.progressCounting')
  return t('reader.bookTranslations.progress', { done: job.doneSegments, total: job.totalSegments })
}

function setSelectedLang(value: string | number) {
  selectedLang.value = String(value)
}

/**
 * The server counts the real segments before a job is created. If that fails the dialog still
 * opens with the rough page or file-size estimate, so the cost warning is never skipped.
 */
async function requestCreate() {
  const lang = selectedLang.value
  if (!lang) return
  serverEstimate.value = null
  estimating.value = true
  confirmOpen.value = true
  try {
    const result = await estimateBookTranslation(props.bookId, props.fileId, lang)
    if (confirmOpen.value && selectedLang.value === lang) serverEstimate.value = result
  } catch {
    serverEstimate.value = null
  } finally {
    estimating.value = false
  }
}

function cancelCreate() {
  confirmOpen.value = false
}

async function confirmCreate() {
  const lang = selectedLang.value
  if (!lang) return
  try {
    await create(lang)
    toast.success(t('reader.bookTranslations.created', { language: languageName(lang) }))
  } catch (reason) {
    toast.error(errorMessage(reason, 'reader.bookTranslations.errors.createFailed'))
  } finally {
    confirmOpen.value = false
  }
}

function requestRemove(job: BookTranslationJob) {
  pendingRemoval.value = job
}

function cancelRemove() {
  pendingRemoval.value = null
}

async function confirmRemove() {
  const job = pendingRemoval.value
  if (!job) return
  try {
    await remove(job)
  } catch (reason) {
    toast.error(errorMessage(reason, 'reader.bookTranslations.errors.deleteFailed'))
  } finally {
    pendingRemoval.value = null
  }
}

function openTranslation(job: BookTranslationJob) {
  void router.push({
    name: 'reader',
    params: { bookId: props.bookId, fileId: props.fileId },
    query: { format: 'epub', translation: String(job.id) },
  })
}

async function downloadTranslation(job: BookTranslationJob) {
  try {
    await downloadFromUrl(bookTranslationDownloadUrl(props.bookId, props.fileId, job.id), `translation-${job.targetLang}.epub`)
  } catch {
    toast.error(t('reader.bookTranslations.errors.downloadFailed'))
  }
}

async function handleRetryLoad() {
  await refresh()
}

const confirmDescription = computed(() => {
  const language = languageName(selectedLang.value)
  if (estimating.value) return t('reader.bookTranslations.estimating', { language })
  if (serverEstimate.value) {
    return t('reader.bookTranslations.confirmWithCount', {
      language,
      characters: n(serverEstimate.value.totalCharacters),
      segments: serverEstimate.value.totalSegments,
    })
  }
  if (!estimate.value) return t('reader.bookTranslations.confirmNoEstimate', { language })
  return t('reader.bookTranslations.confirmWithEstimate', { language, characters: n(estimate.value.characters) })
})

const removalTitle = computed(() =>
  pendingRemoval.value && isActiveJob(pendingRemoval.value) ? t('reader.bookTranslations.cancelJob') : t('reader.bookTranslations.deleteJob'),
)
</script>

<template>
  <section v-if="visible" class="rounded-xl border border-border bg-card p-4" data-testid="book-translations-panel">
    <header class="flex items-center gap-2">
      <Languages class="size-4 text-muted-foreground" aria-hidden="true" />
      <h3 class="text-sm font-semibold text-foreground">{{ t('reader.bookTranslations.title') }}</h3>
    </header>

    <div v-if="canCreate" class="mt-3 space-y-2">
      <div class="flex items-end gap-2">
        <div class="min-w-0 flex-1 space-y-1.5">
          <label class="text-xs font-medium text-muted-foreground" for="book-translation-language">{{ t('reader.parallel.targetLanguage') }}</label>
          <Select id="book-translation-language" :model-value="selectedLang" @update:model-value="setSelectedLang">
            <option v-for="language in selectableLanguages" :key="language.code" :value="language.code">{{ language.name }}</option>
          </Select>
        </div>
        <Button :disabled="creating || !selectedLang" data-testid="book-translation-create" @click="requestCreate">
          <Loader2 v-if="creating" class="size-4 animate-spin" />
          {{ t('reader.bookTranslations.create') }}
        </Button>
      </div>
      <p class="flex items-start gap-1.5 text-xs text-muted-foreground">
        <AlertTriangle class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span v-if="estimate">
          {{
            estimate.basis === 'pages'
              ? t('reader.bookTranslations.estimateFromPages', { characters: n(estimate.characters) })
              : t('reader.bookTranslations.estimateFromSize', { characters: n(estimate.characters) })
          }}
        </span>
        <span v-else>{{ t('reader.bookTranslations.estimateUnknown') }}</span>
      </p>
    </div>

    <div v-if="loading && jobs.length === 0" class="mt-3 flex justify-center py-3">
      <Loader2 class="size-5 animate-spin text-muted-foreground" aria-hidden="true" />
    </div>
    <div v-else-if="loadFailed" class="mt-3 flex items-center justify-between gap-2 text-xs text-destructive">
      <span>{{ t('reader.bookTranslations.errors.loadFailed') }}</span>
      <Button size="sm" variant="outline" @click="handleRetryLoad">{{ t('common.retry') }}</Button>
    </div>

    <p v-if="!canTranslate && visibleJobs.length > 0" class="mt-2 text-xs text-muted-foreground" data-testid="book-translation-shared-note">
      {{ t('translationFiles.aiShared.panelNote') }}
    </p>

    <ul v-if="visibleJobs.length > 0" class="mt-3 divide-y divide-border" data-testid="book-translation-jobs">
      <li v-for="job in visibleJobs" :key="job.id" class="py-2.5">
        <div class="flex items-center justify-between gap-2">
          <p class="flex min-w-0 items-center gap-1.5 text-sm font-medium text-foreground">
            <span class="truncate">{{ languageName(job.targetLang) }}</span>
            <span
              v-if="job.origin === 'auto'"
              class="shrink-0 rounded-full bg-primary/10 px-1.5 py-px text-[10px] font-semibold text-primary"
              data-testid="book-translation-auto-badge"
            >
              {{ t('reader.bookTranslations.originAuto') }}
            </span>
          </p>
          <span class="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{{ statusLabel(job) }}</span>
        </div>

        <div v-if="isActiveJob(job)" class="mt-2">
          <div
            class="h-1.5 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            :aria-valuenow="jobProgressPercent(job) ?? undefined"
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <div class="h-full rounded-full bg-primary transition-[width] duration-500" :style="{ width: `${jobProgressPercent(job) ?? 0}%` }" />
          </div>
          <p class="mt-1 text-[11px] text-muted-foreground">{{ progressLabel(job) }}</p>
        </div>

        <p v-if="job.status === 'failed'" class="mt-1 text-[11px] text-destructive">
          {{ job.errorCode ? t('reader.bookTranslations.failedWithCode', { code: job.errorCode }) : t('reader.bookTranslations.failed') }}
        </p>
        <p v-else-if="job.status === 'ready' && job.stale" class="mt-1 text-[11px] text-muted-foreground">
          {{ t('reader.bookTranslations.staleHint') }}
        </p>

        <div class="mt-2 flex flex-wrap gap-1.5">
          <template v-if="isReadableJob(job)">
            <Button size="sm" data-testid="book-translation-read" @click="openTranslation(job)">
              <BookOpen class="size-3.5" />
              {{ t('reader.bookTranslations.read') }}
            </Button>
            <Button size="sm" variant="outline" @click="downloadTranslation(job)">
              <Download class="size-3.5" />
              {{ t('reader.bookTranslations.download') }}
            </Button>
          </template>
          <Button v-if="canTranslate" size="sm" variant="ghost" :disabled="busyJobId === job.id" @click="requestRemove(job)">
            <X v-if="isActiveJob(job)" class="size-3.5" />
            <Trash2 v-else class="size-3.5" />
            {{ isActiveJob(job) ? t('reader.bookTranslations.cancelJob') : t('reader.bookTranslations.deleteJob') }}
          </Button>
        </div>
      </li>
    </ul>
    <p v-else-if="!loading && !loadFailed" class="mt-3 text-xs text-muted-foreground" data-testid="book-translation-empty">
      {{ canGenerate ? t('reader.bookTranslations.empty') : t('translationFiles.aiShared.panelEmpty') }}
    </p>

    <ConfirmDialog
      :open="confirmOpen"
      :title="t('reader.bookTranslations.confirmTitle')"
      :description="confirmDescription"
      :confirm-label="t('reader.bookTranslations.create')"
      :busy="creating"
      :confirm-disabled="estimating"
      :destructive="false"
      @confirm="confirmCreate"
      @cancel="cancelCreate"
    />
    <ConfirmDialog
      :open="pendingRemoval !== null"
      :title="removalTitle"
      :description="pendingRemoval ? t('reader.bookTranslations.removeConfirm', { language: languageName(pendingRemoval.targetLang) }) : ''"
      :confirm-label="removalTitle"
      :busy="busyJobId !== null"
      @confirm="confirmRemove"
      @cancel="cancelRemove"
    />
  </section>
</template>
