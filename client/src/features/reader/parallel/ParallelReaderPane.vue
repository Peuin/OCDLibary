<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { Info, Loader2 } from '@lucide/vue'
import type { EpubReaderSettings } from '@bookorbit/types'
import { useFoliate, type FoliateRenderer, type RelocateDetail } from '../epub/composables/useFoliate'
import { useSectionTranslator } from './composables/useSectionTranslator'
import type { ParallelPaneHandle } from './composables/useParallelReader'
import { SEGMENT_STATE_ATTR, blockStartRange, findAnchorBlock, relocateAnchorCfi } from './lib/segment-extractor'
import { driveViewToPosition, relocateFraction, type ParallelPosition, type PositionView } from './lib/parallel-sync'

const props = defineProps<{
  bookId: number
  fileId: number
  initialCfi: string | null
  targetLang: string
  sourceLang?: string
  /** A reader without the AI permission sees only translations the server already has for this book. */
  reuseOnly?: boolean
  layout: 'split' | 'tabs'
  splitRatio: number
  visible: boolean
  background: string
  applyStyles: (renderer: FoliateRenderer) => void
  /** Changes whenever the reader restyles the original, so the pane restyles too. */
  styleKey?: string
  /** Changes whenever the reader rebuilds the original (flow or spread), so the pane rebuilds too. */
  reopenKey?: string
  fixedLayoutSpread?: EpubReaderSettings['fixedLayoutSpread']
}>()

const emit = defineEmits<{
  relocate: [pos: ParallelPosition]
  ready: [handle: ParallelPaneHandle | null]
  'update:splitRatio': [ratio: number]
}>()

const { t } = useI18n()

const PANE_STYLE_ID = 'bo-parallel-pane-style'
const PANE_CSS = `[${SEGMENT_STATE_ATTR}="pending"] { opacity: 0.4; transition: opacity 0.2s ease; }`
const ERROR_TOAST_INTERVAL_MS = 10_000
const KEYBOARD_RATIO_STEP = 0.02
const KEYBOARD_GUARD_MS = 100
const REANCHOR_DELAY_MS = 250
const REANCHOR_SETTLE_MS = 200

const containerRef = ref<HTMLElement | null>(null)
const rootRef = ref<HTMLElement | null>(null)
const dragging = ref(false)
let lastCfi: string | null = props.initialCfi
let lastErrorToastAt = 0
let lastKeydownAt = 0
let reanchorTimer: ReturnType<typeof setTimeout> | null = null
let reanchoring = false
let anchor: { block: Element; index: number } | null = null

// Both views listen for page keys on the document. The original handles them and the sync then
// moves this pane, so the pane must not page on the same key press or the two would race.
function rememberKeydown() {
  lastKeydownAt = Date.now()
}

function canPaneNavigate(): boolean {
  return Date.now() - lastKeydownAt > KEYBOARD_GUARD_MS
}

const translator = useSectionTranslator({
  bookFileId: () => props.fileId,
  targetLang: () => props.targetLang,
  sourceLang: () => props.sourceLang,
  reuseOnly: () => props.reuseOnly === true,
  onApplied: scheduleReanchor,
})

function handleRelocate(detail: RelocateDetail) {
  // A re-anchor only puts the pane back where it already was; reporting it would make the
  // original chase its own position.
  if (reanchoring) return
  rememberAnchor(detail)
  const cfi = relocateAnchorCfi(detail, foliate.view.value as CfiView | null)
  lastCfi = cfi ?? lastCfi
  emit('relocate', { fraction: relocateFraction(detail), cfi })
}

/**
 * Keeps the block element the pane is showing rather than its character CFI. Translation changes
 * the text length and may flatten inline markup inside a segment, so a character offset taken
 * before it may point past the end of the new text or into a node that no longer exists, and
 * foliate then falls back to scanning other sections. The segment element itself is never replaced.
 */
