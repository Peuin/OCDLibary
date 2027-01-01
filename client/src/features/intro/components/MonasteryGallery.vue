<script setup lang="ts">
import { computed } from 'vue'
import type { IntroGalleryFigure, IntroGalleryStatus } from '../composables/useIntroMedia'

/**
 * Gallery block of section 5, mockup lines 775-794, filled from Settings → Hình ảnh: the first
 * figure spans the row at 224px, the others sit two per row from `sm` at 144px, newest first like
 * the settings grid. While that library is empty it says so instead of showing broken images.
 */
const props = withDefaults(
  defineProps<{
    title: string
    subtitle: string
    figures: readonly IntroGalleryFigure[]
    status: IntroGalleryStatus
    number?: number
  }>(),
  { number: 5 },
)

const emit = defineEmits<{ retry: [] }>()

const heading = computed(() => `${props.number}. ${props.title.replace(/^\s*\d+\.\s*/, '')}`)
const loading = computed(() => (props.status === 'loading' || props.status === 'idle') && props.figures.length === 0)
</script>

<template>
  <div class="folio-surface flex flex-col gap-4 rounded-xl border p-6" data-testid="intro-gallery" :aria-busy="loading || undefined">
    <div class="folio-rule intro-section-header flex flex-wrap items-end justify-between gap-x-4 gap-y-1 border-b">
      <h2 class="intro-font-headline intro-text-headline-sm intro-on-surface" tabindex="-1" data-intro-heading>{{ heading }}</h2>
      <span v-if="subtitle" class="intro-text-label-sm intro-on-surface-variant shrink-0">{{ subtitle }}</span>
    </div>

    <div v-if="loading" class="grid grid-cols-1 gap-4 sm:grid-cols-2" data-testid="intro-gallery-loading">
      <span class="sr-only">{{ $t('intro.gallery.loading') }}</span>
      <div class="intro-figure-img intro-figure-skeleton sm:col-span-2" data-lead aria-hidden="true" />
      <div class="intro-figure-img intro-figure-skeleton" aria-hidden="true" />
      <div class="intro-figure-img intro-figure-skeleton" aria-hidden="true" />
    </div>

    <div
      v-else-if="status === 'error' && figures.length === 0"
      class="intro-gallery-note flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed p-6 text-center"
      role="alert"
      data-testid="intro-gallery-error"
    >
      <p class="intro-text-body-md intro-on-surface-variant">{{ $t('intro.gallery.failed') }}</p>
      <button type="button" class="intro-btn-primary rounded-lg px-4 py-2" data-testid="intro-gallery-retry" @click="emit('retry')">
        {{ $t('intro.retry') }}
      </button>
    </div>

    <p
      v-else-if="figures.length === 0"
      class="intro-gallery-note intro-text-body-md intro-on-surface-variant flex flex-1 items-center justify-center rounded-lg border border-dashed p-6 text-center"
      data-testid="intro-gallery-empty"
    >
      {{ $t('intro.gallery.empty') }}
    </p>

    <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <figure
        v-for="(figure, index) in figures"
        :key="figure.id"
        class="flex flex-col gap-1"
        :class="{ 'sm:col-span-2': index === 0 }"
        data-testid="intro-gallery-figure"
      >
        <img
          :src="figure.src"
          :alt="figure.alt"
          class="intro-figure-img"
          :data-lead="index === 0 || undefined"
          loading="lazy"
          decoding="async"
          data-testid="intro-gallery-image"
        />
        <figcaption v-if="figure.caption" class="intro-text-label-sm intro-on-surface-variant">{{ figure.caption }}</figcaption>
      </figure>
    </div>
  </div>
</template>
