<script setup lang="ts">
import { computed, ref, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookOpenText, ChevronRight, Heart, MapPin, ScrollText } from '@lucide/vue'
import '@/features/intro/intro.css'
import {
  INTRO_ANCHORS,
  INTRO_COMMUNITY_KIND_LABELS,
  INTRO_HERO,
  INTRO_HISTORY,
  INTRO_MILESTONES,
  INTRO_PAGE_TITLE,
  INTRO_SPIRITUALITY,
  INTRO_VIETNAM,
  type IntroCommunityKind,
  type IntroSectionId,
} from './data/introContent'
import { INTRO_ICONS } from './lib/intro-icons'
import IntroSectionHeader from './components/IntroSectionHeader.vue'
import IntroSaintsSection from './components/IntroSaintsSection.vue'
import IntroMediaSection from './components/IntroMediaSection.vue'

const { t } = useI18n()

type CommunityFilter = 'all' | IntroCommunityKind

const filter = ref<CommunityFilter>('all')
const filters = computed<{ id: CommunityFilter; label: string }[]>(() => [
  { id: 'all', label: t('intro.vietnam.all', { count: INTRO_VIETNAM.communities.length }) },
  ...(Object.keys(INTRO_COMMUNITY_KIND_LABELS) as IntroCommunityKind[]).map((kind) => ({ id: kind, label: INTRO_COMMUNITY_KIND_LABELS[kind] })),
])
const communities = computed(() =>
  filter.value === 'all' ? INTRO_VIETNAM.communities : INTRO_VIETNAM.communities.filter((community) => community.kind === filter.value),
)

const COMMUNITY_ICONS: Record<IntroCommunityKind, Component> = {
  nu: INTRO_ICONS.church,
  nam: BookOpenText,
  'dong-ba': INTRO_ICONS.laity,
}

