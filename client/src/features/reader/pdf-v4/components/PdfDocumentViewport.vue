<script setup lang="ts">
import { AnnotationLayer } from '@embedpdf/plugin-annotation/vue'
import { GlobalPointerProvider, PagePointerProvider } from '@embedpdf/plugin-interaction-manager/vue'
import { RenderLayer } from '@embedpdf/plugin-render/vue'
import { Rotate } from '@embedpdf/plugin-rotate/vue'
import { Scroller } from '@embedpdf/plugin-scroll/vue'
import { SelectionLayer } from '@embedpdf/plugin-selection/vue'
import { TilingLayer } from '@embedpdf/plugin-tiling/vue'
import { Viewport } from '@embedpdf/plugin-viewport/vue'
import { ZoomGestureWrapper } from '@embedpdf/plugin-zoom/vue'
import PdfSearchHighlightLayer from './PdfSearchHighlightLayer.vue'
import PdfContentHitLayer from './PdfContentHitLayer.vue'
import PdfNoteMarkerLayer, { type PdfNoteMarker } from './PdfNoteMarkerLayer.vue'
import type { Rect } from '@embedpdf/models'

const props = defineProps<{ documentId: string; contentHitRects?: Rect[]; contentHitPageIndex?: number | null; noteMarkers?: PdfNoteMarker[] }>()
const emit = defineEmits<{ openNote: [id: number] }>()

function markersForPage(pageIndex: number): PdfNoteMarker[] {
  return (props.noteMarkers ?? []).filter((marker) => marker.pageIndex === pageIndex)
}
</script>

<template>
  <GlobalPointerProvider :document-id="documentId">
    <Viewport :document-id="documentId" class="absolute inset-0 bg-muted/40">
      <ZoomGestureWrapper :document-id="documentId">
        <Scroller :document-id="documentId">
          <template #default="{ page }">
            <Rotate :document-id="documentId" :page-index="page.pageIndex" :data-page-index="page.pageIndex" class="bg-background shadow-md">
              <PagePointerProvider :document-id="documentId" :page-index="page.pageIndex">
                <RenderLayer :document-id="documentId" :page-index="page.pageIndex" :scale="0.5" class="pointer-events-none" />
                <TilingLayer :document-id="documentId" :page-index="page.pageIndex" class="pointer-events-none" />
                <PdfSearchHighlightLayer :document-id="documentId" :page-index="page.pageIndex" />
                <PdfContentHitLayer v-if="page.pageIndex === contentHitPageIndex" :document-id="documentId" :rects="contentHitRects ?? []" />
                <SelectionLayer
                  :document-id="documentId"
                  :page-index="page.pageIndex"
                  :text-style="{ background: 'color-mix(in oklch, var(--primary) 35%, transparent)' }"
                />
                <AnnotationLayer :document-id="documentId" :page-index="page.pageIndex" />
                <PdfNoteMarkerLayer
                  v-if="markersForPage(page.pageIndex).length > 0"
                  :document-id="documentId"
                  :markers="markersForPage(page.pageIndex)"
                  @open="emit('openNote', $event)"
                />
              </PagePointerProvider>
            </Rotate>
          </template>
        </Scroller>
      </ZoomGestureWrapper>
    </Viewport>
  </GlobalPointerProvider>
</template>
