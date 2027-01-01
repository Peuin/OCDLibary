<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ number: number; title: string; subtitle?: string | null }>()

/** The component owns the "n." prefix, so a title saved with one does not end up numbered twice. */
const heading = computed(() => `${props.number}. ${props.title.replace(/^\s*\d+\.\s*/, '')}`)
</script>

<template>
  <div class="folio-rule intro-section-header flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b">
    <div class="min-w-0">
      <h2 class="intro-font-headline intro-text-headline-sm intro-on-surface" tabindex="-1" data-intro-heading>{{ heading }}</h2>
      <p v-if="subtitle" class="intro-font-body intro-text-body-sm intro-on-surface-variant mt-1 text-pretty">{{ subtitle }}</p>
    </div>
    <slot />
  </div>
</template>
