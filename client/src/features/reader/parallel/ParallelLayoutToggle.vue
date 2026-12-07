<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Columns2, Rows3, SquareStack } from '@lucide/vue'
import type { ParallelLayout } from './api/translation.api'

const props = defineProps<{
  modelValue: ParallelLayout
  isDesktop: boolean
  pagedSource?: boolean
}>()

const emit = defineEmits<{ 'update:modelValue': [layout: ParallelLayout] }>()

const { t } = useI18n()

const options = computed(() =>
  [
    { value: 'split' as const, icon: Columns2, label: t('reader.parallel.layout.split') },
    { value: 'tabs' as const, icon: SquareStack, label: t('reader.parallel.layout.tabs') },
    { value: 'interleaved' as const, icon: Rows3, label: t('reader.parallel.layout.interleaved') },
  ].filter((option) => !props.pagedSource || option.value !== 'interleaved'),
)

const showSplitFallbackHint = computed(() => !props.isDesktop && props.modelValue === 'split')

function select(layout: ParallelLayout) {
  if (layout !== props.modelValue) emit('update:modelValue', layout)
}
</script>

<template>
  <div class="space-y-1.5">
    <p class="text-xs font-medium text-muted-foreground">{{ t('reader.parallel.layout.label') }}</p>
    <div
      role="radiogroup"
      :aria-label="t('reader.parallel.layout.label')"
      class="grid gap-1 rounded-lg bg-muted p-1"
      :class="pagedSource ? 'grid-cols-2' : 'grid-cols-3'"
    >
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        role="radio"
        :aria-checked="modelValue === option.value"
        class="flex flex-col items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        :class="modelValue === option.value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'"
        @click="select(option.value)"
      >
        <component :is="option.icon" class="size-4" aria-hidden="true" />
        {{ option.label }}
      </button>
    </div>
    <p v-if="showSplitFallbackHint" class="text-[11px] text-muted-foreground">{{ t('reader.parallel.layout.splitOnMobile') }}</p>
  </div>
</template>
