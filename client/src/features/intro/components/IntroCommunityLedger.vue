<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ExternalLink } from '@lucide/vue'
import type { IntroCommunityKind, IntroPageCommunitySummary } from '../api/introTypes'
import type { IntroCommunityFilter } from '../composables/useIntroPage'
import IntroSectionHeader from './IntroSectionHeader.vue'

/** Section 3, mockup lines 590-690: branch filter and a single ledger list of communities. */
const props = defineProps<{
  title: string
  subtitle: string
  communities: readonly IntroPageCommunitySummary[]
  counts: Record<IntroCommunityFilter, number>
  filter: IntroCommunityFilter
}>()

const emit = defineEmits<{
  'update:filter': [filter: IntroCommunityFilter]
  open: [id: string, trigger: HTMLElement]
}>()

const { t } = useI18n()

const KIND_LABEL_KEYS: Record<IntroCommunityKind, string> = {
  nu: 'intro.vietnam.kinds.nu',
  nam: 'intro.vietnam.kinds.nam',
  'dong-ba': 'intro.vietnam.kinds.dongBa',
}

const filters = computed(() => [
  { id: 'all' as const, label: t('intro.vietnam.all', { count: props.counts.all }) },
  ...(Object.keys(KIND_LABEL_KEYS) as IntroCommunityKind[]).map((kind) => ({ id: kind, label: t(KIND_LABEL_KEYS[kind]) })),
])

function open(id: string, event: Event) {
  emit('open', id, event.currentTarget as HTMLElement)
}
</script>

<template>
  <section id="viet-nam" class="intro-section flex flex-col gap-5" data-testid="intro-section-viet-nam">
    <IntroSectionHeader :number="3" :title="title" :subtitle="subtitle">
      <div class="flex flex-wrap items-center gap-1" role="group" :aria-label="t('intro.vietnam.filterLabel')">
        <button
          v-for="item in filters"
          :key="item.id"
          type="button"
          class="intro-filter intro-text-label-sm"
          :aria-pressed="filter === item.id"
          data-testid="intro-vietnam-filter"
          @click="emit('update:filter', item.id)"
        >
          {{ item.label }}
        </button>
      </div>
    </IntroSectionHeader>

    <div
      v-if="communities.length > 0"
      id="vn-communities-grid"
      class="folio-surface vn-ledger-list overflow-hidden rounded-xl border"
      data-testid="intro-community-list"
    >
      <button
        v-for="community in communities"
        :key="community.id"
        type="button"
        class="vn-ledger-card group flex w-full flex-wrap items-center justify-between gap-4 px-6 py-4 text-left"
        :data-community-id="community.id"
        data-testid="intro-community-card"
        @click="open(community.id, $event)"
      >
        <div class="flex min-w-0 items-center gap-6">
          <span class="gold-ink intro-text-label-sm w-20 shrink-0 font-semibold tabular-nums">{{ community.rowLabel }}</span>
          <div class="min-w-0">
            <div class="intro-font-headline intro-text-title-lg intro-on-surface intro-ledger-name">
              {{ community.name }}
            </div>
            <div class="intro-text-label-sm intro-on-surface-variant">
              {{ [community.tag, community.place].filter(Boolean).join(' • ') }}
            </div>
          </div>
        </div>
        <div class="intro-text-label-sm intro-text-primary flex items-center gap-1 font-semibold">
          <span>{{ t('intro.vietnam.details') }}</span>
          <ExternalLink class="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </div>
      </button>
    </div>
    <div
      v-else
      class="folio-surface intro-on-surface-variant flex flex-col items-center gap-2 rounded-xl border p-6 text-center"
      data-testid="intro-vietnam-empty"
    >
      <p class="intro-text-body-sm">{{ t('intro.vietnam.empty') }}</p>
      <button v-if="filter !== 'all'" type="button" class="intro-filter intro-text-label-sm" @click="emit('update:filter', 'all')">
        {{ t('intro.vietnam.all', { count: counts.all }) }}
      </button>
    </div>
  </section>
</template>
