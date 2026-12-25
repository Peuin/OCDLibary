<script setup lang="ts">
import { computed, ref } from 'vue'
import type { HoaThienLienImage } from '@bookorbit/types'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Flower2, Pause, Play, Shuffle } from '@lucide/vue'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import HoaThienLienPicture from './HoaThienLienPicture.vue'
import HoaThienLienViewer from './HoaThienLienViewer.vue'
import { useHoaThienLienSlideshow } from '../composables/useHoaThienLienSlideshow'

const { t } = useI18n()
const { hasPermission } = usePermissions()
const { display, image, picture, hasImage, loading, loadFailed, paused, canRotate, canShuffle, togglePause, showNext, reload } =
  useHoaThienLienSlideshow()

const canManage = computed(() => hasPermission('manage_app_settings'))

const hasQuote = computed(() => !!image.value?.quote)
const hasProfile = computed(() => !!(picture.value?.name || picture.value?.years || picture.value?.feastDay || picture.value?.biography))

// A half without texts is as wide as its picture, so nothing is cropped and no empty bands are left beside it.
const CARD_INNER_HEIGHT = 218
const MIN_WIDTH = 140
const MAX_WIDTH = 336
const TEXT_WIDTH = 228

function halfWidth(item: HoaThienLienImage | null, hasText: boolean): string {
  if (!item || hasText) return `${TEXT_WIDTH}px`
  const fitted = Math.round((CARD_INNER_HEIGHT * item.width) / item.height)
  return `${Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, fitted))}px`
}
const imageWidth = computed(() => halfWidth(image.value, hasQuote.value))
const pictureWidth = computed(() => halfWidth(picture.value, hasProfile.value))

const viewed = ref<HoaThienLienImage | null>(null)

function openViewer(item: HoaThienLienImage) {
  viewed.value = item
}

function closeViewer() {
  viewed.value = null
}

const HIDDEN_CLASS = {
  fade: 'opacity-0',
  slide: 'opacity-0 motion-safe:translate-x-8',
  zoom: 'opacity-0 motion-safe:scale-105',
  none: '',
} as const
const hiddenClass = computed(() => HIDDEN_CLASS[display.value.effect])
const activeClass = computed(() => (display.value.effect === 'none' ? '' : 'transition duration-700 ease-out'))
const transition = computed(() => ({
  css: display.value.effect !== 'none',
  enterActiveClass: activeClass.value,
  enterFromClass: hiddenClass.value,
  leaveActiveClass: activeClass.value,
  leaveToClass: 'opacity-0',
}))
</script>

