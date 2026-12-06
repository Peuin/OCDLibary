<script setup lang="ts">
/**
 * Paper-book frame for paginated reading: warm backdrop, cream pages with a spine
 * gradient, a large drop shadow and the open animation. `left`/`right` slots are
 * the two page surfaces a renderer fills; the `sheet` slot overlays the book for
 * flip/fold layers. Emits page geometry so engines can size their surfaces.
 * Purely presentational: no fetching, no listeners beyond resize reporting.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronLeft, ChevronRight } from '@lucide/vue'

const props = withDefaults(
  defineProps<{
    single?: boolean
    navArrows?: boolean
    paperTone?: 'auto' | 'sepia'
  }>(),
  { single: false, navArrows: true, paperTone: 'auto' },
)

const emit = defineEmits<{
  prev: []
  next: []
  geometry: [size: { pageWidth: number; pageHeight: number }]
}>()

const { t } = useI18n()

const pageEl = ref<HTMLElement>()
let observer: ResizeObserver | undefined

function handlePrev() {
  emit('prev')
}

function handleNext() {
  emit('next')
}

onMounted(() => {
  const el = pageEl.value
  if (!el) return
  observer = new ResizeObserver(() => {
    const rect = el.getBoundingClientRect()
    emit('geometry', { pageWidth: rect.width, pageHeight: rect.height })
  })
  observer.observe(el)
})

onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div class="book-stage" :data-reader-paper="props.paperTone === 'sepia' ? 'sepia' : undefined">
    <button
      v-if="props.navArrows"
      type="button"
      class="book-stage__arrow"
      :aria-label="t('reader.stage.previousPage')"
      @click="handlePrev"
    >
      <ChevronLeft :size="20" />
    </button>

    <div class="book-stage__book" :class="{ 'book-stage__book--single': props.single }">
      <div ref="pageEl" class="book-stage__page book-stage__page--left">
        <slot name="left" />
      </div>
      <div v-if="!props.single" class="book-stage__page book-stage__page--right">
        <slot name="right" />
      </div>
      <slot name="sheet" />
    </div>

    <button
      v-if="props.navArrows"
      type="button"
      class="book-stage__arrow"
      :aria-label="t('reader.stage.nextPage')"
      @click="handleNext"
    >
      <ChevronRight :size="20" />
    </button>
  </div>
</template>

<style scoped>
.book-stage {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(0.75rem, 3vw, 2.5rem);
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: radial-gradient(ellipse at 50% 35%, var(--reader-backdrop-glow), var(--reader-backdrop) 75%);
  animation: book-stage-fade 450ms ease-out;
}

.book-stage__book {
  position: relative;
  display: flex;
  perspective: 2800px;
  box-shadow: var(--reader-book-shadow);
  animation: book-stage-open 700ms cubic-bezier(0.2, 0.6, 0.3, 1);
}

.book-stage__page {
  position: relative;
  height: min(72vh, 61.6vw);
  aspect-ratio: 0.72;
  overflow: hidden;
  background: var(--reader-paper);
}

.book-stage__page--left {
  border-radius: 5px 0 0 5px;
}

.book-stage__page--right {
  border-radius: 0 5px 5px 0;
}

/* Spine shade: the 14% of each page nearest the spine darkens toward the fold. */
.book-stage__page::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
}

.book-stage__page--left::before {
  background: linear-gradient(
    to left,
    color-mix(in oklch, var(--reader-spine-shade) 28%, transparent),
    transparent 14%
  );
}

.book-stage__page--right::before,
.book-stage__book--single .book-stage__page--left::before {
  background: linear-gradient(
    to right,
    color-mix(in oklch, var(--reader-spine-shade) 28%, transparent),
    transparent 14%
  );
}

.book-stage__book--single .book-stage__page--left {
  border-radius: 5px;
}

.book-stage__arrow {
  position: relative;
  z-index: 10;
  display: grid;
  flex: none;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
  border: none;
  border-radius: 9999px;
  cursor: pointer;
  color: var(--reader-paper);
  background: color-mix(in oklch, var(--reader-paper) 10%, transparent);
}

.book-stage__arrow:hover {
  background: color-mix(in oklch, var(--reader-paper) 18%, transparent);
}

@media (max-width: 767.98px) {
  .book-stage__page {
    width: min(88vw, 48.96vh);
    height: auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .book-stage,
  .book-stage__book {
    animation: none;
  }
}

@keyframes book-stage-fade {
  from {
    opacity: 0;
  }
}

@keyframes book-stage-open {
  from {
    transform: scale(0.94) translateY(14px);
  }
}
</style>
