<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'
import { useDocumentState } from '@embedpdf/core/vue'
import { useBookmarkCapability } from '@embedpdf/plugin-bookmark/vue'
import { RenderLayer } from '@embedpdf/plugin-render/vue'
import { Rotate } from '@embedpdf/plugin-rotate/vue'
import { Scroller, useScroll, useScrollCapability } from '@embedpdf/plugin-scroll/vue'
import { TilingLayer } from '@embedpdf/plugin-tiling/vue'
import { Viewport } from '@embedpdf/plugin-viewport/vue'
import { ZoomGestureWrapper } from '@embedpdf/plugin-zoom/vue'
import { flattenPdfBookmarks } from '../../pdf-v4/pdf-viewer-utils'
import type { SecondaryViewHandle } from '../lib/secondary-view'
import type { SecondaryTarget, SyncLocator } from '../lib/translation-sync-coordinator'
import { pageToFraction, type OutlineEntry } from '../lib/translation-sync'

const props = defineProps<{ documentId: string; initialPage: number }>()

const emit = defineEmits<{
  ready: [handle: SecondaryViewHandle | null]
  relocate: [loc: SyncLocator]
  outline: [entries: OutlineEntry[]]
  failed: []
}>()

const documentState = useDocumentState(() => props.documentId)
const { provides: scroll } = useScroll(() => props.documentId)
const { provides: scrollCapability } = useScrollCapability()
const { provides: bookmarkCapability } = useBookmarkCapability()
let outlineRequested = false
let totalPages = 0

function goToPage(page: number) {
  const scope = scroll.value
  if (!scope || totalPages < 1) return
  scope.scrollToPage({ pageNumber: Math.min(Math.max(1, Math.round(page)), totalPages), behavior: 'instant' })
}

const handle: SecondaryViewHandle = {
  seek: (target: SecondaryTarget) => {
    if (target.kind === 'page') goToPage(target.page)
    else goToPage(1 + Math.round(target.fraction * Math.max(0, totalPages - 1)))
  },
  prev: () => scroll.value?.scrollToPreviousPage('instant'),
  next: () => scroll.value?.scrollToNextPage('instant'),
  goToOutline: (entry: OutlineEntry) => {
    if (typeof entry.target === 'number') goToPage(entry.target)
  },
}

function loadOutline() {
  const capability = bookmarkCapability.value
  if (outlineRequested || !capability || totalPages < 1) return
  outlineRequested = true
  try {
    capability
      .forDocument(props.documentId)
      .getBookmarks()
      .wait(
        ({ bookmarks }) => {
          const entries = flattenPdfBookmarks(bookmarks).map((item) => ({
            label: (item.bookmark.title ?? '').trim(),
            level: item.depth,
            fraction: item.pageIndex === null ? null : pageToFraction(item.pageIndex + 1, totalPages),
            target: item.pageIndex === null ? undefined : item.pageIndex + 1,
          }))
          emit(
            'outline',
            entries.filter((entry) => entry.label && entry.target !== undefined),
          )
        },
        () => emit('outline', []),
      )
  } catch {
    emit('outline', [])
  }
}

watch(
  () => documentState.value?.status,
  (status) => {
    if (status === 'error') emit('failed')
  },
  { immediate: true },
)

watch(
  scrollCapability,
  (capability, _previous, onCleanup) => {
    if (!capability) return
    const offLayout = capability.onLayoutReady((event) => {
      if (event.documentId !== props.documentId || !event.isInitial) return
      totalPages = event.totalPages
      if (props.initialPage > 1) goToPage(props.initialPage)
      emit('relocate', { page: Math.min(Math.max(props.initialPage, 1), totalPages || 1), total: totalPages })
      emit('ready', handle)
      loadOutline()
    })
    const offPage = capability.onPageChange((event) => {
      if (event.documentId !== props.documentId) return
      totalPages = event.totalPages
      emit('relocate', { page: event.pageNumber, total: event.totalPages })
    })
    onCleanup(() => {
      offLayout()
      offPage()
    })
  },
  { immediate: true },
)

watch(bookmarkCapability, loadOutline)

onBeforeUnmount(() => emit('ready', null))
</script>

<template>
  <Viewport :document-id="documentId" class="absolute inset-0 bg-muted/40">
    <ZoomGestureWrapper :document-id="documentId">
      <Scroller :document-id="documentId">
        <template #default="{ page }">
          <Rotate :document-id="documentId" :page-index="page.pageIndex" :data-page-index="page.pageIndex" class="bg-white shadow-md">
            <!-- The main reader sizes pages through its pointer provider; this pane has no pointer tools, so it sizes them here. -->
            <div class="relative" :style="{ width: `${page.width}px`, height: `${page.height}px` }">
              <RenderLayer :document-id="documentId" :page-index="page.pageIndex" :scale="0.5" class="pointer-events-none" />
              <TilingLayer :document-id="documentId" :page-index="page.pageIndex" class="pointer-events-none" />
            </div>
          </Rotate>
        </template>
      </Scroller>
    </ZoomGestureWrapper>
  </Viewport>
</template>
