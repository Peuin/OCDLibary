<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Flower2, Shuffle } from '@lucide/vue'
import type { IntroFlower } from '../api/introTypes'
import { computed } from 'vue'
import { flowerMeta, flowerNumber, useFlowerCycle } from '../composables/useIntroMedia'

/**
 * Hoa thiêng liêng prayer card, mockup lines 796-823 and 1077-1118. "Đổi hoa" walks the saved list
 * in order and wraps; it never picks at random and never calls the network. With one flower the
 * button is disabled. The parent hides the card when there are none.
 *
 * No layout shift on "Đổi hoa": the body and the footer are one-cell grids where every flower is
 * laid out invisibly (`aria-hidden`, no test ids) under the visible one, so both always take the
 * height of the tallest flower at the current width and the button and footer never move.
 */
const props = withDefaults(
  defineProps<{
    kicker: string
    title: string
    flowers: readonly IntroFlower[]
    resetKey?: string | number | null
    /** Heading level: h2 when the card stands on its own, as in the mockup. */
    headingLevel?: 'h2' | 'h3'
  }>(),
  { resetKey: null, headingLevel: 'h2' },
)

const { t } = useI18n()
const { current, canCycle, meta, num, next } = useFlowerCycle(
  () => props.flowers,
  () => props.resetKey,
)

/** Every flower as the sizer layers see it, with the same labels as the visible one. */
const sizers = computed(() =>
  props.flowers.map((flower, index) => ({
    key: flower.id,
    saint: flower.saint,
    quote: flower.quote,
    meta: flowerMeta(flower, (date) => t('intro.flower.feast', { date })),
    num: flowerNumber(flower, index, (n) => t('intro.flower.number', { n })),
  })),
)
</script>

<template>
  <article v-if="current" class="prayer-card-folio flex flex-col gap-6 rounded-xl p-6 sm:p-8" data-testid="intro-flower">
    <div class="flex shrink-0 items-start justify-between gap-2">
      <div class="min-w-0">
        <div class="intro-text-label-sm uppercase tracking-wider text-white/70">{{ kicker }}</div>
        <component :is="headingLevel" class="intro-font-headline intro-text-headline-sm text-white" tabindex="-1" data-intro-heading>{{
          title
        }}</component>
      </div>
      <button
        type="button"
        class="intro-shuffle intro-text-label-sm shrink-0 whitespace-nowrap"
        :disabled="!canCycle"
        data-testid="intro-flower-shuffle"
        @click="next"
      >
        <Shuffle class="size-3.5" aria-hidden="true" />
        <span>{{ t('intro.flower.shuffle') }}</span>
      </button>
    </div>

    <div class="grid flex-1 border-y border-white/20 py-4" data-testid="intro-flower-frame">
      <div class="col-start-1 row-start-1 flex flex-col gap-4" aria-live="polite" aria-atomic="true" data-testid="intro-flower-body">
        <div class="intro-text-label-sm flex items-center gap-1 text-white/75">
          <Flower2 class="size-4 shrink-0" aria-hidden="true" />
          <span data-testid="intro-flower-saint">{{ current.saint }}</span>
        </div>
        <blockquote
          class="intro-font-headline intro-text-title-lg intro-leading-relaxed intro-pre-line text-pretty text-white"
          data-testid="intro-flower-quote"
        >
          {{ current.quote }}
        </blockquote>
      </div>
      <div
        v-for="sizer in sizers"
        :key="sizer.key"
        class="invisible pointer-events-none col-start-1 row-start-1 flex select-none flex-col gap-4"
        aria-hidden="true"
        data-testid="intro-flower-sizer"
      >
        <div class="intro-text-label-sm flex items-center gap-1">
          <span class="size-4 shrink-0" />
          <span>{{ sizer.saint }}</span>
        </div>
        <blockquote class="intro-font-headline intro-text-title-lg intro-leading-relaxed intro-pre-line text-pretty">{{ sizer.quote }}</blockquote>
      </div>
    </div>

    <div class="intro-text-label-sm grid shrink-0 text-white/75" data-testid="intro-flower-footer">
      <div class="col-start-1 row-start-1 flex items-center justify-between gap-2">
        <span data-testid="intro-flower-meta">{{ meta }}</span>
        <span class="shrink-0 tabular-nums" data-testid="intro-flower-number">{{ num }}</span>
      </div>
      <div
        v-for="sizer in sizers"
        :key="sizer.key"
        class="invisible pointer-events-none col-start-1 row-start-1 flex select-none items-center justify-between gap-2"
        aria-hidden="true"
      >
        <span>{{ sizer.meta }}</span>
        <span class="shrink-0 tabular-nums">{{ sizer.num }}</span>
      </div>
    </div>
  </article>
</template>
