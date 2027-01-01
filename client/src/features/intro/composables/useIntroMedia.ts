import { computed, onScopeDispose, ref, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'
import type { HoaThienLienImage } from '@bookorbit/types'
import { hoaThienLienThumbnailUrl } from '@/features/hoa-thien-lien/composables/useHoaThienLien'
import { fetchIntroGalleryImages, isAbortError } from '../api/introApi'
import type { IntroFlower, IntroMediaSectionValue } from '../api/introTypes'

/**
 * Section 5 of the intro page: the monastery gallery and the Hoa thiêng liêng card.
 *
 * The flower card works only from the saved (or, in the editor preview, draft) section. The gallery
 * no longer comes from `media.gallery`: when `galleryEnabled` is on it mirrors Settings → Hình ảnh
 * (see `useIntroGallery`), so the block shows even while that library is empty, with its empty state.
 */
export function useIntroMedia(media: MaybeRefOrGetter<IntroMediaSectionValue | null | undefined>) {
  const section = computed(() => toValue(media) ?? null)
  const flowers = computed(() => (section.value?.flowerEnabled ? section.value.flowers : []))
  const showGallery = computed(() => Boolean(section.value?.visible && section.value.galleryEnabled))
  const showFlower = computed(() => flowers.value.length > 0)
  /** One block alone takes the whole row instead of its 7 or 5 columns. */
  const single = computed(() => showGallery.value !== showFlower.value)
  const visible = computed(() => Boolean(section.value?.visible) && (showGallery.value || showFlower.value))

  return { section, flowers, showGallery, showFlower, single, visible }
}

/** One figure of the gallery, already resolved from a Settings → Hình ảnh picture. */
export interface IntroGalleryFigure {
  id: number
  src: string
  alt: string
  /** Empty when the picture has neither title nor description: the figcaption is then left out. */
  caption: string
}

export type IntroGalleryStatus = 'idle' | 'loading' | 'ready' | 'error'

/** Caption is the title, else the description; alt adds the file name and a generic label. */
export function toGalleryFigure(image: HoaThienLienImage, fallbackAlt: string): IntroGalleryFigure {
  const title = image.title.trim()
  const description = image.description.trim()
  const caption = title || description
  return {
    id: image.id,
    src: image.thumbnailUrl || hoaThienLienThumbnailUrl(image.id),
    alt: caption || image.originalFileName.trim() || fallbackAlt,
    caption,
  }
}

/**
 * Loads Settings → Hình ảnh (`folder=hinh-anh`) while `enabled` is true, on every mount, so a
 * picture added, edited or removed there shows on the next visit. Not cached: the library is the
 * source of truth. A newer load or leaving the page aborts the one in flight.
 */
export function useIntroGallery(enabled: MaybeRefOrGetter<boolean>) {
  const { t } = useI18n()
  const images = ref<HoaThienLienImage[]>([])
  const status = ref<IntroGalleryStatus>('idle')
  let controller: AbortController | null = null

  async function load(): Promise<void> {
    controller?.abort()
    const current = new AbortController()
    controller = current
    status.value = 'loading'
    try {
      const items = await fetchIntroGalleryImages(current.signal)
      if (controller !== current) return
      images.value = items
      status.value = 'ready'
    } catch (reason) {
      if (controller !== current || isAbortError(reason)) return
      status.value = 'error'
    }
  }

  watch(
    () => toValue(enabled),
    (on) => {
      if (on) {
        void load()
        return
      }
      controller?.abort()
      controller = null
      images.value = []
      status.value = 'idle'
    },
    { immediate: true },
  )
  onScopeDispose(() => controller?.abort())

  const figures = computed(() => images.value.map((image) => toGalleryFigure(image, t('intro.gallery.defaultAlt'))))
  const empty = computed(() => status.value === 'ready' && figures.value.length === 0)

  return { status, figures, empty, reload: load }
}

/** "Hoa thiêng #01": the custom label when set, else the 1-based position padded to two digits. */
export function flowerNumber(flower: IntroFlower, index: number, format: (n: string) => string): string {
  const custom = flower.num?.trim()
  return custom ? custom : format(String(index + 1).padStart(2, '0'))
}

/** "1894–1967 • Mừng kính 4/2", skipping whichever half is missing. */
export function flowerMeta(flower: IntroFlower, feastLabel: (date: string) => string): string {
  return [flower.years?.trim() || null, flower.feast?.trim() ? feastLabel(flower.feast.trim()) : null].filter(Boolean).join(' • ')
}

/**
 * The "Đổi hoa" cycle from the mockup script (lines 1104-1117): opens on the first flower and each
 * click moves to `(index + 1) % length`. Deterministic, no random pick, no timer. `resetKey`
 * (the snapshot revision, or a preview token) sends it back to the first flower; a list that
 * shrinks under the current index wraps instead of showing nothing.
 */
export function useFlowerCycle(flowers: MaybeRefOrGetter<readonly IntroFlower[]>, resetKey?: MaybeRefOrGetter<unknown>) {
  const { t } = useI18n()
  const index = ref(0)
  const list = computed(() => toValue(flowers))

  watch(
    () => toValue(resetKey),
    () => {
      index.value = 0
    },
  )
  watch(
    () => list.value.length,
    (length) => {
      if (index.value >= length) index.value = 0
    },
  )

  const current = computed(() => list.value[index.value] ?? null)
  const canCycle = computed(() => list.value.length > 1)
  const meta = computed(() => (current.value ? flowerMeta(current.value, (date) => t('intro.flower.feast', { date })) : ''))
  const num = computed(() => (current.value ? flowerNumber(current.value, index.value, (n) => t('intro.flower.number', { n })) : ''))

  function next() {
    const length = list.value.length
    if (length < 2) return
    index.value = (index.value + 1) % length
  }

  return { index, current, canCycle, meta, num, next }
}
