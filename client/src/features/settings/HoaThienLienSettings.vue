<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { ChevronLeft, ChevronRight, Flower2, Loader2, Pencil, Trash2, Upload } from '@lucide/vue'
import type { HoaThienLienDetails, HoaThienLienFolder, HoaThienLienImage } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import HoaThienLienEditDialog from '@/features/hoa-thien-lien/components/HoaThienLienEditDialog.vue'
import HoaThienLienViewer from '@/features/hoa-thien-lien/components/HoaThienLienViewer.vue'
import { formatBytes } from '@/lib/formatting'
import {
  HOA_THIEN_LIEN_ACCEPT,
  hoaThienLienImageUrl,
  hoaThienLienThumbnailUrl,
  useHoaThienLien,
  type HoaThienLienUploadError,
  type HoaThienLienUploadFailure,
} from '@/features/hoa-thien-lien/composables/useHoaThienLien'

const props = withDefaults(defineProps<{ folder?: HoaThienLienFolder }>(), { folder: 'hoa-thien-lien' })

const { t } = useI18n()
const { isDemoRestrictedAccount } = usePermissions()
const { images, total, page, pageCount, loading, loadFailed, uploading, uploadDone, uploadTotal, load, upload, updateDetails, remove } =
  useHoaThienLien(props.folder)

const isDragging = ref(false)
const failures = ref<HoaThienLienUploadFailure[]>([])
const pendingDelete = ref<HoaThienLienImage | null>(null)
const deleting = ref(false)
const editing = ref<HoaThienLienImage | null>(null)
const savingDetails = ref(false)
const viewed = ref<HoaThienLienImage | null>(null)

const uploadDisabled = computed(() => uploading.value || isDemoRestrictedAccount.value)
const uploadSurfaceClass = computed(() => {
  if (uploadDisabled.value) return 'cursor-not-allowed border-border opacity-60'
  if (isDragging.value) return 'cursor-pointer border-primary bg-primary/5'
  return 'cursor-pointer border-border hover:border-muted-foreground/40 hover:bg-muted/30'
})

const failureMessages = computed<Record<HoaThienLienUploadError, string>>(() => ({
  tooLarge: t('settings.hoaThienLien.errors.tooLarge'),
  duplicate: t('settings.hoaThienLien.errors.duplicate'),
  unsupported: t('settings.hoaThienLien.errors.unsupported'),
  failed: t('settings.hoaThienLien.errors.failed'),
}))

onMounted(reload)

function reload() {
  void load()
}

function previousPage() {
  void load(page.value - 1)
}

function nextPage() {
  void load(page.value + 1)
}

async function processFiles(files: File[]) {
  if (uploadDisabled.value || files.length === 0) return
  failures.value = await upload(files)
  const succeeded = files.length - failures.value.length
  if (succeeded > 0) toast.success(t('settings.hoaThienLien.uploaded', { count: succeeded }))
}

function handleFileInput(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  void processFiles(files)
}

function handleDragOver() {
  isDragging.value = true
}

function handleDragLeave() {
  isDragging.value = false
}

function handleDrop(event: DragEvent) {
  isDragging.value = false
  void processFiles(Array.from(event.dataTransfer?.files ?? []))
}

function openViewer(event: MouseEvent, image: HoaThienLienImage) {
  if (event.metaKey || event.ctrlKey || event.shiftKey) return
  event.preventDefault()
  viewed.value = image
}

function updateViewed(updated: HoaThienLienImage) {
  images.value = images.value.map((item) => (item.id === updated.id ? updated : item))
  viewed.value = updated
}

function closeViewer() {
  viewed.value = null
}

function startEdit(image: HoaThienLienImage) {
  editing.value = image
}

function cancelEdit() {
  editing.value = null
}

async function saveDetails(details: HoaThienLienDetails) {
  if (!editing.value) return
  savingDetails.value = true
  const saved = await updateDetails(editing.value.id, details)
  savingDetails.value = false
  if (saved) {
    editing.value = null
    toast.success(t('settings.hoaThienLien.details.saved'))
  } else {
    toast.error(t('settings.hoaThienLien.details.saveFailed'))
  }
}

function requestDelete(image: HoaThienLienImage) {
  pendingDelete.value = image
}

function cancelDelete() {
  pendingDelete.value = null
}

async function confirmDelete() {
  if (!pendingDelete.value) return
  deleting.value = true
  const removed = await remove(pendingDelete.value.id)
  deleting.value = false
  pendingDelete.value = null
  if (removed) toast.success(t('settings.hoaThienLien.deleted'))
  else toast.error(t('settings.hoaThienLien.deleteFailed'))
}
</script>

