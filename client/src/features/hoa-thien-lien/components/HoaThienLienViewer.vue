<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { X, Pause, Play } from '@lucide/vue'
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import type { HoaThienLienFolder, HoaThienLienImage, HoaThienLienImagePage } from '@bookorbit/types'
import { api } from '@/lib/api'
import { hoaThienLienImageUrl } from '../composables/useHoaThienLien'

const props = defineProps<{ image: HoaThienLienImage | null; folder?: HoaThienLienFolder }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const slides = shallowRef<HoaThienLienImage[]>([])
const index = ref(0)
const current = computed(() => slides.value[index.value] ?? props.image)
const source = computed(() => {
  const image = current.value
  if (!image) return undefined
  return 'fileUrl' in image && typeof image.fileUrl === 'string' ? image.fileUrl : hoaThienLienImageUrl(image.id)
})
const caption = ref<HTMLElement>()
watch(current, () => {
  if (caption.value) caption.value.scrollTop = 0
})
const playing = ref(false)
const failed = ref(false)
const retry = ref(0)
let start: Touch | undefined

watch(
  [() => props.image, () => props.folder, retry],
  async ([image, folder], _, onCleanup) => {
    playing.value = false
    failed.value = false
    slides.value = []
    index.value = 0
    start = undefined
    // Settings also uses this dialog, without a gallery.
    if (!image || !folder) return
    const controller = new AbortController()
    const { signal } = controller
    onCleanup(() => controller.abort())
    try {
      const items = new Map<number, HoaThienLienImage>()
      for (let page = 0; ; page++) {
        const response = await api(`/api/v1/hoa-thien-lien?folder=${folder}&page=${page}&size=100`, { signal })
        if (!response.ok) throw new Error('Gallery unavailable')
        const data: HoaThienLienImagePage = await response.json()
        if (signal.aborted) return
        for (const item of data.items) items.set(item.id, item)
        if (!data.items.length || (page + 1) * 100 >= data.total) break
      }
      // Keep the clicked item even if removed during pagination.
      if (!items.has(image.id)) items.set(image.id, image)
      slides.value = [...items.values()]
      index.value = slides.value.findIndex((item) => item.id === image.id)
    } catch {
      if (!signal.aborted) failed.value = true
    }
  },
  { immediate: true },
)

function onKeydown(event: KeyboardEvent) {
  if (event.altKey || event.metaKey || event.ctrlKey || event.defaultPrevented) return
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  move(event.key === 'ArrowLeft' ? -1 : 1)
}

function move(delta: number) {
  const count = slides.value.length
  if (count > 1) index.value = (index.value + delta + count) % count
}

watch([playing, index], ([active], _, onCleanup) => {
  if (!active) return
  const timer = window.setTimeout(() => move(1), 5000)
  onCleanup(() => window.clearTimeout(timer))
})

function swipe(event: TouchEvent) {
  const end = event.changedTouches[0]
  const origin = start
  start = undefined
  if (!origin || !end || event.touches.length) return
  const dx = end.clientX - origin.clientX
  if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(end.clientY - origin.clientY)) move(dx < 0 ? 1 : -1)
}
</script>

<template>
  <DialogRoot :open="image !== null" @update:open="!$event && emit('close')">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-[70] bg-black/75" />
      <DialogContent
        v-if="current"
        :aria-describedby="undefined"
        class="fixed left-1/2 top-1/2 z-[70] flex h-[92dvh] w-[94vw] max-w-6xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl bg-background text-foreground shadow-xl focus-visible:outline-none"
        data-testid="hoa-thien-lien-viewer"
        @keydown="onKeydown"
      >
        <DialogClose class="absolute right-2 top-2 rounded-full bg-background/90 p-3 hover:bg-background" :aria-label="t('common.close')">
          <X :size="20" aria-hidden="true" />
        </DialogClose>
        <img
          :key="current.id"
          :src="source"
          :alt="current.title || current.originalFileName"
          class="min-h-0 w-full flex-1 touch-pan-y bg-black object-contain"
          @touchstart="start = $event.touches.length === 1 ? $event.touches[0] : undefined"
          @touchcancel="start = undefined"
          @touchend="swipe"
        />
        <div v-if="slides.length > 1" class="flex shrink-0 items-center justify-center gap-2 border-b bg-muted/40 py-1">
          <button
            type="button"
            class="size-11 rounded-full text-3xl hover:bg-muted"
            :aria-label="t('settings.hoaThienLien.viewer.previous')"
            @click="move(-1)"
          >
            ‹
          </button>
          <span class="text-sm tabular-nums" :aria-live="playing ? 'off' : 'polite'">{{ index + 1 }} / {{ slides.length }}</span>
          <button
            type="button"
            class="size-11 rounded-full text-3xl hover:bg-muted"
            :aria-label="t('settings.hoaThienLien.viewer.next')"
            @click="move(1)"
          >
            ›
          </button>
          <button
            type="button"
            class="flex h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm text-primary-foreground"
            @click="playing = !playing"
          >
            <component :is="playing ? Pause : Play" :size="16" aria-hidden="true" />
            {{ playing ? t('settings.hoaThienLien.viewer.pause') : t('settings.hoaThienLien.viewer.play') }}
          </button>
        </div>
        <button v-else-if="failed" type="button" class="p-2 text-primary" @click="retry++">
          {{ t('settings.hoaThienLien.loadFailed') }} {{ t('common.retry') }}
        </button>
        <div ref="caption" class="max-h-[32%] shrink-0 overflow-y-auto overscroll-contain break-words px-5 py-4 sm:px-8" tabindex="0">
          <DialogTitle class="font-serif text-xl font-bold">{{ current.title || current.originalFileName }}</DialogTitle>
          <p v-if="current.date" class="mt-1 text-sm font-medium text-primary">{{ current.date }}</p>
          <p v-if="current.description" class="mt-2 max-w-prose whitespace-pre-wrap leading-relaxed">{{ current.description }}</p>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
