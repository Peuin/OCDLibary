<script setup lang="ts">
import ReaderSearchPanelContent from './ReaderSearchPanelContent.vue'
import type { SearchResult } from '../composables/useSearch'

withDefaults(
  defineProps<{
    results: SearchResult[]
    isSearching: boolean
    initialQuery?: string
    navigationLocked?: boolean
  }>(),
  { navigationLocked: false },
)

const emit = defineEmits<{
  search: [query: string]
  clear: []
  navigate: [cfi: string]
  close: []
}>()

function handleSearch(query: string) {
  emit('search', query)
}

function handleClear() {
  emit('clear')
}

function handleNavigate(cfi: string) {
  emit('navigate', cfi)
}

function handleClose() {
  emit('close')
}
</script>

<template>
  <aside
    data-testid="epub-search-dock"
    class="absolute inset-y-0 left-0 z-50 flex w-[var(--epub-search-width)] flex-col overflow-hidden border-r border-border bg-card text-card-foreground"
  >
    <ReaderSearchPanelContent
      :results="results"
      :is-searching="isSearching"
      :initial-query="initialQuery"
      :navigation-locked="navigationLocked"
      @search="handleSearch"
      @clear="handleClear"
      @navigate="handleNavigate"
      @close="handleClose"
    />
  </aside>
</template>
