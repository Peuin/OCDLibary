<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, ChevronsUpDown } from '@lucide/vue'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

const props = defineProps<{
  pageStart: number
  pageEnd: number
  totalPages: number
  /** 0–100, the figure the reader stores. */
  percent: number
  canPrev: boolean
  canNext: boolean
  /** Bookmarks loaded: only then is the toggle shown. */
  bookmarkAvailable: boolean
  bookmarked: boolean
  bookmarkBusy?: boolean
}>()

const emit = defineEmits<{
  previousPage: []
  nextPage: []
  /** 0–1 along the document. */
  seek: [fraction: number]
  goToPage: [page: number]
  toggleBookmark: []
}>()

const { t } = useI18n()

const hasPages = computed(() => props.totalPages > 0)
const fraction = computed(() => (hasPages.value ? Math.min(Math.max(props.percent / 100, 0), 1) : 0))
const roundedPercent = computed(() => Math.round(fraction.value * 100))
const pageText = computed(() => {
  if (!hasPages.value) return '0'
  return props.pageEnd > props.pageStart ? `${props.pageStart}–${props.pageEnd}` : String(props.pageStart)
})
const pageLabel = computed(() => t('reader.pdf.footer.pageLabel', { page: pageText.value, total: props.totalPages, percent: roundedPercent.value }))
const progressValueText = computed(() =>
  t('reader.pdf.footer.progressValue', { page: pageText.value, total: props.totalPages, percent: roundedPercent.value }),
)

const editing = ref(false)
const pageInput = ref<string | number>('')
const pageInputRef = ref<HTMLInputElement | null>(null)

function handlePrevious() {
  emit('previousPage')
}

function handleNext() {
  emit('nextPage')
}

function handleToggleBookmark() {
  emit('toggleBookmark')
}

function bookmarkLabel() {
  return props.bookmarked ? t('reader.pdf.header.removeBookmark') : t('reader.pdf.header.addBookmark')
}

function handleSeek(event: Event) {
  if (!hasPages.value) return
  const value = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(value)) emit('seek', value)
}

function handleStartEditing() {
  if (!hasPages.value) return
  pageInput.value = String(props.pageStart)
  editing.value = true
  void nextTick(() => {
    pageInputRef.value?.focus()
    pageInputRef.value?.select()
  })
}

function handleCommitPage() {
  if (!editing.value) return
  editing.value = false
  const page = Number.parseInt(String(pageInput.value).trim(), 10)
  if (!Number.isFinite(page)) return
  emit('goToPage', Math.min(Math.max(page, 1), props.totalPages))
}

function handlePageInputKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    event.preventDefault()
    handleCommitPage()
  } else if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    editing.value = false
  }
}

function handlePageInputBlur() {
  handleCommitPage()
}
</script>

<template>
  <footer
    class="flex h-10 shrink-0 items-center gap-2 border-t border-border bg-background/90 px-2 backdrop-blur-md sm:h-11 sm:gap-3 sm:px-4"
    data-pdf-reader-footer
  >
    <Tooltip>
      <TooltipTrigger as-child>
        <button
          type="button"
          class="viewer-btn"
          :aria-label="t('reader.pdf.toolbar.previousPage')"
          :disabled="!props.canPrev"
          @click="handlePrevious"
        >
          <ChevronLeft :size="18" />
        </button>
      </TooltipTrigger>
      <TooltipContent>{{ t('reader.pdf.toolbar.previousPage') }}</TooltipContent>
    </Tooltip>

    <div class="relative flex h-6 flex-1 items-center">
      <input
        type="range"
        min="0"
        max="1"
        step="0.001"
        :value="fraction"
        :disabled="!hasPages"
        :aria-label="t('reader.pdf.footer.progress')"
        :aria-valuetext="progressValueText"
        class="relative z-10 h-1 w-full cursor-pointer appearance-none rounded-full disabled:cursor-not-allowed disabled:opacity-60"
        :style="{
          accentColor: 'var(--primary)',
          background: `linear-gradient(to right, var(--primary) ${fraction * 100}%, var(--border) ${fraction * 100}%)`,
        }"
        @change="handleSeek"
      />
    </div>

    <input
      v-if="editing"
      ref="pageInputRef"
      v-model="pageInput"
      type="number"
      inputmode="numeric"
      min="1"
      :max="props.totalPages"
      :aria-label="t('reader.pdf.footer.jumpToPage')"
      :placeholder="t('reader.pdf.footer.pagePlaceholder')"
      class="h-8 w-20 rounded border border-border bg-muted px-2 py-1 text-center text-sm tabular-nums text-foreground outline-none focus:ring-1 focus:ring-primary [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      @keydown="handlePageInputKeydown"
      @blur="handlePageInputBlur"
    />
    <Tooltip v-else>
      <TooltipTrigger as-child>
        <button
          type="button"
          class="inline-flex h-8 min-w-18 shrink-0 items-center justify-center gap-1 rounded-md border border-transparent px-2 text-center text-xs tabular-nums text-muted-foreground transition-colors hover:border-border hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60"
          :aria-label="t('reader.pdf.footer.jumpToPage')"
          :disabled="!hasPages"
          data-pdf-footer-page-label
          @click="handleStartEditing"
        >
          <span>{{ pageLabel }}</span>
          <ChevronsUpDown :size="12" aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent>{{ t('reader.pdf.footer.jumpToPage') }}</TooltipContent>
    </Tooltip>

    <Tooltip>
      <TooltipTrigger as-child>
        <button type="button" class="viewer-btn" :aria-label="t('reader.pdf.toolbar.nextPage')" :disabled="!props.canNext" @click="handleNext">
          <ChevronRight :size="18" />
        </button>
      </TooltipTrigger>
      <TooltipContent>{{ t('reader.pdf.toolbar.nextPage') }}</TooltipContent>
    </Tooltip>

    <Tooltip v-if="props.bookmarkAvailable">
      <TooltipTrigger as-child>
        <button
          type="button"
          class="viewer-btn"
          :class="props.bookmarked ? '!text-primary' : ''"
          :aria-label="bookmarkLabel()"
          :aria-pressed="props.bookmarked"
          :disabled="props.bookmarkBusy"
          data-pdf-bookmark-toggle
          @click="handleToggleBookmark"
        >
          <BookmarkCheck v-if="props.bookmarked" :size="18" />
          <Bookmark v-else :size="18" />
        </button>
      </TooltipTrigger>
      <TooltipContent>{{ bookmarkLabel() }}</TooltipContent>
    </Tooltip>
  </footer>
</template>
