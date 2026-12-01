<script setup lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { AlertTriangle, BookOpen, LoaderCircle, SearchX } from '@lucide/vue'
import type { ContentSearchHit, ContentSearchItem } from '@bookorbit/types'
import BookCoverImage from '@/features/book/components/BookCoverImage.vue'
import { useContentSearch } from '../composables/useContentSearch'
import { sanitizeContentSearchSnippet } from '../lib/snippet'

const props = defineProps<{
  query: string
}>()

const emit = defineEmits<{
  openHit: [item: ContentSearchItem, hit: ContentSearchHit]
}>()

const { t } = useI18n()
const search = useContentSearch(toRef(props, 'query'))

const showEmpty = computed(
  () => search.settled.value && !search.loading.value && !search.failed.value && search.results.value.length === 0 && props.query.trim().length >= 2,
)
const loadMoreLabel = computed(() =>
  search.loadingMore.value
    ? t('components.appHeader.loadingMore')
    : t('contentSearch.loadMore', { loaded: search.results.value.length, total: search.totalBooks.value }),
)

function snippetHtml(hit: ContentSearchHit): string {
  return sanitizeContentSearchSnippet(hit.snippet)
}

function formatLabel(format: string): string {
  return format.toUpperCase()
}

function handleOpenHit(item: ContentSearchItem, hit: ContentSearchHit) {
  emit('openHit', item, hit)
}

function handleLoadMore() {
  void search.loadMore()
}
</script>

<template>
  <div data-testid="content-search-results">
    <div v-if="search.degraded.value" class="mx-3 mt-2 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-2 text-xs text-foreground">
      {{ t('contentSearch.degraded') }}
    </div>
    <div v-if="search.totalIsCapped.value" class="mx-3 mt-2 rounded-md border border-border bg-muted/50 px-2.5 py-2 text-xs text-muted-foreground">
      {{ t('contentSearch.totalCapped') }}
    </div>

    <div
      v-if="search.loading.value && search.results.value.length === 0"
      class="flex items-center justify-center gap-2 p-4 text-[13px] text-muted-foreground"
    >
      <LoaderCircle :size="15" class="animate-spin" aria-hidden="true" />
      {{ t('components.appHeader.searching') }}
    </div>
    <div
      v-else-if="search.failed.value && search.results.value.length === 0"
      class="flex flex-col items-center gap-2 p-4 text-center text-[13px] text-muted-foreground"
    >
      <AlertTriangle :size="18" class="text-warning" aria-hidden="true" />
      {{ t('contentSearch.loadError') }}
    </div>
    <div v-else-if="showEmpty" class="flex flex-col items-center gap-2 p-4 text-center text-[13px] text-muted-foreground">
      <SearchX :size="18" aria-hidden="true" />
      {{ t('contentSearch.noResults') }}
    </div>

    <div v-if="search.results.value.length > 0" class="py-1">
      <article
        v-for="item in search.results.value"
        :key="`${item.bookId}-${item.bookFileId}`"
        class="border-b border-border/70 px-3 py-2.5 last:border-b-0"
      >
        <div class="flex items-start gap-3">
          <BookCoverImage :book-id="item.bookId" type="thumbnail" class="h-14 w-10 shrink-0 rounded bg-muted object-cover" :alt="item.title" />
          <div class="min-w-0 flex-1">
            <div class="flex min-w-0 items-center gap-2">
              <h3 class="min-w-0 flex-1 truncate text-[14px] font-medium text-foreground">{{ item.title }}</h3>
              <span class="shrink-0 rounded border border-border px-1 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
                {{ formatLabel(item.format) }}
              </span>
            </div>
            <p v-if="item.authors.length > 0" class="mt-0.5 truncate text-xs text-muted-foreground">{{ item.authors.join(', ') }}</p>
          </div>
        </div>

        <div class="mt-2 space-y-1.5">
          <button
            v-for="hit in item.hits"
            :key="hit.chunkId"
            type="button"
            class="block w-full rounded-md border border-transparent px-2 py-1.5 text-left text-[13px] leading-relaxed text-muted-foreground transition-colors hover:border-border hover:bg-accent/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            @click="handleOpenHit(item, hit)"
          >
            <BookOpen :size="12" class="mr-1.5 inline-block align-[-1px] text-primary" aria-hidden="true" />
            <!-- eslint-disable-next-line vue/no-v-html -- sanitized by sanitizeContentSearchSnippet, which only keeps mark tags -->
            <span class="content-search-snippet" v-html="snippetHtml(hit)" />
          </button>
        </div>
      </article>
    </div>

    <div v-if="search.results.value.length > 0" class="border-t border-border px-3 py-2 text-center text-[13px] text-muted-foreground">
      <button
        v-if="search.hasMore.value"
        type="button"
        class="font-medium text-primary transition-colors duration-150 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60"
        :disabled="search.loadingMore.value"
        @click="handleLoadMore"
      >
        {{ loadMoreLabel }}
      </button>
      <span v-else>{{ t('contentSearch.allLoaded', { count: search.totalBooks.value }) }}</span>
    </div>
  </div>
</template>

<style scoped>
:deep(.content-search-snippet mark) {
  border-radius: 0.125rem;
  background: var(--reader-search-hit);
  color: var(--foreground);
  padding-inline: 0.125rem;
}
</style>