function rememberAnchor(detail: RelocateDetail) {
  const index = detail.index ?? detail.section?.current
  const block = findAnchorBlock(detail.range?.startContainer)
  anchor = block && index !== undefined ? { block, index } : null
}

function cancelReanchor() {
  if (reanchorTimer) clearTimeout(reanchorTimer)
  reanchorTimer = null
}

/**
 * Translated text is longer or shorter than the original, so the section reflows after the page was
 * positioned and the paginator keeps its old offset. Once the replacements stop arriving, go back to
 * the block the pane was showing so both columns start on the same passage.
 */
function scheduleReanchor(doc: Document) {
  // Only the section on screen moves the page; a prefetched or older section does not.
  if (!doc.defaultView || anchor?.block.ownerDocument !== doc) return
  cancelReanchor()
  reanchorTimer = setTimeout(() => {
    reanchorTimer = null
    void reanchor()
  }, REANCHOR_DELAY_MS)
}

type CfiView = { getCFI?: (index: number, range: Range) => string | null }

/** A CFI to the start of the anchored block, built from the translated document so it resolves there. */
function anchorCfi(): string | null {
  if (!anchor || !anchor.block.isConnected) return null
  const view = foliate.view.value as CfiView | null
  if (!view?.getCFI) return null
  try {
    return view.getCFI(anchor.index, blockStartRange(anchor.block)) || null
  } catch {
    return null
  }
}

async function reanchor() {
  const cfi = anchorCfi()
  if (!cfi) return
  reanchoring = true
  try {
    await foliate.goTo(cfi)
  } catch {
    // The next page turn realigns the pane through the sync.
  } finally {
    setTimeout(() => {
      reanchoring = false
    }, REANCHOR_SETTLE_MS)
  }
}

function handleApplyStyles(renderer: FoliateRenderer) {
  props.applyStyles(renderer)
}

function injectPaneStyles(doc: Document) {
  if (doc.getElementById(PANE_STYLE_ID)) return
  const style = doc.createElement('style')
  style.id = PANE_STYLE_ID
  style.textContent = PANE_CSS
  ;(doc.head ?? doc.documentElement).appendChild(style)
}

type SectionBook = { book?: { sections?: { createDocument?: () => Promise<Document> }[] } }

function loadSectionDocument(index: number): Promise<Document | null> {
  const section = (foliate.view.value as SectionBook | null)?.book?.sections?.[index]
  return section?.createDocument ? section.createDocument() : Promise.resolve(null)
}

function handleChapterLoad(doc: Document, _viewEl: HTMLElement, sectionIndex?: number) {
  injectPaneStyles(doc)
  if (sectionIndex === undefined) return
  void translator.translateDocument(doc, sectionIndex)
  void translator.prefetch(sectionIndex + 1, () => loadSectionDocument(sectionIndex + 1))
}

const foliate = useFoliate(() => containerRef.value, handleRelocate, handleApplyStyles, undefined, handleChapterLoad, canPaneNavigate)

const handle: ParallelPaneHandle = {
  goTo: (pos: ParallelPosition) => {
    if (pos.cfi) lastCfi = pos.cfi
    return driveViewToPosition(foliate.view.value as PositionView | null, pos)
  },
}

async function openPane(cfi: string | null) {
  cancelReanchor()
  anchor = null
  await foliate.open(props.bookId, props.fileId, 'epub', { cfi, fixedLayoutSpread: props.fixedLayoutSpread })
  emit('ready', handle)
}

onMounted(() => {
  document.addEventListener('keydown', rememberKeydown, true)
  void openPane(props.initialCfi)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', rememberKeydown, true)
  cancelReanchor()
  translator.abortAll()
  emit('ready', null)
})

watch(
  () => props.targetLang,
  () => {
    translator.abortAll()
    translator.resetUnavailable()
    void openPane(lastCfi)
  },
)

watch(
  () => props.reuseOnly,
  () => translator.resetUnavailable(),
)

