<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { AlertTriangle, Bookmark, LoaderCircle, Trash2 } from '@lucide/vue'
import type { PdfBookmarksStatus, PdfPageBookmark } from '../composables/usePdfBookmarks'

const props = defineProps<{
  bookmarks: PdfPageBookmark[]
  status: PdfBookmarksStatus
  currentPage: number
  totalPages: number
  busy?: boolean
}>()

const emit = defineEmits<{
  navigate: [page: number]
  remove: [id: number]
  retry: []
}>()

const { t } = useI18n()

const rows = computed(() =>
  props.bookmarks.map((bookmark) => ({
    bookmark,
    outOfRange: props.totalPages > 0 && bookmark.pageNumber > props.totalPages,
    current: bookmark.pageNumber === props.currentPage,
  })),
)

function handleNavigate(bookmark: PdfPageBookmark, outOfRange: boolean) {
  if (outOfRange) return
  emit('navigate', bookmark.pageNumber)
}

function handleRemove(id: number) {
  emit('remove', id)
}

function handleRetry() {
  emit('retry')
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col" data-pdf-bookmarks-panel>
    <div v-if="props.status === 'loading' || props.status === 'idle'" class="flex flex-1 items-center justify-center p-6" role="status">
      <LoaderCircle :size="20" class="animate-spin text-primary" aria-hidden="true" />
      <span class="sr-only">{{ t('reader.pdf.bookmarks.loading') }}</span>
    </div>

    <div v-else-if="props.status === 'error'" class="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <AlertTriangle :size="22" class="text-destructive" aria-hidden="true" />
      <p class="text-xs text-muted-foreground">{{ t('reader.pdf.bookmarks.loadError') }}</p>
      <button
        type="button"
        class="rounded-md border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
        @click="handleRetry"
      >
        {{ t('reader.retry') }}
      </button>
    </div>

    <div v-else-if="rows.length === 0" class="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
      <Bookmark :size="22" class="text-muted-foreground" aria-hidden="true" />
      <p class="text-xs text-muted-foreground">{{ t('reader.pdf.bookmarks.empty') }}</p>
    </div>

    <ul v-else class="min-h-0 flex-1 overflow-y-auto p-2" :aria-label="t('reader.pdf.bookmarks.tab')">
      <li v-for="row in rows" :key="row.bookmark.id" class="group flex items-center gap-1 rounded-md" :class="row.current ? 'bg-primary/10' : ''">
        <button
          type="button"
          class="flex min-w-0 flex-1 items-start gap-2 rounded-md px-2 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          :class="row.outOfRange ? 'cursor-not-allowed' : 'hover:bg-muted'"
          :aria-disabled="row.outOfRange"
          :aria-current="row.current ? 'location' : undefined"
          :data-out-of-range="row.outOfRange ? '' : undefined"
          @click="handleNavigate(row.bookmark, row.outOfRange)"
        >
          <span
            class="mt-0.5 shrink-0 rounded bg-muted px-1.5 text-[11px] font-semibold tabular-nums"
            :class="row.current ? 'text-primary' : 'text-muted-foreground'"
          >
            {{ row.bookmark.pageNumber }}
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm" :class="row.outOfRange ? 'text-muted-foreground line-through' : 'text-foreground'">
              {{ row.bookmark.title }}
            </span>
            <span v-if="row.outOfRange" class="mt-0.5 block text-[11px] text-destructive">
              {{ t('reader.pdf.bookmarks.outOfRange', { page: row.bookmark.pageNumber, total: props.totalPages }) }}
            </span>
          </span>
        </button>
        <button
          type="button"
          class="viewer-btn shrink-0"
          :aria-label="t('reader.pdf.bookmarks.remove', { page: row.bookmark.pageNumber })"
          :disabled="props.busy"
          @click="handleRemove(row.bookmark.id)"
        >
          <Trash2 :size="15" />
        </button>
      </li>
    </ul>
  </div>
</template>
