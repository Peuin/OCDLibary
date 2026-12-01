<script setup lang="ts">
import { computed } from 'vue'
import { useDocumentState } from '@embedpdf/core/vue'
import type { Rect } from '@embedpdf/models'

const props = defineProps<{
  documentId: string
  rects: Rect[]
}>()

const documentState = useDocumentState(() => props.documentId)
const actualScale = computed(() => documentState.value?.scale ?? 1)

function rectStyle(rect: Rect) {
  return {
    left: `${rect.origin.x * actualScale.value}px`,
    top: `${rect.origin.y * actualScale.value}px`,
    width: `${rect.size.width * actualScale.value}px`,
    height: `${rect.size.height * actualScale.value}px`,
  }
}
</script>

<template>
  <div v-if="rects.length > 0" class="pointer-events-none" data-testid="pdf-content-hit-layer">
    <div
      v-for="(rect, index) in rects"
      :key="index"
      class="absolute rounded-[2px] bg-[var(--reader-search-hit-active)] outline outline-1 outline-[var(--reader-search-hit-active-outline)]"
      :style="rectStyle(rect)"
    />
  </div>
</template>
