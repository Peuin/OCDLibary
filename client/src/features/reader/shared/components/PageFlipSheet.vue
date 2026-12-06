<script setup lang="ts">
/**
 * One turning sheet: two faces inside a preserve-3d box that usePageFlip rotates
 * around the spine. `front`/`back` slots take page surfaces (clone views, images,
 * bitmaps). `half` covers the right page of a spread going forward, the left page
 * going back; without it the sheet covers the whole book (single-page mode).
 * Faces carry data-face markers so the composable can swap visibility at 90deg,
 * which WebKit needs because backface-visibility alone fails on iframes.
 */
import { ref } from 'vue'

const props = withDefaults(defineProps<{ dir?: 1 | -1; half?: boolean }>(), {
  dir: 1,
  half: true,
})

const rootEl = ref<HTMLElement>()
defineExpose({ el: rootEl })
</script>

<template>
  <div
    ref="rootEl"
    class="page-flip-sheet"
    :class="[
      props.dir === 1 ? 'page-flip-sheet--next' : 'page-flip-sheet--prev',
      { 'page-flip-sheet--half': props.half },
    ]"
  >
    <div data-face="front" class="page-flip-sheet__face">
      <slot name="front" />
    </div>
    <div data-face="back" class="page-flip-sheet__face page-flip-sheet__face--back">
      <slot name="back" />
    </div>
  </div>
</template>

<style scoped>
.page-flip-sheet {
  position: absolute;
  inset: 0;
  z-index: 5;
  transform-style: preserve-3d;
  pointer-events: none;
}

.page-flip-sheet--next {
  transform-origin: left center;
}

.page-flip-sheet--prev {
  transform-origin: right center;
}

.page-flip-sheet--half {
  width: 50%;
  right: auto;
}

.page-flip-sheet--half.page-flip-sheet--next {
  left: 50%;
}

.page-flip-sheet--half.page-flip-sheet--prev {
  left: 0;
}

.page-flip-sheet__face {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: var(--reader-paper);
  backface-visibility: hidden;
}

.page-flip-sheet__face--back {
  transform: rotateY(180deg);
}
</style>
