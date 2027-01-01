<script setup lang="ts">
import { computed, ref, watch, type Component } from 'vue'
import type { HoaThienLienFolder, HoaThienLienImage } from '@bookorbit/types'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Pause, Play } from '@lucide/vue'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import HoaThienLienPicture from './HoaThienLienPicture.vue'
import HoaThienLienViewer from './HoaThienLienViewer.vue'
import { useHoaThienLienSlideshow } from '../composables/useHoaThienLienSlideshow'

const props = defineProps<{
  item: HoaThienLienImage | null
  folder: HoaThienLienFolder
  hasText: boolean
  title: string
  icon: Component
  manageRoute: string
}>()

const { t } = useI18n()
const { hasPermission } = usePermissions()
const { image, picture, viewerOpen, display, loading, loadFailed, paused, canRotate, togglePause, reload } = useHoaThienLienSlideshow()

const canManage = computed(() => hasPermission('manage_app_settings'))

// Without texts the card is as wide as its picture, so nothing is cropped and no empty bands are left beside it.
const CARD_INNER_HEIGHT = 218
const MIN_WIDTH = 140
const MAX_WIDTH = 336
const TEXT_WIDTH = 240
const width = computed(() => {
  if (!props.item) return '220px'
  if (props.hasText) return `${TEXT_WIDTH}px`
  const fitted = Math.round((CARD_INNER_HEIGHT * props.item.width) / props.item.height)
  return `${Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, fitted))}px`
})

const viewed = ref<HoaThienLienImage | null>(null)

watch(
  viewed,
  (item, _, onCleanup) => {
    if (!item) return
    viewerOpen.value = true
    onCleanup(() => {
      viewerOpen.value = false
    })
  },
  { flush: 'sync' },
)

function openViewer(item: HoaThienLienImage) {
  viewed.value = item
}

function updateCard(updated: HoaThienLienImage) {
  if (props.folder === 'hinh-anh') picture.value = updated
  else image.value = updated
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
  <div class="relative h-full motion-safe:transition-[width] motion-safe:duration-500" :style="{ width }">
    <Transition v-if="item && !loadFailed" v-bind="transition">
      <div :key="item.id" class="absolute inset-0">
        <slot v-if="hasText" :open="openViewer" />
        <HoaThienLienPicture v-else :image="item" class="size-full" @open="openViewer" />
      </div>
    </Transition>

    <div v-else class="flex h-full flex-col p-3">
      <div class="mb-2 flex items-center gap-2 self-start">
        <component :is="icon" :size="16" class="text-primary" aria-hidden="true" />
        <span class="text-[15px] font-semibold text-foreground">{{ title }}</span>
      </div>
      <div v-if="loadFailed" class="flex flex-1 flex-col items-center justify-center gap-2 text-sm text-muted-foreground" role="alert">
        <p>{{ t('settings.hoaThienLien.loadFailed') }}</p>
        <button type="button" class="text-primary hover:underline" @click="reload">{{ t('common.retry') }}</button>
      </div>
      <div v-else-if="loading" class="flex-1 animate-pulse rounded-xl bg-muted" role="status" :aria-label="t('common.loading')" />
      <div v-else class="flex flex-1 flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
        <p>{{ t('settings.hoaThienLien.widgetEmpty') }}</p>
        <RouterLink v-if="canManage" :to="{ name: manageRoute }" class="text-primary hover:underline">
          {{ t('settings.hoaThienLien.manage') }}
        </RouterLink>
      </div>
    </div>

    <slot v-if="item && !loadFailed" name="controls" />

    <button
      v-if="item && canRotate && !loadFailed"
      type="button"
      class="absolute bottom-1.5 right-1.5 rounded-md bg-background/80 p-1 text-foreground opacity-0 transition-opacity focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover/card:opacity-100 pointer-coarse:opacity-100"
      :aria-label="paused ? t('settings.hoaThienLien.display.resume') : t('settings.hoaThienLien.display.pause')"
      data-testid="hoa-thien-lien-pause"
      @click="togglePause"
    >
      <Play v-if="paused" :size="13" aria-hidden="true" />
      <Pause v-else :size="13" aria-hidden="true" />
    </button>

    <HoaThienLienViewer :folder="folder" :image="viewed" @updated="updateCard" @close="closeViewer" />
  </div>
</template>
