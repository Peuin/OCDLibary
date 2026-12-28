<script setup lang="ts">
import { nextTick, computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { X, Pause, Play } from '@lucide/vue'
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import type { HoaThienLienFolder, HoaThienLienImage, HoaThienLienImagePage } from '@bookorbit/types'
import { api } from '@/lib/api'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import { Permission, HOA_THIEN_LIEN_TEXT_LIMITS as limits } from '@bookorbit/types'
import { hoaThienLienImageUrl, patchImageDetails } from '../composables/useHoaThienLien'

const props = defineProps<{ image: HoaThienLienImage | null; folder?: HoaThienLienFolder }>()
const emit = defineEmits<{ close: []; updated: [image: HoaThienLienImage] }>()
const { t } = useI18n()
const slides = shallowRef<HoaThienLienImage[]>([])
const index = ref(0)
const saved = shallowRef<HoaThienLienImage | null>(null)
function resetSaved() {
  saved.value = null
}
const current = computed(() => slides.value[index.value] ?? saved.value ?? props.image)
const { hasPermission, isDemoRestrictedAccount } = usePermissions()
const canEdit = computed(() => hasPermission(Permission.ManageAppSettings) && !isDemoRestrictedAccount.value)
const draft = ref<{ title: string; date: string; description: string } | null>(null)
const saving = ref(false)
const saveFailed = ref(false)
const titleInput = ref<HTMLInputElement>()
const editButton = ref<HTMLButtonElement>()

async function edit() {
  const item = current.value
  if (!item || !canEdit.value) return
  playing.value = false
  saveFailed.value = false
  draft.value = { title: item.title, date: item.date ?? '', description: item.description }
  await nextTick()
  titleInput.value?.focus()
}

function cancel() {
  draft.value = null
  void nextTick(() => editButton.value?.focus())
}

async function save() {
  const item = current.value
  const fields = draft.value
  if (!item || !fields || !canEdit.value || saving.value) return
  saving.value = true
  saveFailed.value = false
  try {
    const updated = await patchImageDetails(item.id, {
      title: fields.title.trim(),
      description: fields.description,
      date: fields.date.trim() || null,
    })
    if (!updated) {
      saveFailed.value = true
      return
    }
    if (fields !== draft.value) return
    saved.value = updated
    slides.value = slides.value.map((slide) => (slide.id === updated.id ? updated : slide))
    emit('updated', updated)
    cancel()
  } catch {
    saveFailed.value = true
  } finally {
    saving.value = false
  }
}
watch(canEdit, (allowed) => {
  if (!allowed) draft.value = null
})

const displayTitle = computed(() => {
  const item = current.value
  if (!item) return ''
  const title = item.title?.trim()
  if (title && title !== item.originalFileName) return title
  return (
    item.originalFileName
      .replace(/^(?:\d+\.\s*)?HTL_/i, '')
      .replace(/(?:\.pptx?)?\.(?:png|jpe?g|webp|gif)$/i, '')
      .replaceAll('_', ' ')
      .trim() || item.originalFileName
  )
})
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
    draft.value = null
    resetSaved()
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
      if (saved.value) items.set(saved.value.id, saved.value)
      slides.value = [...items.values()]
      index.value = slides.value.findIndex((item) => item.id === image.id)
    } catch {
      if (!signal.aborted) failed.value = true
    }
  },
  { immediate: true },
)

function onKeydown(event: KeyboardEvent) {
  if (draft.value || event.altKey || event.metaKey || event.ctrlKey || event.defaultPrevented) return
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  move(event.key === 'ArrowLeft' ? -1 : 1)
}

