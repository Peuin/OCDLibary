<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Flower2, Shuffle } from '@lucide/vue'
import HoaThienLienCard from './HoaThienLienCard.vue'
import { useHoaThienLienSlideshow } from '../composables/useHoaThienLienSlideshow'

const { t } = useI18n()
const { image, canShuffle, showNext } = useHoaThienLienSlideshow()

const hasDescription = computed(() => !!image.value?.description)
</script>

<template>
  <HoaThienLienCard
    v-slot="{ open }"
    folder="hoa-thien-lien"
    :item="image"
    :has-text="hasDescription"
    :title="t('settings.hoaThienLien.title')"
    :icon="Flower2"
    manage-route="settings-hoa-thien-lien"
    data-testid="hoa-thien-lien-widget"
  >
    <section
      v-if="image"
      @click="open(image)"
      class="absolute inset-0 cursor-zoom-in flex flex-col bg-[var(--saint-card-ink)] p-3 text-white"
      data-testid="hoa-thien-lien-quote"
    >
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <p v-if="image.title" class="line-clamp-2 font-serif text-sm font-bold leading-snug" :title="image.title">{{ image.title }}</p>
          <p v-if="image.date" class="truncate text-[11px] text-[var(--saint-caption)]" :title="image.date">{{ image.date }}</p>
        </div>
        <button
          v-if="canShuffle"
          type="button"
          class="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/30 px-2 py-1 text-[11px] transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--saint-glow)]"
          @click.stop="showNext"
        >
          <Shuffle :size="11" aria-hidden="true" />
          {{ t('settings.hoaThienLien.random') }}
        </button>
      </div>
      <button type="button" class="sr-only focus:not-sr-only" @click.stop="open(image)">{{ image.title || image.originalFileName }}</button>
      <p class="mt-2 min-h-0 flex-1 overflow-y-auto whitespace-pre-line break-words font-serif text-[13px] leading-snug [scrollbar-width:thin]">
        {{ image.description }}
      </p>
    </section>
  </HoaThienLienCard>
</template>
