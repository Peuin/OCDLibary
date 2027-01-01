<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronLeft, ChevronRight, Crosshair, Link2, Link2Off, ListTree, Loader2, Percent, RotateCcw } from '@lucide/vue'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { TranslationFile, TranslationFileFormat } from '../api/translation-files.types'
import { loadAlignment, saveAlignment, type AlignmentKey } from '../lib/alignment-storage'
import type { SecondaryViewHandle } from '../lib/secondary-view'
import { createTranslationSyncCoordinator, type AlignmentState, type SyncLocator } from '../lib/translation-sync-coordinator'
import { buildChapterMapping, suggestRatioMode, type OutlineEntry } from '../lib/translation-sync'
import { translationFileTitle } from '../composables/useTranslationFiles'
import EpubTranslationView from './EpubTranslationView.vue'
import PdfTranslationView from './PdfTranslationView.vue'

const props = withDefaults(
  defineProps<{
    bookId: number
    file: TranslationFile
    originalFormat: TranslationFileFormat
    /** Original position when the pane opens. */
    initialPrimary?: SyncLocator | null
    /** The original's own TOC resolved to fractions (EPUB originals); never merged with the pane's. */
    primaryOutline?: OutlineEntry[]
    alignmentKey: AlignmentKey
    layout: 'split' | 'tabs'
    splitRatio: number
    visible: boolean
    /** `absolute` sits over the EPUB reader's frame; `flex` is a sibling column in the PDF reader. */
    placement?: 'absolute' | 'flex'
    /** `absolute` only: start below the EPUB reader's pinned header so the toolbar stays reachable. */
    headerInset?: boolean
  }>(),
  { initialPrimary: null, primaryOutline: () => [], placement: 'absolute', headerInset: false },
)

const emit = defineEmits<{
  'update:splitRatio': [ratio: number]
  /** The attachment could not be shown; the host closes the pane and says why. Never falls back to AI. */
  failed: [code: string]
}>()

const { t } = useI18n()

const KEYBOARD_RATIO_STEP = 0.02
const rootRef = ref<HTMLElement | null>(null)
const dragging = ref(false)
const loading = ref(true)
const handle = shallowRef<SecondaryViewHandle | null>(null)
const secondaryOutline = ref<OutlineEntry[]>([])
const secondaryLoc = ref<SyncLocator | null>(null)
const tocOpen = ref(false)

const saved = loadAlignment(props.alignmentKey)
const alignment = ref<AlignmentState>({ locked: false, offset: 0, pdfMode: 'page' })
const coordinator = createTranslationSyncCoordinator({
  originalFormat: props.originalFormat,
  translationFormat: props.file.format,
  initial: saved,
  seek: (target) => handle.value?.seek(target),
  onStateChange: (state) => {
    alignment.value = state
    saveAlignment(props.alignmentKey, state)
  },
})
alignment.value = coordinator.state
if (props.initialPrimary) coordinator.onPrimary(props.initialPrimary)

const kind = coordinator.kind
const sameFormat = computed(() => kind !== 'cross')
const title = computed(() => translationFileTitle(props.file))
const mappingEstimated = ref(kind === 'epub-epub')
const canResetOffset = computed(() => alignment.value.offset !== 0)
const primaryTotal = ref(props.initialPrimary?.total ?? 0)
const ratioSuggested = computed(() => {
  if (kind !== 'pdf-pdf') return false
  const originalTotal = primaryTotal.value
  const translationTotal = secondaryLoc.value?.total ?? 0
  return originalTotal > 0 && translationTotal > 0 && alignment.value.pdfMode === 'page' && suggestRatioMode(originalTotal, translationTotal)
})

// Opening position: follow the original straight away when the pair is locked.
const initialTarget = coordinator.targetFor(props.initialPrimary)
const initialFraction = computed(() => (initialTarget?.kind === 'fraction' ? initialTarget.fraction : (props.initialPrimary?.fraction ?? null)))
const initialPage = computed(() => (initialTarget?.kind === 'page' ? initialTarget.page : 1))

function handleReady(next: SecondaryViewHandle | null) {
  handle.value = next
  if (next) coordinator.realign()
}

