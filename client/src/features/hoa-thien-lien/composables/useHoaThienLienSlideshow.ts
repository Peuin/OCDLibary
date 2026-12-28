import { computed, onScopeDispose, ref, watch } from 'vue'
import { createSharedComposable } from '@vueuse/core'
import { DEFAULT_HOA_THIEN_LIEN_DISPLAY, type HoaThienLienDisplay, type HoaThienLienImage, type HoaThienLienRandomResponse } from '@bookorbit/types'
import { api } from '@/lib/api'
import { fetchHoaThienLienDisplay } from '../api/hoa-thien-lien-display.api'
import { hoaThienLienThumbnailUrl } from './useHoaThienLien'

async function fetchRandom(excludeId?: number, excludePictureId?: number): Promise<HoaThienLienRandomResponse> {
  const query = new URLSearchParams()
  if (excludeId !== undefined) query.set('excludeId', String(excludeId))
  if (excludePictureId !== undefined) query.set('excludePictureId', String(excludePictureId))
  const res = await api(`/api/v1/hoa-thien-lien/random${query.size > 0 ? `?${query}` : ''}`)
  if (!res.ok) throw new Error('random image failed')
  return res.json()
}

/** Decoded before it is shown, so a slow connection keeps the current image instead of flashing an empty frame. */
async function preload(id: number): Promise<void> {
  const element = new Image()
  element.src = hoaThienLienThumbnailUrl(id)
  await element.decode?.().catch(() => undefined)
}

/** Shared by both image widgets, so they change together and a quote can sit beside its own portrait. */
export const useHoaThienLienSlideshow = createSharedComposable(() => {
  const display = ref<HoaThienLienDisplay>(DEFAULT_HOA_THIEN_LIEN_DISPLAY)
  const image = ref<HoaThienLienImage | null>(null)
  const picture = ref<HoaThienLienImage | null>(null)
  const loading = ref(true)
  const loadFailed = ref(false)
  const viewerOpen = ref(false)
  const paused = ref(false)
  const pageVisible = ref(!document.hidden)
  const hasAlternatives = ref(true)

  const hasImage = computed(() => !!image.value || !!picture.value)
  const canShuffle = computed(() => hasImage.value && hasAlternatives.value)
  const canRotate = computed(() => canShuffle.value && display.value.intervalSeconds > 0)

  let disposed = false
  let busy = false
  let timer: number | undefined

  function schedule() {
    window.clearTimeout(timer)
    if (disposed || busy || viewerOpen.value || !canRotate.value || paused.value || !pageVisible.value) return
    timer = window.setTimeout(showNext, display.value.intervalSeconds * 1000)
  }

  async function showNext() {
    if (busy || viewerOpen.value) return
    busy = true
    window.clearTimeout(timer)
    const shown = [image.value?.id, picture.value?.id]
    try {
      const next = await fetchRandom(...shown)
      const changed = [next.image, next.picture].filter((item) => item !== null && !shown.includes(item.id)) as HoaThienLienImage[]
      await Promise.all(changed.map((item) => preload(item.id)))
      if (disposed || viewerOpen.value) return
      image.value = next.image
      picture.value = next.picture
      hasAlternatives.value = changed.length > 0
      loadFailed.value = false
    } catch {
      loadFailed.value = !hasImage.value
    } finally {
      busy = false
      schedule()
    }
  }

  async function reload() {
    loading.value = true
    loadFailed.value = false
    display.value = await fetchHoaThienLienDisplay().catch(() => display.value)
    await showNext()
    loading.value = false
  }

  function togglePause() {
    paused.value = !paused.value
  }

  function updateVisibility() {
    pageVisible.value = !document.hidden
  }

  watch([viewerOpen, paused, pageVisible], schedule)
  document.addEventListener('visibilitychange', updateVisibility)
  onScopeDispose(() => {
    disposed = true
    window.clearTimeout(timer)
    document.removeEventListener('visibilitychange', updateVisibility)
  })

  void reload()

  return { viewerOpen, display, image, picture, loading, loadFailed, paused, canRotate, canShuffle, togglePause, showNext, reload }
})
