import { computed, ref } from 'vue'
import type { HoaThienLienImage, HoaThienLienImagePage, HoaThienLienRandomResponse } from '@bookorbit/types'
import { api } from '@/lib/api'
import { FALLBACK_QUOTES, type FallbackQuote } from '../data/saints'

const ENDPOINT = '/api/v1/hoa-thien-lien'

/** How many monastery pictures the gallery card shows, as in the Stitch mockup. */
export const INTRO_GALLERY_SIZE = 3

/**
 * Pictures and the Hoa thiêng liêng quote for the intro page. Reads the same endpoints as the home
 * page widgets, but keeps its own state so this page never moves the home page slideshow.
 */
export function useIntroMedia() {
  const gallery = ref<HoaThienLienImage[]>([])
  const galleryTotal = ref(0)
  const galleryLoading = ref(true)
  const galleryFailed = ref(false)

  const flower = ref<HoaThienLienImage | null>(null)
  const flowerLoading = ref(true)
  const flowerBusy = ref(false)
  const fallbackIndex = ref(0)

  const fallbackQuote = computed<FallbackQuote>(() => FALLBACK_QUOTES[fallbackIndex.value % FALLBACK_QUOTES.length]!)

  async function loadGallery(): Promise<void> {
    galleryLoading.value = true
    galleryFailed.value = false
    try {
      const res = await api(`${ENDPOINT}?folder=hinh-anh&page=0&size=${INTRO_GALLERY_SIZE}`)
      if (!res.ok) throw new Error('gallery failed')
      const data: HoaThienLienImagePage = await res.json()
      gallery.value = data.items.slice(0, INTRO_GALLERY_SIZE)
      galleryTotal.value = data.total
    } catch {
      galleryFailed.value = true
    } finally {
      galleryLoading.value = false
    }
  }

  function nextFallback() {
    fallbackIndex.value = (fallbackIndex.value + 1) % FALLBACK_QUOTES.length
  }

  /** Asks for another flower; with an empty local gallery it turns to the next quote from the Order's slides. */
  async function shuffleFlower(): Promise<void> {
    if (flowerBusy.value) return
    flowerBusy.value = true
    const current = flower.value?.id
    try {
      const query = current === undefined ? '' : `?excludeId=${current}`
      const res = await api(`${ENDPOINT}/random${query}`)
      if (!res.ok) throw new Error('random failed')
      const data: HoaThienLienRandomResponse = await res.json()
      flower.value = data.image
      if (!data.image || data.image.id === current) nextFallback()
    } catch {
      if (!flower.value) nextFallback()
    } finally {
      flowerBusy.value = false
      flowerLoading.value = false
    }
  }

  async function load(): Promise<void> {
    await Promise.all([loadGallery(), shuffleFlower()])
  }

  return { gallery, galleryTotal, galleryLoading, galleryFailed, flower, flowerLoading, flowerBusy, fallbackQuote, loadGallery, shuffleFlower, load }
}
