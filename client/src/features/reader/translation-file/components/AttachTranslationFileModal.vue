<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { FileUp, Info, Loader2, RotateCcw, X } from '@lucide/vue'
import { Select } from '@/components/ui/select'
import { formatBytes } from '@/lib/formatting'
import { uploadTranslationFile, type UploadHandle } from '../api/translation-files.api'
import type { TranslationFile, TranslationFileErrorCode, TranslationFileFormat } from '../api/translation-files.types'
import { errorCodeOf, translationLanguageOptions } from '../composables/useTranslationFiles'
import { detectTranslationFormat, MAX_TRANSLATION_FILE_BYTES } from '../lib/file-validation'

const props = defineProps<{
  bookId: number
  /** From the list endpoint; 0 means the server did not say, so the 100 MiB ceiling applies. */
  maxBytes: number
}>()

const emit = defineEmits<{ close: []; uploaded: [file: TranslationFile] }>()

const { t, te } = useI18n()

const LABEL_MAX = 160
const languageOptions = translationLanguageOptions()
const fileInput = ref<HTMLInputElement | null>(null)
const file = ref<File | null>(null)
const detectedFormat = ref<TranslationFileFormat | null>(null)
const language = ref('vi')
const label = ref('')
const progress = ref(0)
const status = ref<'idle' | 'uploading' | 'error'>('idle')
const errorCode = ref<TranslationFileErrorCode | null>(null)
const dragging = ref(false)
let handle: UploadHandle | null = null

const limitBytes = computed(() => (props.maxBytes > 0 ? Math.min(props.maxBytes, MAX_TRANSLATION_FILE_BYTES) : MAX_TRANSLATION_FILE_BYTES))
const uploading = computed(() => status.value === 'uploading')
const canSubmit = computed(() => Boolean(file.value && detectedFormat.value && language.value) && !uploading.value)
const errorText = computed(() => {
  if (!errorCode.value) return null
  const key = `translationFiles.errors.${errorCode.value}`
  return te(key) ? t(key, { size: formatBytes(limitBytes.value) }) : t('translationFiles.errors.UNKNOWN')
})

async function pick(next: File | null | undefined) {
  if (!next || uploading.value) return
  errorCode.value = null
  status.value = 'idle'
  progress.value = 0
  if (next.size > limitBytes.value) {
    file.value = null
    errorCode.value = 'TOO_LARGE'
    return
  }
  const format = await detectTranslationFormat(next)
  if (!format) {
    file.value = null
    errorCode.value = 'FORMAT_MISMATCH'
    return
  }
  file.value = next
  detectedFormat.value = format
}

function openPicker() {
  fileInput.value?.click()
}

function onInputChange(event: Event) {
  const input = event.target as HTMLInputElement
  void pick(input.files?.[0])
  input.value = ''
}

function onDragOver(event: DragEvent) {
  event.preventDefault()
  dragging.value = true
}

function onDragLeave() {
  dragging.value = false
}

function onDrop(event: DragEvent) {
  event.preventDefault()
  dragging.value = false
  void pick(event.dataTransfer?.files?.[0])
}

function handleLanguage(value: string | number) {
  language.value = String(value)
}

async function submit() {
  if (!canSubmit.value || !file.value) return
  status.value = 'uploading'
  errorCode.value = null
  progress.value = 0
  handle = uploadTranslationFile(props.bookId, { file: file.value, language: language.value, label: label.value }, (percent) => {
    progress.value = percent
  })
  try {
    const created = await handle.promise
    status.value = 'idle'
    emit('uploaded', created)
  } catch (reason) {
    const code = errorCodeOf(reason)
    status.value = code === 'ABORTED' ? 'idle' : 'error'
    errorCode.value = code === 'ABORTED' ? null : code
  } finally {
    handle = null
  }
}

function cancelUpload() {
  handle?.abort()
}

function close() {
  handle?.abort()
  emit('close')
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') close()
}

onMounted(() => document.addEventListener('keydown', onKeydown))
onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown)
  handle?.abort()
})
</script>

