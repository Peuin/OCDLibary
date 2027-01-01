<script setup lang="ts">
import { computed } from 'vue'
import { ArrowRight } from '@lucide/vue'
import type { IntroHistorySection } from '../api/introTypes'
import { safeHttpsUrl } from '../lib/intro-url'
import IntroSectionHeader from './IntroSectionHeader.vue'

/** Section 1, mockup lines 456-542: four scroll cards, more wrap onto new rows. */
const props = defineProps<{ section: IntroHistorySection }>()

const actionUrl = computed(() => (props.section.action ? safeHttpsUrl(props.section.action.url) : null))
</script>

<template>
  <section id="lich-su" class="intro-section flex flex-col gap-5" data-testid="intro-section-lich-su">
    <IntroSectionHeader :number="1" :title="section.title" :subtitle="section.subtitle">
      <a
        v-if="section.action && actionUrl"
        :href="actionUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="intro-link intro-text-body-sm flex items-center gap-1 font-semibold"
        data-testid="intro-history-action"
      >
        <span>{{ section.action.label }}</span>
        <ArrowRight class="size-4" aria-hidden="true" />
      </a>
    </IntroSectionHeader>

    <div class="grid grid-cols-1 items-stretch gap-6 pt-1 md:grid-cols-2 lg:grid-cols-4">
      <article v-for="period in section.periods" :key="period.id" class="parchment-scroll" data-testid="intro-history-card">
        <div class="scroll-rod" aria-hidden="true"></div>
        <div class="parchment-sheet">
          <div class="flex flex-col gap-2">
            <div class="folio-rule flex items-center justify-between border-b pb-1">
              <span class="gold-ink intro-text-label-sm font-semibold tabular-nums">{{ period.period }}</span>
              <span class="timeline-node-dot shrink-0" aria-hidden="true"></span>
            </div>
            <h3 class="intro-font-headline intro-text-title-lg intro-on-surface">{{ period.title }}</h3>
            <p class="intro-text-body-sm intro-on-surface-variant intro-pre-line text-pretty">{{ period.body }}</p>
          </div>
          <div v-if="period.footnote" class="folio-rule intro-text-label-sm intro-text-primary border-t pt-2 italic">{{ period.footnote }}</div>
        </div>
        <div class="scroll-rod" aria-hidden="true"></div>
      </article>
    </div>
  </section>
</template>
