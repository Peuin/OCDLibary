<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronRight, Pencil, RotateCw } from '@lucide/vue'
import '@/features/intro/intro.css'
import { useAuth } from '@/features/auth/composables/useAuth'
import { useIntroPage } from './composables/useIntroPage'
import { canManageIntro } from './lib/intro-access'
import { ensureIntroFonts } from './lib/intro-fonts'
import CommunityDialog from './components/CommunityDialog.vue'
import IntroCommunityLedger from './components/IntroCommunityLedger.vue'
import IntroHero from './components/IntroHero.vue'
import IntroHistory from './components/IntroHistory.vue'
import IntroMediaSection from './components/IntroMediaSection.vue'
import IntroPillars from './components/IntroPillars.vue'
import IntroSaintsSection from './components/IntroSaintsSection.vue'

const { t } = useI18n()
const { user } = useAuth()
const page = useIntroPage()
const {
  sections,
  revision,
  status,
  errorMessage,
  anchors,
  filter,
  filterCounts,
  filteredCommunities,
  selectedCommunityId,
  selectedSummary,
  communityDetail,
  communityStatus,
  communityError,
} = page

const canEdit = computed(() => canManageIntro(user.value))
const pageTitle = computed(() => sections.value.banner?.pageTitle || t('intro.title'))
const primaryTarget = computed(() => page.actionTarget(sections.value.banner?.primaryAction.target))
const secondaryTarget = computed(() => page.actionTarget(sections.value.banner?.secondaryAction.target))

const returnFocus = ref<HTMLElement | null>(null)

function openCommunity(id: string, trigger: HTMLElement) {
  returnFocus.value = trigger
  void page.openCommunity(id)
}

function retryCommunity() {
  if (selectedCommunityId.value) void page.openCommunity(selectedCommunityId.value)
}

function navigate(target: string) {
  page.scrollToAnchor(target)
}

let followedHash = false
watch(
  status,
  (value) => {
    if (value !== 'ready' || followedHash) return
    followedHash = true
    void page.followHash()
  },
  { flush: 'post' },
)

onMounted(() => {
  ensureIntroFonts()
  void page.load()
})
</script>

<template>
  <div class="intro-page mx-auto flex w-full max-w-[1240px] flex-col gap-10 py-6 sm:gap-12 lg:gap-14 lg:px-8" data-testid="intro-page">
    <!-- Chapter bar: breadcrumb, anchors I-V, edit button -->
    <div class="folio-rule flex flex-wrap items-center justify-between gap-4 border-b pb-2">
      <nav :aria-label="t('intro.breadcrumb')" class="intro-text-label-sm intro-on-surface-variant flex min-w-0 items-center gap-1">
        <RouterLink :to="{ name: 'dashboard' }" class="shrink-0 transition-colors hover:text-(--intro-primary)">{{
          t('intro.breadcrumbHome')
        }}</RouterLink>
        <ChevronRight class="size-3.5 shrink-0" aria-hidden="true" />
        <span class="intro-on-surface font-semibold" aria-current="page">{{ pageTitle }}</span>
      </nav>
      <div class="flex flex-wrap items-center gap-x-6 gap-y-2">
        <nav v-if="anchors.length > 0" :aria-label="t('intro.sectionNav')" class="intro-text-label-sm intro-on-surface-variant">
          <ul class="flex flex-wrap items-center gap-x-6 gap-y-1">
            <li v-for="anchor in anchors" :key="anchor.id">
              <a
                :href="`#${anchor.id}`"
                class="inline-flex min-h-8 items-center transition-colors hover:text-(--intro-primary)"
                data-testid="intro-anchor"
                @click.prevent="navigate(anchor.id)"
                >{{ anchor.numeral }}. {{ t(anchor.labelKey) }}</a
              >
            </li>
          </ul>
        </nav>
        <RouterLink v-if="canEdit" :to="{ name: 'intro-edit' }" class="intro-edit-link intro-text-label-sm" data-testid="intro-edit-link">
          <Pencil class="size-3.5" aria-hidden="true" />
          {{ t('intro.edit') }}
        </RouterLink>
      </div>
    </div>

    <div
      v-if="status === 'loading' || status === 'idle'"
      class="flex flex-col gap-8"
      role="status"
      :aria-label="t('intro.loading')"
      data-testid="intro-loading"
    >
      <div class="folio-surface h-72 animate-pulse rounded-xl border"></div>
      <div class="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
        <div v-for="n in 4" :key="n" class="folio-surface h-48 animate-pulse rounded-xl border"></div>
      </div>
    </div>

    <div
      v-else-if="status === 'error'"
      class="folio-surface flex flex-col items-center gap-4 rounded-xl border p-8 text-center"
      role="alert"
      data-testid="intro-error"
    >
      <p class="intro-text-body-md intro-on-surface">{{ errorMessage ?? t('intro.errors.loadFailed') }}</p>
      <button type="button" class="intro-btn-primary intro-text-body-sm" data-testid="intro-retry" @click="page.retry()">
        <RotateCw class="size-4" aria-hidden="true" />
        {{ t('intro.retry') }}
      </button>
    </div>

    <template v-else>
      <IntroHero
        v-if="sections.banner?.visible"
        :banner="sections.banner"
        :primary-target="primaryTarget"
        :secondary-target="secondaryTarget"
        @navigate="navigate"
      />
      <IntroHistory v-if="sections.history?.visible" :section="sections.history" />
      <IntroPillars v-if="sections.spirituality?.visible" :section="sections.spirituality" />
      <IntroCommunityLedger
        v-if="sections.vietnam?.visible"
        v-model:filter="filter"
        :title="sections.vietnam.title"
        :subtitle="sections.vietnam.subtitle"
        :communities="filteredCommunities"
        :counts="filterCounts"
        @open="openCommunity"
      />
      <IntroSaintsSection v-if="sections.saints?.visible" :section="sections.saints" />
      <IntroMediaSection v-if="sections.media" :media="sections.media" :reset-key="revision" />
    </template>

    <CommunityDialog
      :open="selectedCommunityId !== null"
      :summary="selectedSummary"
      :detail="communityDetail"
      :status="communityStatus"
      :error="communityError"
      :return-focus="returnFocus"
      @close="page.closeCommunity()"
      @retry="retryCommunity"
    />
  </div>
</template>
