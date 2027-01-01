import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { fetchIntro, fetchIntroCommunity, IntroApiError, isAbortError } from '../api/introApi'
import type { IntroCommunityKind, IntroPageCommunity, IntroReadSections, IntroReadSnapshot } from '../api/introTypes'

/** The five anchors of the read page, numbered once and for all (I-V) even when one is hidden. */
export const INTRO_ANCHORS = [
  { id: 'lich-su', section: 'history', numeral: 'I', labelKey: 'intro.anchors.history' },
  { id: 'linh-dao', section: 'spirituality', numeral: 'II', labelKey: 'intro.anchors.spirituality' },
  { id: 'viet-nam', section: 'vietnam', numeral: 'III', labelKey: 'intro.anchors.vietnam' },
  { id: 'cac-thanh-tieu-bieu', section: 'saints', numeral: 'IV', labelKey: 'intro.anchors.saints' },
  { id: 'hoa-thieng', section: 'media', numeral: 'V', labelKey: 'intro.anchors.media' },
] as const

export type IntroAnchorId = (typeof INTRO_ANCHORS)[number]['id']
export type IntroCommunityFilter = 'all' | IntroCommunityKind

/** Links shared before the redesign keep working. */
export const INTRO_ANCHOR_ALIASES: Readonly<Record<string, IntroAnchorId>> = {
  'cac-thanh': 'cac-thanh-tieu-bieu',
  'hinh-anh': 'hoa-thieng',
}

export const INTRO_COMMUNITY_KINDS: readonly IntroCommunityKind[] = ['nu', 'nam', 'dong-ba']