function scrollToSection(id: IntroSectionId) {
  const target = document.getElementById(id)
  if (!target) return
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  target.scrollIntoView?.({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
}
</script>

<template>
  <div class="intro-page mx-auto max-w-[90rem] space-y-10 pb-12 pt-2 sm:pr-2" data-testid="intro-page">
    <!-- Breadcrumb + section pills -->
    <div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <nav :aria-label="t('intro.breadcrumb')" class="flex min-w-0 items-center gap-1.5 text-sm">
        <RouterLink :to="{ name: 'dashboard' }" class="shrink-0 text-muted-foreground hover:text-foreground">{{
          t('intro.breadcrumbHome')
        }}</RouterLink>
        <ChevronRight class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="truncate font-semibold text-foreground" aria-current="page">{{ INTRO_PAGE_TITLE }}</span>
      </nav>
      <nav :aria-label="t('intro.sectionNav')" class="-mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:pb-0">
        <ul class="flex w-max gap-2">
          <li v-for="anchor in INTRO_ANCHORS" :key="anchor.id">
            <a :href="`#${anchor.id}`" class="intro-pill" data-testid="intro-anchor" @click.prevent="scrollToSection(anchor.id)">{{
              anchor.label
            }}</a>
          </li>
        </ul>
      </nav>
    </div>

    <!-- Hero -->
    <section class="intro-hero relative overflow-hidden rounded-2xl px-5 py-8 text-white shadow-lg sm:px-8 sm:py-10" data-testid="intro-hero">
      <span class="inline-block rounded-full border border-(--intro-gold) bg-black/15 px-3 py-1 text-xs font-medium text-[#f8e1c4]">{{
        INTRO_HERO.badge
      }}</span>
      <h1 class="mt-4 max-w-3xl font-serif text-3xl font-bold leading-tight sm:text-4xl">{{ INTRO_HERO.title }}</h1>
      <p class="mt-3 max-w-3xl text-base leading-relaxed text-[#f8e9d6] sm:text-lg">
        {{ INTRO_HERO.quote }} <em class="text-[#f3dcc0]">({{ INTRO_HERO.quoteSource }})</em> — {{ INTRO_HERO.summary }}
      </p>
      <div class="mt-6 flex flex-wrap gap-3" role="group" :aria-label="t('intro.heroActions')">
        <button type="button" class="intro-hero-primary" data-testid="intro-hero-primary" @click="scrollToSection(INTRO_HERO.primaryAction.target)">
          <ScrollText class="size-4" aria-hidden="true" />
          {{ INTRO_HERO.primaryAction.label }}
        </button>
        <button
          type="button"
          class="intro-hero-secondary"
          data-testid="intro-hero-secondary"
          @click="scrollToSection(INTRO_HERO.secondaryAction.target)"
        >
          <MapPin class="size-4" aria-hidden="true" />
          {{ INTRO_HERO.secondaryAction.label }}
        </button>
      </div>
    </section>

    <!-- Milestones -->
    <ul class="grid gap-3 sm:grid-cols-3" :aria-label="t('intro.milestones')">
      <li v-for="milestone in INTRO_MILESTONES" :key="milestone.year" class="intro-card flex items-center gap-4 p-4" data-testid="intro-milestone">
        <span class="intro-icon-tile size-12"><component :is="INTRO_ICONS[milestone.icon]" class="size-5" aria-hidden="true" /></span>
        <div class="min-w-0">
          <p class="font-serif text-2xl font-bold text-foreground">{{ milestone.year }}</p>
          <p class="text-sm leading-snug text-muted-foreground">{{ milestone.text }}</p>
        </div>
      </li>
    </ul>

    <!-- 1. History -->
    <section id="lich-su" class="scroll-mt-24" data-testid="intro-section-lich-su">
      <IntroSectionHeader :number="1" :title="INTRO_HISTORY.title" :subtitle="INTRO_HISTORY.subtitle" :icon="ScrollText" />
      <ol class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <li v-for="period in INTRO_HISTORY.periods" :key="period.period" class="intro-card flex flex-col p-4" data-testid="intro-history-card">
          <div class="flex items-center justify-between gap-2">
            <span class="intro-chip">{{ period.period }}</span>
            <component :is="INTRO_ICONS[period.icon]" class="size-4 text-(--intro-accent)" aria-hidden="true" />
          </div>
          <h3 class="mt-3 font-serif text-xl font-semibold leading-snug text-foreground">{{ period.title }}</h3>
          <p class="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">{{ period.body }}</p>
          <p class="mt-4 border-t border-border pt-2 text-xs text-(--intro-accent)">{{ period.footnote }}</p>
        </li>
      </ol>
    </section>

    <!-- 2. Spirituality -->
    <section id="linh-dao" class="scroll-mt-24" data-testid="intro-section-linh-dao">
      <IntroSectionHeader :number="2" :title="INTRO_SPIRITUALITY.title" :subtitle="INTRO_SPIRITUALITY.subtitle" :icon="Heart" />
      <ul class="grid gap-3 md:grid-cols-3">
        <li v-for="pillar in INTRO_SPIRITUALITY.pillars" :key="pillar.title" class="intro-card p-5" data-testid="intro-pillar-card">
          <span class="intro-icon-tile size-10"><component :is="INTRO_ICONS[pillar.icon]" class="size-4" aria-hidden="true" /></span>
          <h3 class="mt-4 font-serif text-xl font-semibold text-foreground">{{ pillar.title }}</h3>
          <p class="mt-2 text-sm leading-relaxed text-muted-foreground">{{ pillar.body }}</p>
        </li>
      </ul>
    </section>

    <!-- 3. Vietnam -->
    <section id="viet-nam" class="scroll-mt-24" data-testid="intro-section-viet-nam">
      <IntroSectionHeader :number="3" :title="INTRO_VIETNAM.title" :subtitle="INTRO_VIETNAM.subtitle" :icon="MapPin">
        <div role="tablist" :aria-label="t('intro.vietnam.filterLabel')" class="flex flex-wrap gap-2">
          <button
            v-for="item in filters"
            :key="item.id"
            type="button"
            role="tab"
            :aria-selected="filter === item.id"
            class="intro-pill"
            :data-active="filter === item.id || undefined"
            data-testid="intro-vietnam-filter"
            @click="filter = item.id"
          >
            {{ item.label }}
          </button>
        </div>
      </IntroSectionHeader>
      <ul v-if="communities.length > 0" class="grid gap-3 md:grid-cols-2 xl:grid-cols-3" role="tabpanel">
        <li v-for="community in communities" :key="community.id" class="intro-card flex flex-col p-4" data-testid="intro-community-card">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-semibold text-(--intro-accent)">{{ community.tag }}</span>
            <component :is="COMMUNITY_ICONS[community.kind]" class="size-4 shrink-0 text-(--intro-accent)" aria-hidden="true" />
          </div>
          <h3 class="mt-1.5 font-serif text-xl font-semibold leading-snug text-foreground">{{ community.name }}</h3>
          <p class="mt-1.5 flex-1 text-sm leading-relaxed text-muted-foreground">{{ community.body }}</p>
          <p class="mt-3 flex items-center gap-1.5 border-t border-border pt-2 text-xs text-muted-foreground">
            <MapPin class="size-3 shrink-0" aria-hidden="true" />
            {{ community.place }}
          </p>
        </li>
      </ul>
      <p v-else class="intro-card p-6 text-center text-sm text-muted-foreground">{{ t('intro.vietnam.empty') }}</p>
    </section>

    <!-- 4. Saints -->
    <IntroSaintsSection />

    <!-- 5. Pictures + Hoa thiêng liêng -->
    <IntroMediaSection />
  </div>
</template>