function handleRelocate(loc: SyncLocator) {
  secondaryLoc.value = loc
  if (typeof loc.total === 'number') coordinator.setTranslationTotal(loc.total)
  coordinator.onSecondary(loc)
}

function handleOutline(entries: OutlineEntry[]) {
  secondaryOutline.value = entries
  rebuildMapping()
}

function handleLoading(value: boolean) {
  loading.value = value
}

function handleFailed(code: string) {
  loading.value = false
  emit('failed', code)
}

function rebuildMapping() {
  if (kind !== 'epub-epub') return
  const mapping = buildChapterMapping(props.primaryOutline, secondaryOutline.value)
  mappingEstimated.value = mapping.estimated
  coordinator.setMapping(mapping)
}

watch(() => props.primaryOutline, rebuildMapping)

/** The host reports every original relocation here; TOC jumps pass `immediate`. */
function notifyPrimary(loc: SyncLocator | null | undefined, options: { immediate?: boolean } = {}) {
  if (typeof loc?.total === 'number' && loc.total > 0) primaryTotal.value = loc.total
  coordinator.onPrimary(loc, options)
}

function toggleLock() {
  coordinator.setLocked(!alignment.value.locked)
}

function alignHere() {
  coordinator.alignHere()
}

function resetAlignment() {
  coordinator.reset()
}

function nudge(delta: number) {
  coordinator.nudge(delta)
}

function togglePdfMode() {
  coordinator.setPdfMode(alignment.value.pdfMode === 'page' ? 'ratio' : 'page')
}

function goToSamePercent() {
  coordinator.goToSamePercent()
}

function prev() {
  handle.value?.prev()
}

function next() {
  handle.value?.next()
}

/** Choosing a translation chapter is reading freely, so it unlocks first. */
function openSecondaryEntry(entry: OutlineEntry) {
  coordinator.setLocked(false)
  handle.value?.goToOutline(entry)
  tocOpen.value = false
}

function setTocOpen(open: boolean) {
  tocOpen.value = open
}

watch(
  () => props.visible,
  (visible) => {
    // A hidden tab keeps its size, so the latest position can be applied as soon as it shows.
    if (visible) coordinator.realign()
  },
)

const rootStyle = computed(() => {
  if (props.layout !== 'split') return props.placement === 'absolute' ? { left: '0' } : undefined
  return props.placement === 'absolute' ? { left: `${props.splitRatio * 100}%` } : { width: `${(1 - props.splitRatio) * 100}%` }
})

function ratioFromClientX(clientX: number): number | null {
  const parent = rootRef.value?.parentElement
  if (!parent) return null
  const rect = parent.getBoundingClientRect()
  if (rect.width <= 0) return null
  return (clientX - rect.left) / rect.width
}

function handleDividerPointerDown(event: PointerEvent) {
  dragging.value = true
  ;(event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId)
}

function handleDividerPointerMove(event: PointerEvent) {
  if (!dragging.value) return
  const ratio = ratioFromClientX(event.clientX)
  if (ratio !== null) emit('update:splitRatio', ratio)
}

function handleDividerPointerUp(event: PointerEvent) {
  dragging.value = false
  ;(event.currentTarget as HTMLElement | null)?.releasePointerCapture?.(event.pointerId)
  coordinator.realign()
}

function handleDividerKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowLeft') emit('update:splitRatio', props.splitRatio - KEYBOARD_RATIO_STEP)
  else if (event.key === 'ArrowRight') emit('update:splitRatio', props.splitRatio + KEYBOARD_RATIO_STEP)
  else return
  event.preventDefault()
}

onBeforeUnmount(() => coordinator.dispose())

defineExpose({ notifyPrimary, realign: () => coordinator.realign() })
</script>

