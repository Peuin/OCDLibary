<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { BookOpenText, Download, Languages, Loader2, Plus, RotateCcw, Trash2 } from '@lucide/vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { formatBytes } from '@/lib/formatting'
import { formatDate } from '@/i18n/formatters'
import FileFormatGlyph from '@/features/book/components/detail/files/FileFormatGlyph.vue'
import { downloadTranslationFile } from '../api/translation-files.api'
import type { ReadableOriginal, TranslationFile } from '../api/translation-files.types'
import { errorCodeOf, languageLabel, useTranslationFiles } from '../composables/useTranslationFiles'
import AttachTranslationFileModal from './AttachTranslationFileModal.vue'

const props = defineProps<{
  bookId: number
  /** The book's own EPUB/PDF files a translation can be read beside. */
  originals: ReadableOriginal[]
  /** The file selected in the Files tab, preferred when it is readable. */
  selectedFileId?: number | null
}>()

const { t, te } = useI18n()
const router = useRouter()
const files = useTranslationFiles(() => props.bookId)

const attachOpen = ref(false)
const deleteTarget = ref<TranslationFile | null>(null)
const deleting = ref(false)
const downloadingId = ref<string | null>(null)

const preferredOriginal = computed<ReadableOriginal | null>(() => {
  const selected = props.originals.find((file) => file.id === props.selectedFileId)
  if (selected) return selected
  return props.originals.length === 1 ? (props.originals[0] ?? null) : null
})
const needsOriginalChoice = computed(() => !preferredOriginal.value && props.originals.length > 1)

function errorText(code: string): string {
  const key = `translationFiles.errors.${code}`
  return te(key) ? t(key) : t('translationFiles.errors.UNKNOWN')
}

function openAttach() {
  attachOpen.value = true
}

function closeAttach() {
  attachOpen.value = false
}

function handleUploaded(file: TranslationFile) {
  files.add(file)
  attachOpen.value = false
  toast.success(t('translationFiles.attached', { name: languageLabel(file.language) }))
}

function openParallel(file: TranslationFile, original: ReadableOriginal | null = preferredOriginal.value) {
  if (!original) return
  void router.push({
    name: 'reader',
    params: { bookId: props.bookId, fileId: original.id },
    query: { format: original.format, translationFile: file.id },
  })
}

async function download(file: TranslationFile) {
  if (downloadingId.value) return
  downloadingId.value = file.id
  try {
    await downloadTranslationFile(props.bookId, file)
  } catch (reason) {
    toast.error(errorText(errorCodeOf(reason)))
  } finally {
    downloadingId.value = null
  }
}

function askDelete(file: TranslationFile) {
  deleteTarget.value = file
}

function cancelDelete() {
  if (!deleting.value) deleteTarget.value = null
}

async function confirmDelete() {
  const target = deleteTarget.value
  if (!target || deleting.value) return
  deleting.value = true
  try {
    await files.remove(target.id)
    deleteTarget.value = null
    toast.success(t('translationFiles.deleted'))
  } catch (reason) {
    toast.error(errorText(errorCodeOf(reason)))
  } finally {
    deleting.value = false
  }
}

function retry() {
  void files.refresh()
}

function metaLine(file: TranslationFile): string {
  return [file.format.toUpperCase(), formatBytes(file.sizeBytes), formatDate(new Date(file.createdAt), { dateStyle: 'medium' })].join(' · ')
}
</script>