<template>
  <Teleport to="body">
    <div class="fixed inset-0 z-[70] flex items-end justify-center md:items-center md:p-4">
      <button type="button" class="absolute inset-0 bg-black/50" :aria-label="t('common.cancel')" tabindex="-1" @click="close" />
      <div
        class="relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-lg border border-border bg-background shadow-2xl md:max-w-lg md:rounded-lg"
        role="dialog"
        aria-modal="true"
        aria-labelledby="attach-translation-title"
        data-testid="attach-translation-modal"
      >
        <div class="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 id="attach-translation-title" class="text-sm font-semibold">{{ t('translationFiles.modal.title') }}</h2>
          <button
            type="button"
            class="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            :aria-label="t('common.close')"
            @click="close"
          >
            <X class="size-4" aria-hidden="true" />
          </button>
        </div>

        <form class="flex flex-1 flex-col gap-4 overflow-y-auto p-5" @submit.prevent="submit">
          <input
            ref="fileInput"
            type="file"
            accept=".epub,.pdf,application/epub+zip,application/pdf"
            class="sr-only"
            tabindex="-1"
            @change="onInputChange"
          />

          <button
            type="button"
            class="flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            :class="dragging ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/30'"
            :disabled="uploading"
            data-testid="attach-translation-dropzone"
            @click="openPicker"
            @dragover="onDragOver"
            @dragleave="onDragLeave"
            @drop="onDrop"
          >
            <FileUp class="size-5 text-primary" aria-hidden="true" />
            <span v-if="file" class="max-w-full truncate text-sm font-medium" data-testid="attach-translation-filename">
              {{ file.name }} · {{ formatBytes(file.size) }}
            </span>
            <span v-else class="text-sm font-medium">{{ t('translationFiles.modal.dropzone') }}</span>
            <span class="text-xs text-muted-foreground">{{ t('translationFiles.modal.hint', { size: formatBytes(limitBytes) }) }}</span>
          </button>

          <div class="grid gap-3 sm:grid-cols-2">
            <div class="space-y-1.5">
              <label for="attach-translation-language" class="text-xs font-medium text-muted-foreground">
                {{ t('translationFiles.modal.language') }} <span class="text-destructive" aria-hidden="true">*</span>
              </label>
              <Select
                id="attach-translation-language"
                :model-value="language"
                required
                :disabled="uploading"
                data-testid="attach-translation-language"
                @update:model-value="handleLanguage"
              >
                <option v-for="option in languageOptions" :key="option.code" :value="option.code">{{ option.name }}</option>
              </Select>
            </div>
            <div class="space-y-1.5">
              <label for="attach-translation-label" class="text-xs font-medium text-muted-foreground">{{ t('translationFiles.modal.label') }}</label>
              <input
                id="attach-translation-label"
                v-model="label"
                type="text"
                :maxlength="LABEL_MAX"
                :disabled="uploading"
                :placeholder="t('translationFiles.modal.labelPlaceholder')"
                class="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                data-testid="attach-translation-label"
              />
            </div>
          </div>

          <p
            class="flex items-start gap-2 rounded-md bg-muted/50 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground"
            data-testid="attach-translation-sharing"
          >
            <Info class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            {{ t('translationFiles.modal.sharing') }}
          </p>

          <div v-if="uploading" class="space-y-1.5" role="status" aria-live="polite">
            <div class="flex items-center justify-between text-xs text-muted-foreground">
              <span class="inline-flex items-center gap-1.5"
                ><Loader2 class="size-3.5 animate-spin" aria-hidden="true" />{{ t('translationFiles.modal.uploading') }}</span
              >
              <span class="tabular-nums">{{ progress }}%</span>
            </div>
            <div
              class="h-1.5 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              :aria-valuenow="progress"
              aria-valuemin="0"
              aria-valuemax="100"
            >
              <div class="h-full bg-primary transition-[width] duration-150" :style="{ width: `${progress}%` }" />
            </div>
          </div>

          <p v-if="errorText" role="alert" class="text-xs text-destructive" data-testid="attach-translation-error">{{ errorText }}</p>

          <div class="mt-auto flex items-center justify-end gap-2 pt-1">
            <button
              v-if="uploading"
              type="button"
              class="rounded-md border border-border px-3 py-2 text-sm transition-colors hover:bg-muted"
              data-testid="attach-translation-cancel"
              @click="cancelUpload"
            >
              {{ t('translationFiles.modal.cancelUpload') }}
            </button>
            <button v-else type="button" class="rounded-md border border-border px-3 py-2 text-sm transition-colors hover:bg-muted" @click="close">
              {{ t('common.cancel') }}
            </button>
            <button
              type="submit"
              class="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
              :disabled="!canSubmit"
              data-testid="attach-translation-submit"
            >
              <RotateCcw v-if="status === 'error'" class="size-3.5" aria-hidden="true" />
              {{ status === 'error' ? t('translationFiles.modal.retry') : t('translationFiles.modal.submit') }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
