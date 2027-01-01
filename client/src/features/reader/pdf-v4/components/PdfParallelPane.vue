<script setup lang="ts">
import { computed, ref, toRaw, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Info, Loader2 } from '@lucide/vue'
import { PdfErrorCode, PdfPermissionFlag } from '@embedpdf/models'
import { useDocumentState, useRegistry } from '@embedpdf/core/vue'
import { errorMessage } from '@/lib/api-json'
import { useSectionTranslator } from '../../parallel/composables/useSectionTranslator'
import { isTranslatableText, normalizeSegmentText } from '../../parallel/lib/segment-extractor'

const props = withDefaults(
  defineProps<{
    documentId: string
    bookFileId: number
    page: number
    targetLang: string
    /** A reader without the AI permission sees only translations the server already has for this book. */
    reuseOnly?: boolean
    layout?: 'split' | 'tabs'
    splitRatio?: number
  }>(),
  { layout: 'split', splitRatio: 0.5, reuseOnly: false },
)

const emit = defineEmits<{ 'update:splitRatio': [ratio: number] }>()

interface Paragraph {
  source: string
  translated: string | null
}

const KEYBOARD_RATIO_STEP = 0.02

const { t } = useI18n()
const { registry } = useRegistry()
const documentState = useDocumentState(() => props.documentId)
const translator = useSectionTranslator({
  bookFileId: () => props.bookFileId,
  targetLang: () => props.targetLang,
  reuseOnly: () => props.reuseOnly,
})

watch([() => props.targetLang, () => props.reuseOnly], () => translator.resetUnavailable())
const paragraphs = ref<Paragraph[]>([])
const extracting = ref(false)
const translating = ref(false)
const error = ref<string | null>(null)
const copyRestricted = ref(false)
const attempt = ref(0)
const scroller = ref<HTMLElement | null>(null)
const rootRef = ref<HTMLElement | null>(null)
const dragging = ref(false)

const rootStyle = computed(() => (props.layout === 'split' ? { width: `${(1 - props.splitRatio) * 100}%` } : undefined))
const showEmpty = computed(() => !extracting.value && !error.value && paragraphs.value.length === 0)

function retry() {
  attempt.value++
}

function applyTranslation(source: string, translated: string) {
  for (const paragraph of paragraphs.value) {
    if (paragraph.source === source) paragraph.translated = translated
  }
}

watch(
  [() => documentState.value?.document, registry, () => props.page, () => props.targetLang, attempt],
  async ([document, currentRegistry, page], _, onCleanup) => {
    const controller = new AbortController()
    const { signal } = controller
    onCleanup(() => controller.abort())
    if (scroller.value) scroller.value.scrollTop = 0
    paragraphs.value = []
    error.value = null
    copyRestricted.value = false
    translating.value = false
    extracting.value = true

    const engine = currentRegistry?.getEngine()
    // EmbedPDF's Vue state is reactive. Its worker needs structured-cloneable objects.
    const pdfDocument = toRaw(document)
    const pdfPage = pdfDocument?.pages[page - 1]
    if (!pdfDocument || !engine || !pdfPage) return

    if (pdfDocument.isEncrypted && !pdfDocument.isOwnerUnlocked && !(pdfDocument.permissions & PdfPermissionFlag.CopyContents)) {
      copyRestricted.value = true
      error.value = t('reader.parallel.pdfCopyRestricted')
      extracting.value = false
      return
    }

    try {
      // PDFium can return stray text from extractText on a page with no text objects.
      const { runs } = await engine.getPageTextRuns(pdfDocument, pdfPage).toPromise()
      if (signal.aborted || !runs.some((run) => run.text.trim())) return

      const task = engine.extractText(pdfDocument, [page - 1])
      const abortExtraction = () => task.abort({ code: PdfErrorCode.Cancelled, message: 'PDF translation cancelled' })
      signal.addEventListener('abort', abortExtraction, { once: true })
      const text = await task.toPromise().finally(() => signal.removeEventListener('abort', abortExtraction))
      if (signal.aborted) return

      const source = text
        .split(/(?:\r?\n)[ \t]*(?:\r?\n)/)
        .map(normalizeSegmentText)
        .filter(Boolean)
      paragraphs.value = source.map((part) => ({
        source: part,
        translated: isTranslatableText(part) ? (translator.lookup(part) ?? null) : part,
      }))
      extracting.value = false
      if (paragraphs.value.every((paragraph) => paragraph.translated !== null)) return

      translating.value = true
      await translator.translateTexts(source.filter(isTranslatableText), signal, (part, translated) => {
        if (!signal.aborted) applyTranslation(part, translated)
      })
      if (signal.aborted) return
      for (const paragraph of paragraphs.value) paragraph.translated ??= translator.lookup(paragraph.source) ?? paragraph.source
    } catch (reason) {
      if (!signal.aborted) {
        error.value = paragraphs.value.length ? errorMessage(reason, 'reader.parallel.errors.translateFailed') : t('reader.parallel.pdfExtractFailed')
      }
    } finally {
      if (!signal.aborted) {
        extracting.value = false
        translating.value = false
      }
    }
  },
  { immediate: true },
)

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
    class="relative min-h-0 bg-muted/40"
    :class="layout === 'split' ? 'shrink-0 border-l border-border' : ''"
    :style="rootStyle"
    :aria-label="t('reader.parallel.paneLabel')"
    :aria-busy="extracting || translating"
    data-testid="pdf-parallel-pane"
  >
    <div ref="scroller" class="absolute inset-0 overflow-y-auto px-3 py-4 sm:px-6 sm:py-6">
      <article
        class="mx-auto flex min-h-full w-full max-w-[46rem] flex-col rounded-sm bg-background px-6 py-8 text-foreground shadow-md sm:px-10 sm:py-12"
        dir="auto"
      >
        <div v-if="error" role="alert" class="mb-6 space-y-2 rounded-md border border-border bg-muted/50 p-3 text-sm">
          <p>{{ error }}</p>
          <button
            v-if="!copyRestricted"
            type="button"
            class="rounded-md border border-border px-3 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
            @click="retry"
          >
            {{ t('common.retry') }}
          </button>
        </div>

        <p v-if="showEmpty" class="m-auto text-center text-sm text-muted-foreground">{{ t('reader.parallel.pdfNoText') }}</p>

        <div class="flex-1 space-y-[1em] break-words font-serif text-[1.0625rem] leading-[1.8] hyphens-auto">
          <p
            v-for="(paragraph, index) in paragraphs"
            :key="index"
            dir="auto"
            class="transition-opacity duration-200"
            :class="paragraph.translated === null ? 'opacity-40' : ''"
          >
            {{ paragraph.translated ?? paragraph.source }}
          </p>
        </div>

        <footer class="mt-10 text-center text-[11px] tracking-wide text-muted-foreground">{{ t('reader.parallel.pdfPage', { page }) }}</footer>
      </article>
    </div>

    <div v-if="extracting" class="absolute inset-0 flex items-center justify-center bg-background/80">
      <Loader2 class="size-6 animate-spin text-muted-foreground" aria-hidden="true" />
      <span class="sr-only">{{ t('reader.parallel.translating') }}</span>
    </div>

    <div
      v-if="translating"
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
    <!-- While dragging, the PDF viewport underneath would swallow pointer events and stall the divider. -->
    <div v-if="dragging" class="fixed inset-0 z-[60] cursor-col-resize" @pointermove="handleDividerPointerMove" @pointerup="handleDividerPointerUp" />
  </section>
</template>