<template>
  <section
    class="flex shrink-0 flex-col rounded-xl border border-border bg-card"
    :aria-labelledby="`translation-files-${bookId}`"
    data-testid="translation-files"
  >
    <div class="flex min-h-[38px] shrink-0 items-center justify-between gap-3 border-b border-border px-3.5 py-1.5">
      <h3 :id="`translation-files-${bookId}`" class="text-[10.5px] font-bold uppercase leading-none tracking-[0.09em] text-muted-foreground">
        {{ t('translationFiles.title') }}
      </h3>
      <button
        v-if="files.canUpload.value"
        type="button"
        class="inline-flex h-7 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-testid="translation-files-attach"
        @click="openAttach"
      >
        <Plus class="size-3.5" aria-hidden="true" />
        {{ t('translationFiles.attach') }}
      </button>
    </div>

    <div class="px-3.5 py-3">
      <p class="text-[12.5px] leading-relaxed text-muted-foreground">{{ t('translationFiles.description') }}</p>

      <div v-if="files.loading.value && !files.loaded.value" class="mt-3 flex items-center gap-2 text-sm text-muted-foreground" role="status">
        <Loader2 class="size-4 animate-spin" aria-hidden="true" />
        {{ t('translationFiles.loading') }}
      </div>

      <div v-else-if="files.error.value" class="mt-3 flex flex-wrap items-center gap-2 text-sm" role="alert">
        <span class="text-destructive">{{ errorText(files.error.value) }}</span>
        <button type="button" class="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline" @click="retry">
          <RotateCcw class="size-3" aria-hidden="true" />
          {{ t('translationFiles.retry') }}
        </button>
      </div>

      <div
        v-else-if="files.items.value.length === 0"
        class="mt-3 flex items-start gap-3 rounded-lg border border-dashed border-border px-3 py-3"
        data-testid="translation-files-empty"
      >
        <Languages class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <p class="text-sm text-muted-foreground">
          {{ files.canUpload.value ? t('translationFiles.emptyCanUpload') : t('translationFiles.empty') }}
        </p>
      </div>

      <ul v-else class="mt-2 flex flex-col" data-testid="translation-files-list">
        <li
          v-for="file in files.items.value"
          :key="file.id"
          class="flex flex-wrap items-center gap-3 border-b border-border py-2.5 last:border-b-0"
          data-testid="translation-file-row"
        >
          <FileFormatGlyph :format="file.format" size="sm" />
          <div class="min-w-0 flex-1">
            <p class="truncate text-[13.5px] font-semibold leading-snug">
              {{ languageLabel(file.language) }}<span v-if="file.label" class="font-normal text-muted-foreground"> · {{ file.label }}</span>
            </p>
            <p class="truncate text-xs text-muted-foreground tabular-nums" :title="file.originalName">{{ metaLine(file) }}</p>
          </div>
          <div class="flex items-center gap-1">
            <DropdownMenu v-if="needsOriginalChoice">
              <DropdownMenuTrigger as-child>
                <button
                  type="button"
                  class="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  data-testid="translation-file-open"
                >
                  <BookOpenText class="size-3.5" aria-hidden="true" />
                  <span class="sr-only sm:not-sr-only">{{ t('translationFiles.openParallel') }}</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>{{ t('translationFiles.chooseOriginal') }}</DropdownMenuLabel>
                <DropdownMenuItem v-for="original in originals" :key="original.id" @select="openParallel(file, original)">
                  <span class="font-medium uppercase">{{ original.format }}</span>
                  <span class="truncate text-muted-foreground">{{ original.name }}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <button
              v-else
              type="button"
              class="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              :disabled="!preferredOriginal"
              :title="preferredOriginal ? t('translationFiles.openParallel') : t('translationFiles.noOriginal')"
              data-testid="translation-file-open"
              @click="openParallel(file)"
            >
              <BookOpenText class="size-3.5" aria-hidden="true" />
              <span class="sr-only sm:not-sr-only">{{ t('translationFiles.openParallel') }}</span>
            </button>
            <button
              v-if="file.canDownload"
              type="button"
              class="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              :aria-label="t('translationFiles.download')"
              :title="t('translationFiles.download')"
              :disabled="downloadingId === file.id"
              data-testid="translation-file-download"
              @click="download(file)"
            >
              <Loader2 v-if="downloadingId === file.id" class="size-4 animate-spin" aria-hidden="true" />
              <Download v-else class="size-4" aria-hidden="true" />
            </button>
            <button
              v-if="file.canDelete"
              type="button"
              class="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              :aria-label="t('translationFiles.delete')"
              :title="t('translationFiles.delete')"
              data-testid="translation-file-delete"
              @click="askDelete(file)"
            >
              <Trash2 class="size-4" aria-hidden="true" />
            </button>
          </div>
        </li>
      </ul>
    </div>

    <ConfirmDialog
      :open="deleteTarget !== null"
      :title="t('translationFiles.deleteTitle')"
      :description="deleteTarget ? t('translationFiles.deleteDescription', { name: deleteTarget.originalName }) : ''"
      :confirm-label="t('translationFiles.delete')"
      :busy="deleting"
      @confirm="confirmDelete"
      @cancel="cancelDelete"
    />

    <AttachTranslationFileModal
      v-if="attachOpen"
      :book-id="bookId"
      :max-bytes="files.maxBytes.value"
      @close="closeAttach"
      @uploaded="handleUploaded"
    />
  </section>
</template>
