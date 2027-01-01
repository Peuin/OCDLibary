<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, watch } from 'vue'
import { EmbedPDF } from '@embedpdf/core/vue'
import { createPluginRegistration, type PluginBatchRegistrations, type PluginRegistry, type PluginRegistryConfig } from '@embedpdf/core'
import { usePdfiumEngine } from '@embedpdf/engines/vue'
import pdfiumWasmUrl from '@embedpdf/pdfium/pdfium.wasm?url'
import { BookmarkPluginPackage } from '@embedpdf/plugin-bookmark/vue'
import { DocumentManagerPlugin, DocumentManagerPluginPackage } from '@embedpdf/plugin-document-manager/vue'
import { InteractionManagerPluginPackage } from '@embedpdf/plugin-interaction-manager/vue'
import { RenderPluginPackage } from '@embedpdf/plugin-render/vue'
import { RotatePluginPackage } from '@embedpdf/plugin-rotate/vue'
import { ScrollPluginPackage, ScrollStrategy } from '@embedpdf/plugin-scroll/vue'
import { TilingPluginPackage } from '@embedpdf/plugin-tiling/vue'
import { ViewportPluginPackage } from '@embedpdf/plugin-viewport/vue'
import { ZoomMode, ZoomPluginPackage } from '@embedpdf/plugin-zoom/vue'
import { fetchTranslationFile, TranslationFileError } from '../api/translation-files.api'
import type { TranslationFile } from '../api/translation-files.types'
import type { SecondaryViewEmits, SecondaryViewHandle } from '../lib/secondary-view'
import type { SyncLocator } from '../lib/translation-sync-coordinator'
import type { OutlineEntry } from '../lib/translation-sync'
import PdfTranslationDocument from './PdfTranslationDocument.vue'

/**
 * The attached PDF in its own PDFium engine and registry, so it never shares a document id, zoom or
 * memory with the original. Pages render as drawn (scans included); no annotations, forms, links
 * or JavaScript plugins are registered, and fonts never fall back to a remote source.
 */
const props = defineProps<{
  bookId: number
  file: TranslationFile
  initialPage?: number | null
}>()

const emit = defineEmits<SecondaryViewEmits & { loading: [value: boolean] }>()

const { engine, error: engineError } = usePdfiumEngine({
  wasmUrl: new URL(pdfiumWasmUrl, window.location.href).href,
  worker: true,
  fontFallback: null,
})

const config: PluginRegistryConfig = { permissions: { enforceDocumentPermissions: true } }
const plugins: PluginBatchRegistrations = [
  createPluginRegistration(DocumentManagerPluginPackage, { maxDocuments: 1 }),
  createPluginRegistration(ViewportPluginPackage, { viewportGap: 12 }),
  createPluginRegistration(ScrollPluginPackage, { defaultStrategy: ScrollStrategy.Vertical, defaultPageGap: 12, defaultBufferSize: 2 }),
  createPluginRegistration(InteractionManagerPluginPackage),
  createPluginRegistration(ZoomPluginPackage, { defaultZoomLevel: ZoomMode.FitWidth, minZoom: 0.25, maxZoom: 4 }),
  createPluginRegistration(RotatePluginPackage),
  createPluginRegistration(RenderPluginPackage),
  createPluginRegistration(TilingPluginPackage, { tileSize: 768, overlapPx: 2.5, extraRings: 0 }),
  createPluginRegistration(BookmarkPluginPackage),
]

/** Kept out of reactivity: PDFium copies it on open and we drop our reference right after. */
let buffer: ArrayBuffer | null = null
const bytesReady = shallowRef(false)
let controller: AbortController | null = null
let disposed = false

function fail(code: 'OPEN_FAILED' | 'NOT_FOUND' | 'FORBIDDEN') {
  emit('loading', false)
  emit('ready', null)
  emit('failed', code)
}

async function load() {
  controller = new AbortController()
  emit('loading', true)
  try {
    const bytes = await fetchTranslationFile(props.bookId, props.file.id, controller.signal)
    if (disposed) return
    if (bytes.byteLength === 0) throw new TranslationFileError('INVALID_DOCUMENT', 200)
    buffer = bytes
    bytesReady.value = true
  } catch (reason) {
    if (disposed || controller?.signal.aborted) return
    const code = reason instanceof TranslationFileError ? reason.code : null
    fail(code === 'NOT_FOUND' ? 'NOT_FOUND' : code === 'FORBIDDEN' ? 'FORBIDDEN' : 'OPEN_FAILED')
  }
}

async function handleInitialized(registry: PluginRegistry) {
  const bytes = buffer
  if (!bytes) return
  await registry.pluginsReady()
  if (disposed || registry.isDestroyed()) return
  const manager = registry.getPlugin<DocumentManagerPlugin>(DocumentManagerPlugin.id)?.provides()
  if (!manager) {
    fail('OPEN_FAILED')
    return
  }
  try {
    const opened = await manager.openDocumentBuffer({ buffer: bytes, name: 'translation' }).toPromise()
    const document = await opened.task.toPromise()
    if (disposed || registry.isDestroyed()) return
    if (document.pageCount < 1) fail('OPEN_FAILED')
  } catch {
    if (!disposed) fail('OPEN_FAILED')
  } finally {
    // PDFium holds its own copy now; drop ours.
    buffer = null
  }
}

function forwardReady(handle: SecondaryViewHandle | null) {
  if (handle) emit('loading', false)
  emit('ready', handle)
}

function forwardRelocate(loc: SyncLocator) {
  emit('relocate', loc)
}

function forwardOutline(entries: OutlineEntry[]) {
  emit('outline', entries)
}

function forwardFailed() {
  fail('OPEN_FAILED')
}

watch(engineError, (reason) => {
  if (reason) fail('OPEN_FAILED')
})

onMounted(() => {
  void load()
})

onBeforeUnmount(() => {
  disposed = true
  controller?.abort()
  buffer = null
  emit('ready', null)
})
</script>

<template>
  <div class="absolute inset-0" data-testid="pdf-translation-view">
    <EmbedPDF v-if="engine && bytesReady" :engine="engine" :plugins="plugins" :config="config" :on-initialized="handleInitialized">
      <template #default="{ activeDocumentId, activeDocument }">
        <PdfTranslationDocument
          v-if="activeDocumentId && activeDocument"
          :document-id="activeDocumentId"
          :initial-page="initialPage ?? 1"
          @ready="forwardReady"
          @relocate="forwardRelocate"
          @outline="forwardOutline"
          @failed="forwardFailed"
        />
      </template>
    </EmbedPDF>
  </div>
</template>
