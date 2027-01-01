<script setup lang="ts">
import type { IntroSpiritualitySection } from '../api/introTypes'
import IntroSectionHeader from './IntroSectionHeader.vue'

/** Section 2, mockup lines 544-588: cloister arches numbered in order. */
defineProps<{ section: IntroSpiritualitySection }>()

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']

function numeral(index: number): string {
  return NUMERALS[index] ?? String(index + 1)
}
</script>

<template>
  <section id="linh-dao" class="intro-section flex flex-col gap-5" data-testid="intro-section-linh-dao">
    <IntroSectionHeader :number="2" :title="section.title" :subtitle="section.subtitle" />

    <div class="grid grid-cols-1 items-stretch gap-6 pt-1 lg:grid-cols-3">
      <article v-for="(pillar, index) in section.pillars" :key="pillar.id" class="pillar-arch-card" data-testid="intro-pillar-card">
        <div class="flex flex-col items-center gap-2">
          <div class="roman-numeral intro-text-headline-md">{{ numeral(index) }}</div>
          <div class="gold-rule w-10 border-t" aria-hidden="true"></div>
          <h3 class="intro-font-headline intro-text-title-lg intro-on-surface">{{ pillar.title }}</h3>
          <p class="intro-text-body-sm intro-on-surface-variant intro-leading-relaxed intro-pre-line text-pretty">{{ pillar.body }}</p>
        </div>
        <div v-if="pillar.footnote" class="pillar-plinth">{{ pillar.footnote }}</div>
      </article>
    </div>
  </section>
</template>