<template>
  <section
    ref="rootRef"
    class="translation-file-pane flex flex-col bg-background"
    :class="[
      placement === 'absolute'
        ? ['absolute bottom-0 right-0', headerInset ? 'top-10 sm:top-11' : 'top-0']
        : layout === 'split'
          ? 'relative h-full shrink-0'
          : 'absolute inset-0 z-10',
      layout === 'split' ? 'border-l border-border' : '',
      visible ? '' : 'invisible pointer-events-none',
    ]"
    :style="rootStyle"
    :aria-label="t('translationFiles.pane.label', { title })"
    :aria-hidden="visible ? undefined : 'true'"
    data-testid="translation-file-pane"
    :data-sync-kind="kind"
    :data-header-inset="placement === 'absolute' && headerInset ? 'true' : undefined"
  >
    <div
      class="flex h-10 shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-background px-2 text-xs"
      role="toolbar"
      :aria-label="t('translationFiles.pane.toolbar')"
    >
      <p class="mr-1 min-w-0 max-w-[12rem] truncate font-medium text-foreground" :title="file.originalName">{{ title }}</p>
      <span
        v-if="kind === 'epub-epub' && mappingEstimated && !loading"
        class="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
        :title="t('translationFiles.pane.estimatedHint')"
        data-testid="translation-estimated"
      >
        {{ t('translationFiles.pane.estimated') }}
      </span>

      <div class="ml-auto flex shrink-0 items-center gap-0.5">
        <template v-if="sameFormat">
          <button
            type="button"
            class="pane-btn"
            :class="alignment.locked ? '!text-primary' : ''"
            :aria-pressed="alignment.locked"
            :title="alignment.locked ? t('translationFiles.pane.unlock') : t('translationFiles.pane.lock')"
            :aria-label="alignment.locked ? t('translationFiles.pane.unlock') : t('translationFiles.pane.lock')"
            data-testid="translation-lock"
            @click="toggleLock"
          >
            <Link2 v-if="alignment.locked" class="size-4" aria-hidden="true" />
            <Link2Off v-else class="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="pane-btn gap-1 px-2"
            :title="t('translationFiles.pane.alignHereHint')"
            data-testid="translation-align-here"
            @click="alignHere"
          >
            <Crosshair class="size-3.5" aria-hidden="true" />
            <span class="hidden sm:inline">{{ t('translationFiles.pane.alignHere') }}</span>
          </button>
          <button
            v-if="canResetOffset"
            type="button"
            class="pane-btn gap-1 px-2"
            :title="t('translationFiles.pane.resetHint')"
            data-testid="translation-reset"
            @click="resetAlignment"
          >
            <RotateCcw class="size-3.5" aria-hidden="true" />
            <span class="hidden sm:inline">{{ t('translationFiles.pane.reset') }}</span>
          </button>
        </template>

        <template v-if="kind === 'pdf-pdf'">
          <button
            type="button"
            class="pane-btn px-1.5 tabular-nums"
            :aria-label="t('translationFiles.pane.offsetMinus')"
            :title="t('translationFiles.pane.offsetMinus')"
            data-testid="translation-offset-minus"
            @click="nudge(-1)"
          >
            −1
          </button>
          <span
            class="min-w-[2.25rem] text-center tabular-nums text-muted-foreground"
            data-testid="translation-offset"
            :title="t('translationFiles.pane.offsetLabel')"
          >
            {{ alignment.offset > 0 ? `+${alignment.offset}` : alignment.offset }}
          </span>
          <button
            type="button"
            class="pane-btn px-1.5 tabular-nums"
            :aria-label="t('translationFiles.pane.offsetPlus')"
            :title="t('translationFiles.pane.offsetPlus')"
            data-testid="translation-offset-plus"
            @click="nudge(1)"
          >
            +1
          </button>
          <button
            type="button"
            class="pane-btn"
            :class="[alignment.pdfMode === 'ratio' ? '!text-primary' : '', ratioSuggested ? 'ring-1 ring-primary/50' : '']"
            :aria-pressed="alignment.pdfMode === 'ratio'"
            :title="ratioSuggested ? t('translationFiles.pane.ratioSuggested') : t('translationFiles.pane.ratioMode')"
            :aria-label="t('translationFiles.pane.ratioMode')"
            data-testid="translation-ratio-mode"
            @click="togglePdfMode"
          >
            <Percent class="size-3.5" aria-hidden="true" />
          </button>
        </template>

        <button
          v-if="kind === 'cross'"
          type="button"
          class="pane-btn gap-1 px-2"
          :title="t('translationFiles.pane.samePercentHint')"
          data-testid="translation-same-percent"
          @click="goToSamePercent"
        >
          <Percent class="size-3.5" aria-hidden="true" />
          {{ t('translationFiles.pane.samePercent') }}
        </button>

        <Popover v-if="secondaryOutline.length > 0" :open="tocOpen" @update:open="setTocOpen">
          <PopoverTrigger as-child>
            <button
              type="button"
              class="pane-btn"
              :aria-label="t('translationFiles.pane.toc')"
              :title="t('translationFiles.pane.toc')"
              data-testid="translation-toc"
            >
              <ListTree class="size-4" aria-hidden="true" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" class="max-h-[60vh] w-72 overflow-y-auto p-1.5">
            <p class="px-2 pb-1.5 pt-1 text-[11px] font-medium text-muted-foreground">{{ t('translationFiles.pane.tocHint') }}</p>
            <ul>
              <li v-for="(entry, index) in secondaryOutline" :key="`${index}-${entry.label}`">
                <button
                  type="button"
                  class="w-full truncate rounded px-2 py-1.5 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  :style="{ paddingLeft: `${0.5 + Math.min(entry.level, 4) * 0.75}rem` }"
                  @click="openSecondaryEntry(entry)"
                >
                  {{ entry.label || t('translationFiles.pane.untitled') }}
                </button>
              </li>
            </ul>
          </PopoverContent>
        </Popover>

        <template v-if="file.format === 'epub'">
          <button
            type="button"
            class="pane-btn"
            :aria-label="t('translationFiles.pane.previous')"
            :title="t('translationFiles.pane.previous')"
            @click="prev"
          >
            <ChevronLeft class="size-4" aria-hidden="true" />
          </button>
          <button type="button" class="pane-btn" :aria-label="t('translationFiles.pane.next')" :title="t('translationFiles.pane.next')" @click="next">
            <ChevronRight class="size-4" aria-hidden="true" />
          </button>
        </template>
      </div>
    </div>

    <div class="relative min-h-0 flex-1 overflow-hidden">
      <EpubTranslationView
        v-if="file.format === 'epub'"
        :book-id="bookId"
        :file="file"
        :initial-fraction="initialFraction"
        @ready="handleReady"
        @relocate="handleRelocate"
        @outline="handleOutline"
        @loading="handleLoading"
        @failed="handleFailed"
      />
      <PdfTranslationView
        v-else
        :book-id="bookId"
        :file="file"
        :initial-page="initialPage"
        @ready="handleReady"
        @relocate="handleRelocate"
        @outline="handleOutline"
        @loading="handleLoading"
        @failed="handleFailed"
      />
      <div v-if="loading" class="absolute inset-0 flex items-center justify-center bg-background/80" role="status">
        <Loader2 class="size-6 animate-spin text-muted-foreground" aria-hidden="true" />
        <span class="sr-only">{{ t('translationFiles.pane.loading') }}</span>
      </div>
    </div>

    <div
      v-if="layout === 'split'"
      role="separator"
      tabindex="0"
      aria-orientation="vertical"
      :aria-label="t('reader.parallel.divider')"
      :aria-valuenow="Math.round(splitRatio * 100)"
      aria-valuemin="25"
      aria-valuemax="75"
      class="absolute -left-1.5 bottom-0 top-0 z-20 w-3 cursor-col-resize touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      @pointerdown="handleDividerPointerDown"
      @pointermove="handleDividerPointerMove"
      @pointerup="handleDividerPointerUp"
      @pointercancel="handleDividerPointerUp"
      @keydown="handleDividerKeydown"
    >
      <span class="mx-auto block h-full w-px bg-border" aria-hidden="true" />
    </div>
    <div v-if="dragging" class="fixed inset-0 z-[60] cursor-col-resize" @pointermove="handleDividerPointerMove" @pointerup="handleDividerPointerUp" />
  </section>
</template>

<style scoped>
.pane-btn {
  display: inline-flex;
  height: 1.75rem;
  min-width: 1.75rem;
  align-items: center;
  justify-content: center;
  border-radius: 0.375rem;
  color: var(--muted-foreground);
  transition:
    background-color 120ms ease,
    color 120ms ease;
}

.pane-btn:hover {
  background: var(--muted);
  color: var(--foreground);
}

.pane-btn:focus-visible {
  outline: none;
  box-shadow: 0 0 0 2px var(--ring);
}
</style>
