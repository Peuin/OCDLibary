<script setup lang="ts">
import { onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { Flower2, Images, Loader2, Shuffle } from '@lucide/vue'
import { hoaThienLienImageUrl, hoaThienLienThumbnailUrl } from '@/features/hoa-thien-lien/composables/useHoaThienLien'
import { INTRO_GALLERY_HEADING } from '../data/introContent'
import { useIntroMedia } from '../composables/useIntroMedia'

const { t } = useI18n()
const { gallery, galleryLoading, galleryFailed, flower, flowerLoading, flowerBusy, fallbackQuote, load, shuffleFlower } = useIntroMedia()

onMounted(() => {
  void load()
})
</script>

<template>
  <section id="hinh-anh" class="grid scroll-mt-24 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]" data-testid="intro-section-hinh-anh">
    <div class="intro-card p-5">
      <div class="mb-4 flex items-start justify-between gap-3">
        <h2 class="flex items-center gap-2.5 font-serif text-xl font-semibold text-foreground sm:text-2xl">
          <Images class="size-5 shrink-0 text-(--intro-accent)" aria-hidden="true" />
          5. {{ INTRO_GALLERY_HEADING.title }}
        </h2>
        <span class="shrink-0 pt-1.5 text-xs text-muted-foreground">{{ t('intro.gallery.source') }}</span>
      </div>

      <div v-if="galleryLoading" role="status" class="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
        <Loader2 class="size-4 animate-spin" aria-hidden="true" />
        {{ t('common.loading') }}
      </div>
      <p v-else-if="galleryFailed" class="py-10 text-center text-sm text-muted-foreground">{{ t('intro.gallery.loadFailed') }}</p>
      <p v-else-if="gallery.length === 0" class="py-10 text-center text-sm text-muted-foreground" data-testid="intro-gallery-empty">
        {{ t('intro.gallery.empty') }}
      </p>
      <ul v-else class="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="intro-gallery">
        <li v-for="picture in gallery" :key="picture.id" class="min-w-0">
          <a
            :href="hoaThienLienImageUrl(picture.id)"
            target="_blank"
            rel="noopener"
            class="group block focus-visible:outline-none"
            :aria-label="t('intro.gallery.open', { title: picture.title || picture.originalFileName })"
          >
            <span
              class="block aspect-[4/3] overflow-hidden rounded-lg bg-muted ring-offset-2 group-focus-visible:ring-2 group-focus-visible:ring-ring"
            >
              <img
                :src="hoaThienLienThumbnailUrl(picture.id)"
                :alt="picture.title || picture.originalFileName"
                loading="lazy"
                class="size-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            </span>
            <span v-if="picture.title" class="mt-1.5 line-clamp-2 block text-xs leading-snug text-(--intro-accent)">{{ picture.title }}</span>
            <span v-if="picture.date" class="block text-[11px] text-muted-foreground">{{ picture.date }}</span>
          </a>
        </li>
      </ul>
    </div>

    <aside
      class="intro-flower relative flex flex-col overflow-hidden rounded-xl p-5 text-white shadow-md"
      data-testid="intro-flower"
      aria-live="polite"
    >
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h2 class="flex items-center gap-2 font-serif text-xl font-semibold">
            <Flower2 class="size-5 shrink-0" aria-hidden="true" />
            {{ t('settings.hoaThienLien.title') }}
          </h2>
          <p class="mt-0.5 text-xs text-[#f3dcc0]">{{ t('intro.flower.subtitle') }}</p>
        </div>
        <button
          type="button"
          class="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/40 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60"
          :disabled="flowerBusy"
          data-testid="intro-flower-shuffle"
          @click="shuffleFlower"
        >
          <Shuffle class="size-3.5" :class="flowerBusy && 'animate-spin'" aria-hidden="true" />
          {{ t('intro.flower.shuffle') }}
        </button>
      </div>

      <div v-if="flowerLoading" role="status" class="flex flex-1 items-center justify-center py-10">
        <Loader2 class="size-5 animate-spin" aria-hidden="true" />
        <span class="sr-only">{{ t('common.loading') }}</span>
      </div>

      <template v-else-if="flower">
        <a
          :href="hoaThienLienImageUrl(flower.id)"
          target="_blank"
          rel="noopener"
          class="mt-4 block overflow-hidden rounded-lg bg-black/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          :aria-label="t('intro.flower.open')"
          data-testid="intro-flower-image"
        >
          <img :src="hoaThienLienThumbnailUrl(flower.id)" :alt="flower.title || flower.originalFileName" class="max-h-72 w-full object-contain" />
        </a>
        <p v-if="flower.title" class="mt-3 font-serif text-base font-semibold leading-snug" data-testid="intro-flower-title">{{ flower.title }}</p>
        <p v-if="flower.description" class="mt-1 max-h-32 overflow-y-auto whitespace-pre-line text-sm leading-relaxed text-[#f8e9d6]">
          {{ flower.description }}
        </p>
        <p v-if="flower.date" class="mt-auto pt-3 text-xs text-[#f3dcc0]">{{ flower.date }}</p>
      </template>

      <figure v-else class="mt-5 flex flex-1 flex-col" data-testid="intro-flower-fallback">
        <blockquote class="font-serif text-lg leading-relaxed">“{{ fallbackQuote.text }}”</blockquote>
        <figcaption class="mt-auto flex flex-wrap items-baseline justify-between gap-2 border-t border-white/20 pt-3 text-xs text-[#f3dcc0]">
          <span>{{ fallbackQuote.author }}</span>
          <span>{{ t('intro.flower.fallbackNote') }}</span>
        </figcaption>
      </figure>
    </aside>
  </section>
</template>