<template>
  <div class="relative h-full" data-testid="hoa-thien-lien-widget">
    <div v-if="hasImage && !loadFailed" class="flex h-full">
      <div
        v-if="image"
        class="relative h-full shrink-0 overflow-hidden motion-safe:transition-[width] motion-safe:duration-500"
        :style="{ width: imageWidth }"
        data-testid="hoa-thien-lien-left"
      >
        <Transition v-bind="transition">
          <section
            v-if="hasQuote"
            :key="`quote-${image.id}`"
            class="absolute inset-0 flex flex-col bg-[var(--saint-card-ink)] p-3 text-white"
            data-testid="hoa-thien-lien-quote"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <p v-if="image.name" class="line-clamp-2 font-serif text-sm font-bold leading-snug" :title="image.name">{{ image.name }}</p>
                <p v-if="image.quoteTitle" class="truncate text-[11px] text-[var(--saint-caption)]" :title="image.quoteTitle">
                  {{ image.quoteTitle }}
                </p>
              </div>
              <button
                v-if="canShuffle"
                type="button"
                class="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/30 px-2 py-1 text-[11px] transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--saint-glow)]"
                @click="showNext"
              >
                <Shuffle :size="11" aria-hidden="true" />
                {{ t('settings.hoaThienLien.random') }}
              </button>
            </div>
            <figure class="mt-2 min-h-0 flex-1 overflow-y-auto font-serif text-[13px] leading-snug [scrollbar-width:thin]">
              <blockquote class="whitespace-pre-line break-words">“{{ image.quote }}”</blockquote>
              <figcaption v-if="image.quoteSource" class="mt-1.5 text-[11px] text-[var(--saint-caption)]">({{ image.quoteSource }})</figcaption>
            </figure>
          </section>
          <HoaThienLienPicture v-else :key="image.id" :image="image" class="absolute inset-0" @open="openViewer" />
        </Transition>
      </div>
      <div
        v-if="picture"
        class="relative h-full shrink-0 overflow-hidden motion-safe:transition-[width] motion-safe:duration-500"
        :style="{ width: pictureWidth }"
        data-testid="hoa-thien-lien-right"
      >
        <Transition v-bind="transition">
          <section
            v-if="hasProfile"
            :key="`profile-${picture.id}`"
            class="absolute inset-0 flex flex-col gap-2 p-3"
            data-testid="hoa-thien-lien-profile"
          >
            <div class="flex min-w-0 gap-2.5">
              <HoaThienLienPicture :image="picture" fit="cover" class="h-[88px] w-[72px] shrink-0 rounded-md bg-muted shadow-sm" @open="openViewer" />
              <div class="min-w-0 flex-1">
                <p v-if="picture.name" class="line-clamp-2 font-serif text-sm font-bold leading-snug text-foreground" :title="picture.name">
                  {{ picture.name }}
                </p>
                <p v-if="picture.years" class="truncate text-xs text-muted-foreground">{{ picture.years }}</p>
                <p v-if="picture.feastDay" class="mt-1 line-clamp-2 text-xs font-semibold text-primary">
                  {{ t('settings.hoaThienLien.feast', { date: picture.feastDay }) }}
                </p>
              </div>
            </div>
            <p
              v-if="picture.biography"
              class="mt-auto min-h-0 overflow-y-auto whitespace-pre-line break-words text-xs leading-snug text-muted-foreground [scrollbar-width:thin]"
            >
              {{ picture.biography }}
            </p>
          </section>
          <HoaThienLienPicture v-else :key="picture.id" :image="picture" class="absolute inset-0" @open="openViewer" />
        </Transition>
      </div>
    </div>

    <div v-else class="flex h-full w-[336px] flex-col p-3">
      <div class="mb-2 flex items-center gap-2 self-start">
        <Flower2 :size="16" class="text-primary" aria-hidden="true" />
        <span class="text-[15px] font-semibold text-foreground">{{ t('settings.hoaThienLien.title') }}</span>
      </div>
      <div v-if="loadFailed" class="flex flex-1 flex-col items-center justify-center gap-2 text-sm text-muted-foreground" role="alert">
        <p>{{ t('settings.hoaThienLien.loadFailed') }}</p>
        <button type="button" class="text-primary hover:underline" @click="reload">{{ t('common.retry') }}</button>
      </div>
      <div v-else-if="loading" class="flex-1 animate-pulse rounded-xl bg-muted" role="status" :aria-label="t('common.loading')" />
      <div v-else class="flex flex-1 flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
        <p>{{ t('settings.hoaThienLien.widgetEmpty') }}</p>
        <RouterLink v-if="canManage" :to="{ name: 'settings-hoa-thien-lien' }" class="text-primary hover:underline">
          {{ t('settings.hoaThienLien.manage') }}
        </RouterLink>
      </div>
    </div>

    <button
      v-if="canRotate && !loadFailed"
      type="button"
      class="absolute bottom-1.5 right-1.5 rounded-md bg-background/80 p-1 text-foreground opacity-0 transition-opacity focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover/card:opacity-100 pointer-coarse:opacity-100"
      :aria-label="paused ? t('settings.hoaThienLien.display.resume') : t('settings.hoaThienLien.display.pause')"
      data-testid="hoa-thien-lien-pause"
      @click="togglePause"
    >
      <Play v-if="paused" :size="13" aria-hidden="true" />
      <Pause v-else :size="13" aria-hidden="true" />
    </button>

    <HoaThienLienViewer :image="viewed" @close="closeViewer" />
  </div>
</template>
