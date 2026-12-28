<script setup lang="ts">
import type { Component } from 'vue'

defineProps<{ number: number; title: string; subtitle: string; icon: Component }>()
</script>

<template>
  <div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
    <div class="flex min-w-0 items-start gap-3">
      <component :is="icon" class="mt-1.5 size-5 shrink-0 text-(--intro-accent)" aria-hidden="true" />
      <div class="min-w-0">
        <h2 class="font-serif text-xl font-semibold leading-tight text-foreground sm:text-2xl">{{ number }}. {{ title }}</h2>
        <p class="mt-1 text-sm text-muted-foreground">{{ subtitle }}</p>
      </div>
    </div>
    <div v-if="$slots.default" class="flex shrink-0 flex-wrap gap-2">
      <slot />
    </div>
  </div>
</template>