<template>
  <div>
    <label
      class="relative flex items-center gap-3 rounded-lg border-2 border-dashed bg-card px-4 py-3 shadow-xs transition-colors focus-within:ring-2 focus-within:ring-ring"
      :class="uploadSurfaceClass"
      data-testid="hoa-thien-lien-upload"
      @dragover.prevent="handleDragOver"
      @dragleave="handleDragLeave"
      @drop.prevent="handleDrop"
    >
      <span class="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Loader2 v-if="uploading" :size="20" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
        <Upload v-else :size="20" aria-hidden="true" />
      </span>
      <span class="grid min-w-0 gap-0.5">
        <span class="text-sm font-medium text-foreground" aria-live="polite">
          {{ uploading ? t('settings.hoaThienLien.uploading', { done: uploadDone, total: uploadTotal }) : t('settings.hoaThienLien.uploadPrompt') }}
        </span>
        <span class="text-xs text-muted-foreground">{{ t('settings.hoaThienLien.uploadHint') }}</span>
      </span>
      <input
        type="file"
        multiple
        class="absolute inset-0 opacity-0"
        :class="uploadDisabled ? 'cursor-not-allowed' : 'cursor-pointer'"
        :accept="HOA_THIEN_LIEN_ACCEPT"
        :disabled="uploadDisabled"
        @change="handleFileInput"
      />
    </label>

    <ul v-if="failures.length > 0" class="mt-3 space-y-1" role="alert">
      <li v-for="(failure, index) in failures" :key="index" class="break-words rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
        {{ failure.fileName }}: {{ failureMessages[failure.reason] }}
      </li>
    </ul>

    <div class="mb-2 mt-6 flex items-center justify-between gap-3">
      <p class="settings-group-label mb-0">{{ t('settings.hoaThienLien.allImages') }}</p>
      <span class="text-xs text-muted-foreground">{{ t('settings.hoaThienLien.imageCount', { count: total }) }}</span>
    </div>

    <div v-if="loadFailed" class="flex flex-col items-center gap-3 rounded-lg border border-border bg-card px-6 py-10 text-center">
      <p class="text-sm text-foreground">{{ t('settings.hoaThienLien.loadFailed') }}</p>
      <Button variant="outline" size="sm" @click="reload">{{ t('common.retry') }}</Button>
    </div>
    <p v-else-if="loading && images.length === 0" class="py-10 text-center text-sm text-muted-foreground">{{ t('common.loading') }}</p>
    <div
      v-else-if="images.length === 0"
      class="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border bg-card px-6 py-12 text-center"
      data-testid="hoa-thien-lien-empty"
    >
      <Flower2 :size="28" class="text-muted-foreground" aria-hidden="true" />
      <p class="text-sm text-muted-foreground">{{ t('settings.hoaThienLien.empty') }}</p>
    </div>
    <ul v-else class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-4" :aria-busy="loading">
      <li v-for="image in images" :key="image.id" class="overflow-hidden rounded-lg border border-border bg-card shadow-xs">
        <a
          :href="hoaThienLienImageUrl(image.id)"
          target="_blank"
          rel="noopener"
          @click="openViewer($event, image)"
          class="block aspect-[4/3] cursor-zoom-in bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <img
            :src="hoaThienLienThumbnailUrl(image.id)"
            :alt="image.originalFileName"
            :width="image.width"
            :height="image.height"
            loading="lazy"
            class="size-full object-contain"
          />
        </a>
        <div class="flex items-center gap-2 p-2">
          <div class="min-w-0 flex-1">
            <p class="truncate text-xs font-medium text-foreground" :title="image.title || image.originalFileName">
              {{ image.title || image.originalFileName }}
            </p>
            <p class="truncate text-xs text-muted-foreground">{{ image.width }} x {{ image.height }}, {{ formatBytes(image.fileSize) }}</p>
          </div>
          <Button
            v-if="!isDemoRestrictedAccount"
            variant="ghost"
            size="icon-sm"
            class="shrink-0"
            :aria-label="t('settings.hoaThienLien.editImage', { name: image.title || image.originalFileName })"
            @click="startEdit(image)"
          >
            <Pencil :size="14" />
          </Button>
          <Button
            v-if="!isDemoRestrictedAccount"
            variant="destructive-ghost"
            size="icon-sm"
            class="shrink-0"
            :aria-label="t('settings.hoaThienLien.deleteImage', { name: image.originalFileName })"
            @click="requestDelete(image)"
          >
            <Trash2 :size="14" />
          </Button>
        </div>
      </li>
    </ul>

    <div v-if="pageCount > 1" class="mt-4 flex items-center justify-center gap-3">
      <Button
        variant="outline"
        size="icon-sm"
        :disabled="loading || page === 0"
        :aria-label="t('settings.hoaThienLien.previousPage')"
        @click="previousPage"
      >
        <ChevronLeft :size="16" />
      </Button>
      <span class="text-xs text-muted-foreground">{{ t('settings.hoaThienLien.pageOf', { page: page + 1, total: pageCount }) }}</span>
      <Button
        variant="outline"
        size="icon-sm"
        :disabled="loading || page + 1 >= pageCount"
        :aria-label="t('settings.hoaThienLien.nextPage')"
        @click="nextPage"
      >
        <ChevronRight :size="16" />
      </Button>
    </div>

    <HoaThienLienViewer :image="viewed" @updated="updateViewed" @close="closeViewer" />
    <HoaThienLienEditDialog :image="editing" :folder="folder" :busy="savingDetails" @save="saveDetails" @cancel="cancelEdit" />
    <ConfirmDialog
      :open="pendingDelete !== null"
      :title="t('settings.hoaThienLien.deleteTitle')"
      :description="t('settings.hoaThienLien.deleteDescription', { name: pendingDelete?.originalFileName ?? '' })"
      :confirm-label="t('common.delete')"
      :busy="deleting"
      @confirm="confirmDelete"
      @cancel="cancelDelete"
    />
  </div>
</template>