/** `#hinh-anh`, `hinh-anh` or `hoa-thieng` → `hoa-thieng`; anything unknown → null. */
export function resolveIntroAnchor(hashOrId: string | null | undefined): IntroAnchorId | null {
  const id = decodeURIComponent((hashOrId ?? '').replace(/^#/, '')).trim()
  if (!id) return null
  if (INTRO_ANCHOR_ALIASES[id]) return INTRO_ANCHOR_ALIASES[id]
  return INTRO_ANCHORS.some((anchor) => anchor.id === id) ? (id as IntroAnchorId) : null
}

/** Whether a section of the reader snapshot has anything to show. */
export function isIntroSectionShown(sections: IntroReadSections | undefined, key: (typeof INTRO_ANCHORS)[number]['section']): boolean {
  if (!sections) return false
  if (key === 'media') {
    const media = sections.media
    if (!media?.visible) return false
    // The gallery mirrors Settings → Hình ảnh, so it counts even with no saved `media.gallery` rows.
    return media.galleryEnabled || (media.flowerEnabled && media.flowers.length > 0)
  }
  return sections[key]?.visible === true
}

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

// The reader snapshot is cached for the session so coming back to the page paints at once and then
// refreshes. It is dropped on logout (see resetIntroPage) and never shared with the admin snapshot.
const snapshot = shallowRef<IntroReadSnapshot | null>(null)
const status = ref<LoadStatus>('idle')
const errorMessage = ref<string | null>(null)
let pageController: AbortController | null = null

/** Drops the cached snapshot and cancels requests. Called when the session ends. */
export function resetIntroPage(): void {
  pageController?.abort()
  pageController = null
  snapshot.value = null
  status.value = 'idle'
  errorMessage.value = null
}

function messageFor(reason: unknown, fallback: string): string {
  return reason instanceof IntroApiError ? reason.message : fallback
}

/**
 * State of the `/gioi-thieu` read page: loading with retry, which sections and anchors show, the
 * hash, the community filter and the community pop-up. The pop-up request runs under its own
 * AbortController: opening another community or closing the dialog cancels it, and a late answer
 * for a community no longer selected is ignored.
 */
export function useIntroPage() {
  const { t } = useI18n()
  const route = useRoute()
  const router = useRouter()

  async function load(): Promise<void> {
    pageController?.abort()
    const controller = new AbortController()
    pageController = controller
    if (!snapshot.value) status.value = 'loading'
    errorMessage.value = null
    try {
      const data = await fetchIntro(controller.signal)
      if (controller !== pageController) return
      snapshot.value = data
      status.value = 'ready'
    } catch (reason) {
      if (isAbortError(reason) || controller !== pageController) return
      errorMessage.value = messageFor(reason, t('intro.errors.loadFailed'))
      // A failed refresh keeps the copy already on screen; hidden sections are never re-enabled.
      status.value = snapshot.value ? 'ready' : 'error'
    } finally {
      if (controller === pageController) pageController = null
    }
  }

  const sections = computed<IntroReadSections>(() => snapshot.value?.sections ?? {})
  const revision = computed(() => snapshot.value?.revision ?? null)

  const anchors = computed(() => INTRO_ANCHORS.filter((anchor) => isIntroSectionShown(sections.value, anchor.section)))
  const visibleAnchorIds = computed(() => new Set<string>(anchors.value.map((anchor) => anchor.id)))

  /** Hero buttons point at an anchor; one whose target is hidden is not rendered. */
  function actionTarget(target: string | undefined): IntroAnchorId | null {
    const id = resolveIntroAnchor(target)
    return id && visibleAnchorIds.value.has(id) ? id : null
  }

  // ── Scrolling and the hash ────────────────────────────────────────────────

  function scrollToAnchor(target: string, options: { updateHash?: boolean; focus?: boolean; smooth?: boolean } = {}): boolean {
    const id = resolveIntroAnchor(target)
    if (!id || !visibleAnchorIds.value.has(id)) return false
    const element = document.getElementById(id)
    if (!element) return false
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    element.scrollIntoView?.({ behavior: options.smooth === false || reduceMotion ? 'auto' : 'smooth', block: 'start' })
    if (options.focus !== false) {
      const heading = element.querySelector<HTMLElement>('[data-intro-heading]')
      heading?.focus({ preventScroll: true })
    }
    if (options.updateHash !== false && route.hash !== `#${id}`) {
      void router.replace({ hash: `#${id}` })
    }
    return true
  }

  /** On first paint: follow the hash, rewriting an old alias to its new id. */
  async function followHash(): Promise<void> {
    if (!route.hash) return
    const id = resolveIntroAnchor(route.hash)
    if (!id) return
    await nextTick()
    scrollToAnchor(id, { smooth: false, focus: false, updateHash: route.hash !== `#${id}` })
  }

  // ── Community filter ──────────────────────────────────────────────────────

  const filter = ref<IntroCommunityFilter>('all')
  const communities = computed(() => sections.value.vietnam?.items ?? [])
  const filterCounts = computed(() => {
    const counts: Record<IntroCommunityFilter, number> = { all: communities.value.length, nu: 0, nam: 0, 'dong-ba': 0 }
    for (const community of communities.value) counts[community.kind] += 1
    return counts
  })
  const filteredCommunities = computed(() =>
    filter.value === 'all' ? communities.value : communities.value.filter((community) => community.kind === filter.value),
  )

  function setFilter(next: IntroCommunityFilter) {
    filter.value = next
  }

  // ── Community pop-up ──────────────────────────────────────────────────────

  const selectedCommunityId = ref<string | null>(null)
  const communityDetail = shallowRef<IntroPageCommunity | null>(null)
  const communityStatus = ref<LoadStatus>('idle')
  const communityError = ref<string | null>(null)
  let communityController: AbortController | null = null

  const selectedSummary = computed(() => communities.value.find((community) => community.id === selectedCommunityId.value) ?? null)

  function closeCommunity() {
    communityController?.abort()
    communityController = null
    selectedCommunityId.value = null
    communityDetail.value = null
    communityStatus.value = 'idle'
    communityError.value = null
  }

  async function openCommunity(id: string): Promise<void> {
    communityController?.abort()
    const controller = new AbortController()
    communityController = controller
    selectedCommunityId.value = id
    communityDetail.value = null
    communityStatus.value = 'loading'
    communityError.value = null

    try {
      const response = await fetchIntroCommunity(id, controller.signal)
      if (controller !== communityController || selectedCommunityId.value !== id || response.item.id !== id) return
      communityDetail.value = response.item
      communityStatus.value = 'ready'
      if (revision.value !== null && response.revision !== revision.value) await reloadAfterChange(id)
    } catch (reason) {
      if (isAbortError(reason) || controller !== communityController) return
      communityStatus.value = 'error'
      communityError.value = messageFor(reason, t('intro.errors.communityFailed'))
      // Gone or hidden since the page loaded: refresh the list and close if the row disappeared.
      if (reason instanceof IntroApiError && reason.status === 404) await reloadAfterChange(id)
    } finally {
      if (controller === communityController) communityController = null
    }
  }

  async function reloadAfterChange(id: string) {
    await load()
    if (selectedCommunityId.value === id && !communities.value.some((community) => community.id === id)) closeCommunity()
  }

  // A newer snapshot may have reordered or removed communities; keep the filter meaningful.
  watch(communities, (list) => {
    if (filter.value !== 'all' && !list.some((community) => community.kind === filter.value)) filter.value = 'all'
  })

  onBeforeUnmount(() => {
    communityController?.abort()
    communityController = null
    pageController?.abort()
    pageController = null
  })

  return {
    snapshot,
    sections,
    revision,
    status,
    errorMessage,
    load,
    retry: load,
    anchors,
    actionTarget,
    scrollToAnchor,
    followHash,
    filter,
    filterCounts,
    communities,
    filteredCommunities,
    setFilter,
    selectedCommunityId,
    selectedSummary,
    communityDetail,
    communityStatus,
    communityError,
    openCommunity,
    closeCommunity,
  }
}