function move(delta: number) {
  if (draft.value) return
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
  <DialogRoot :open="image !== null" @update:open="!$event && !saving && emit('close')">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-[70] bg-black/75" />
      <DialogContent
        v-if="current"
        :aria-describedby="undefined"
        class="fixed left-1/2 top-1/2 z-[70] flex h-[92dvh] w-[94vw] max-w-7xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden md:flex-row rounded-xl bg-background text-foreground shadow-xl focus-visible:outline-none"
        data-testid="hoa-thien-lien-viewer"
        @keydown="onKeydown"
      >
        <DialogClose
          :disabled="saving"
          class="absolute right-2 top-2 z-10 rounded-full bg-background/95 p-3 shadow-sm hover:bg-muted md:bg-muted md:hover:bg-muted/70"
          :aria-label="t('common.close')"
        >
          <X :size="20" aria-hidden="true" />
        </DialogClose>
        <div class="flex min-h-0 min-w-0 flex-1 flex-col">
          <img
            :key="current.id"
            :src="source"
            :alt="displayTitle"
            class="min-h-0 w-full flex-1 touch-pan-y bg-stone-950 object-contain"
            @touchstart="start = $event.touches.length === 1 ? $event.touches[0] : undefined"
            @touchcancel="start = undefined"
            @touchend="swipe"
          />
          <div v-if="!draft && slides.length > 1" class="flex shrink-0 items-center justify-center gap-2 bg-stone-950 py-2 text-white">
            <button
              type="button"
              class="size-11 rounded-full text-3xl bg-white/10 hover:bg-white/20"
              :aria-label="t('settings.hoaThienLien.viewer.previous')"
              @click="move(-1)"
            >
              ‹
            </button>
            <span class="text-sm tabular-nums" :aria-live="playing ? 'off' : 'polite'">{{ index + 1 }} / {{ slides.length }}</span>
            <button
              type="button"
              class="size-11 rounded-full text-3xl bg-white/10 hover:bg-white/20"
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
          <button v-else-if="!draft && failed" type="button" class="p-2 text-primary" @click="retry++">
            {{ t('settings.hoaThienLien.loadFailed') }} {{ t('common.retry') }}
          </button>
        </div>
        <div
          ref="caption"
          :class="draft ? 'max-h-[72%]' : 'max-h-[32%]'"
          class="shrink-0 overflow-y-auto overscroll-contain break-words px-5 py-4 sm:px-8 md:w-[clamp(17rem,28vw,22rem)] md:max-h-none md:border-l md:px-6 md:pt-16"
          tabindex="0"
        >
          <DialogTitle :class="{ 'sr-only': draft }" class="font-serif text-xl font-bold leading-snug lg:text-2xl">{{ displayTitle }}</DialogTitle>
          <form v-if="draft && canEdit" class="space-y-4" @submit.prevent="save">
            <fieldset :disabled="saving" class="min-w-0 space-y-3 text-sm">
              <label class="block font-medium"
                >{{ t('settings.hoaThienLien.details.fieldTitle') }}
                <input
                  ref="titleInput"
                  v-model="draft.title"
                  :maxlength="limits.title"
                  class="mt-1 block w-full rounded-md border bg-background p-2 font-normal"
              /></label>
              <label class="block font-medium"
                >{{ t('settings.hoaThienLien.details.fieldDate') }}
                <input
                  v-model="draft.date"
                  :maxlength="limits.date"
                  :placeholder="t('settings.hoaThienLien.details.dateExample')"
                  class="mt-1 block w-full rounded-md border bg-background p-2 font-normal"
              /></label>
              <label class="block font-medium"
                >{{ t('settings.hoaThienLien.details.fieldDescription') }}
                <textarea
                  v-model="draft.description"
                  :maxlength="limits.description"
                  rows="6"
                  class="mt-1 block w-full resize-y rounded-md border bg-background p-2 font-normal leading-relaxed"
                />
              </label>
              <div v-if="saveFailed" role="alert" class="text-destructive">{{ t('settings.hoaThienLien.details.saveFailed') }}</div>
              <div class="flex justify-end gap-2">
                <button type="button" class="rounded-md px-4 py-2 hover:bg-muted" @click="cancel">{{ t('common.cancel') }}</button>
                <button type="submit" :disabled="saving" class="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-60">
                  {{ saving ? t('settings.hoaThienLien.viewer.saving') : t('common.save') }}
                </button>
              </div>
            </fieldset>
          </form>
          <template v-else>
            <p v-if="current.date" class="mt-1 text-sm font-medium text-primary">{{ current.date }}</p>
            <p v-if="current.description?.trim()" class="mt-4 max-w-prose whitespace-pre-wrap border-t pt-4 leading-7">{{ current.description }}</p>
            <p v-else class="mt-4 border-t pt-4 text-sm italic text-muted-foreground">{{ t('settings.hoaThienLien.viewer.noDescription') }}</p>
            <button
              v-if="canEdit"
              ref="editButton"
              type="button"
              class="mt-5 rounded-md border px-4 py-2 text-sm font-medium text-primary hover:bg-muted"
              @click="edit"
            >
              {{ t('common.edit') }}
            </button>
          </template>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