watch(
  () => props.styleKey,
  () => {
    const renderer = foliate.getRenderer()
    if (renderer) props.applyStyles(renderer)
  },
)

watch(
  () => props.reopenKey,
  () => {
    translator.abortAll()
    void openPane(lastCfi)
  },
)

watch(translator.error, (reason) => {
  if (!reason) return
  const now = Date.now()
  if (now - lastErrorToastAt < ERROR_TOAST_INTERVAL_MS) return
  lastErrorToastAt = now
  toast.error(t('reader.parallel.errors.translateFailed'))
})

const rootStyle = computed(() => {
  const base = { background: props.background }
  if (props.layout === 'split') return { ...base, left: `${props.splitRatio * 100}%` }
  return { ...base, left: '0' }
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
}

function handleDividerKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowLeft') emit('update:splitRatio', props.splitRatio - KEYBOARD_RATIO_STEP)
  else if (event.key === 'ArrowRight') emit('update:splitRatio', props.splitRatio + KEYBOARD_RATIO_STEP)
  else return
  event.preventDefault()
}
</script>

<template>
  <section
    ref="rootRef"
    class="parallel-pane absolute bottom-0 right-0 top-0"
    :class="[layout === 'split' ? 'border-l border-border' : '', visible ? '' : 'invisible pointer-events-none']"
    :style="rootStyle"
    :aria-label="t('reader.parallel.paneLabel')"
    :aria-hidden="visible ? undefined : 'true'"
    data-testid="parallel-reader-pane"
  >
    <div ref="containerRef" class="absolute inset-0" />

    <div v-if="foliate.loading.value" class="absolute inset-0 flex items-center justify-center bg-background/80">
      <Loader2 class="size-6 animate-spin text-muted-foreground" aria-hidden="true" />
      <span class="sr-only">{{ t('reader.loadingBook') }}</span>
    </div>

    <p v-else-if="foliate.error.value" class="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-muted-foreground">
      {{ t('reader.parallel.errors.paneFailed') }}
    </p>

    <div
      v-if="translator.pendingSections.value > 0"
      role="status"
      class="absolute bottom-3 right-3 z-10 flex items-center gap-1.5 rounded-full border border-border bg-background/90 px-2.5 py-1 text-[11px] text-muted-foreground shadow-sm"
    >
      <Loader2 class="size-3 animate-spin" aria-hidden="true" />
      {{ t('reader.parallel.translating') }}
    </div>
    <p
      v-else-if="reuseOnly && translator.sharedMissing.value"
      role="status"
      class="absolute bottom-3 left-3 right-3 z-10 flex items-start gap-1.5 rounded-lg border border-border bg-background/95 px-2.5 py-1.5 text-[11px] leading-snug text-muted-foreground shadow-sm"
      data-testid="parallel-shared-missing"
    >
      <Info class="mt-px size-3 shrink-0" aria-hidden="true" />
      {{ t('translationFiles.aiShared.paneMissing') }}
    </p>

    <div
      v-if="layout === 'split'"
      role="separator"
      tabindex="0"
      aria-orientation="vertical"
      :aria-label="t('reader.parallel.divider')"
      :aria-valuenow="Math.round(splitRatio * 100)"
      aria-valuemin="25"
      aria-valuemax="75"
      class="absolute -left-1.5 top-0 bottom-0 z-20 w-3 cursor-col-resize touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      @pointerdown="handleDividerPointerDown"
      @pointermove="handleDividerPointerMove"
      @pointerup="handleDividerPointerUp"
      @pointercancel="handleDividerPointerUp"
      @keydown="handleDividerKeydown"
    >
      <span class="mx-auto block h-full w-px bg-border" aria-hidden="true" />
    </div>
    <!-- While dragging, the iframes underneath would swallow pointer events and stall the divider. -->
    <div v-if="dragging" class="fixed inset-0 z-[60] cursor-col-resize" @pointermove="handleDividerPointerMove" @pointerup="handleDividerPointerUp" />
  </section>
</template>
