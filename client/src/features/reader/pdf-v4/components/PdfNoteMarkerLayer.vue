<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDocumentState } from '@embedpdf/core/vue'

export interface PdfNoteMarker {
  id: number
  pageIndex: number
  /** Top-right corner of the highlight's last line, in PDF page coordinates. */
  x: number
  y: number
  color: string
  note: string
}

const props = defineProps<{
  documentId: string
  markers: PdfNoteMarker[]
}>()

const emit = defineEmits<{ open: [id: number] }>()

const { t } = useI18n()
const documentState = useDocumentState(() => props.documentId)
const scale = computed(() => documentState.value?.scale ?? 1)

function preview(note: string) {
  const flat = note.replace(/\s+/g, ' ').trim()
  return flat.length > 120 ? `${flat.slice(0, 117)}…` : flat
}
</script>

<template>
  <div v-if="markers.length > 0" class="pointer-events-none absolute inset-0 z-[5]" data-testid="pdf-note-marker-layer">
    <button
      v-for="marker in markers"
      :key="marker.id"
      type="button"
      class="pointer-events-auto absolute h-2.5 w-2.5 -translate-y-1/2 rounded-full border border-white shadow-sm ring-1 ring-black/15 transition-transform hover:scale-150 focus-visible:scale-150 focus-visible:outline-none"
      :style="{ left: `${marker.x * scale + 2}px`, top: `${marker.y * scale}px`, background: marker.color }"
      :title="preview(marker.note)"
      :aria-label="t('reader.note.markerLabel', { note: preview(marker.note) })"
      data-testid="pdf-note-marker"
      @pointerdown.stop
      @click.stop="emit('open', marker.id)"
    />
  </div>
</template>
