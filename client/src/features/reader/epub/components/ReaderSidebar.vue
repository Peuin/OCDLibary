<script setup lang="ts">
import { computed, nextTick, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Bookmark, BookOpen, Highlighter, Pin, PinOff, Search, X } from '@lucide/vue'
import type { TocItem } from '../composables/useToc'
import type { Bookmark as BookmarkType } from '../composables/useBookmarks'
import type { Annotation } from '../composables/useAnnotations'
import type { SearchResult } from '../composables/useSearch'
import { EPUB_SIDEBAR_TABS, type EpubSidebarLayout, type EpubSidebarTab } from '../utils'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import ReaderBottomSheet, { type ReaderSheetSnap } from '../../shared/components/ReaderBottomSheet.vue'
import ReaderSidebarPanes from './ReaderSidebarPanes.vue'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    open?: boolean
    layout?: EpubSidebarLayout
    activeTab?: EpubSidebarTab
    chapters: TocItem[]
    bookmarks: BookmarkType[]
    annotations: Annotation[]
    currentCfi: string | null
    locationMetaByCfi: Record<string, { chapterTitle: string | null; percentage: number | null }>
    activeHref: string
    expandedHrefs: Set<string>
    pinned?: boolean
    navigationLocked?: boolean
    searchResults?: SearchResult[]
    isSearching?: boolean
    searchQuery?: string
  }>(),
  {
    open: false,
    layout: 'dock',
    activeTab: 'chapters',
    pinned: false,
    navigationLocked: false,
    searchResults: () => [],
    isSearching: false,
    searchQuery: '',
  },
)

const emit = defineEmits<{
  close: []
  'update:activeTab': [tab: EpubSidebarTab]
  togglePinned: []
  navigateChapter: [href: string]
  navigateBookmark: [cfi: string]
  navigateAnnotation: [cfi: string]
  navigateAnnotationChapter: [chapterIndex: number]
  deleteBookmark: [id: number]
  deleteAnnotation: [id: number]
  toggleExpand: [href: string]
  search: [query: string]
  clearSearch: []
  navigateSearch: [cfi: string]
}>()

const sidebarId = `epub-sidebar-${useId()}`
const railEl = ref<HTMLElement | null>(null)
const sheetTabListEl = ref<HTMLElement | null>(null)
const sheetSnap = ref<ReaderSheetSnap>('peek')

const tabOptions = computed(
  () =>
    [
      { id: 'chapters', icon: BookOpen, label: t('reader.sidebar.tabs.toc'), shortLabel: t('reader.sidebar.tabs.tocShort') },
      { id: 'bookmarks', icon: Bookmark, label: t('reader.sidebar.tabs.bookmarks'), shortLabel: t('reader.sidebar.tabs.marksShort') },
      { id: 'search', icon: Search, label: t('common.search'), shortLabel: t('common.search') },
      { id: 'highlights', icon: Highlighter, label: t('reader.sidebar.tabs.highlights'), shortLabel: t('reader.sidebar.tabs.notesShort') },
    ] as const,
)

const tabIds = computed(() => Object.fromEntries(EPUB_SIDEBAR_TABS.map((tab) => [tab, `${sidebarId}-tab-${tab}`])) as Record<EpubSidebarTab, string>)
const panelIds = computed(
  () => Object.fromEntries(EPUB_SIDEBAR_TABS.map((tab) => [tab, `${sidebarId}-panel-${tab}`])) as Record<EpubSidebarTab, string>,
)

const activeTabLabel = computed(() => tabOptions.value.find((tab) => tab.id === props.activeTab)?.label ?? '')

const panelCount = computed(() => {
  if (props.activeTab === 'bookmarks') return props.bookmarks.length > 0 ? String(props.bookmarks.length) : ''
  if (props.activeTab === 'highlights') return props.annotations.length > 0 ? String(props.annotations.length) : ''
  return ''
})

const pinLabel = computed(() => (props.pinned ? t('reader.sidebar.unpin') : t('reader.sidebar.pin')))

function selectTab(tab: EpubSidebarTab) {
  emit('update:activeTab', tab)
}

function closeSidebar() {
  emit('close')
}

function togglePinned() {
  emit('togglePinned')
}

function handleSheetOpen(open: boolean) {
  if (!open) emit('close')
}

function handleSheetSnap(snap: ReaderSheetSnap) {
  sheetSnap.value = snap
}

function moveTabFocus(next: number, container: HTMLElement | null) {
  const nextTab = EPUB_SIDEBAR_TABS[next]
  if (!nextTab) return
  selectTab(nextTab)
  void nextTick(() => container?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus())
}

function handleTabListKeydown(event: KeyboardEvent, container: HTMLElement | null) {
  const current = EPUB_SIDEBAR_TABS.indexOf(props.activeTab)
  let next: number
  if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (current + 1) % EPUB_SIDEBAR_TABS.length
  else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (current - 1 + EPUB_SIDEBAR_TABS.length) % EPUB_SIDEBAR_TABS.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = EPUB_SIDEBAR_TABS.length - 1
  else return

  event.preventDefault()
  moveTabFocus(next, container)
}

function handleRailKeydown(event: KeyboardEvent) {
  handleTabListKeydown(event, railEl.value)
}

function handleSheetTabKeydown(event: KeyboardEvent) {
  handleTabListKeydown(event, sheetTabListEl.value)
}
</script>

<template>
  <!-- Icon rail: always present on tablet/desktop, below the floating header so it never covers it. -->
  <div
    v-if="layout !== 'sheet'"
    ref="railEl"
    role="tablist"
    aria-orientation="vertical"
    :aria-label="t('reader.sidebar.tabsLabel')"
    class="absolute bottom-0 left-0 top-10 z-40 flex w-14 flex-col items-center gap-1 border-e border-border bg-card py-2 sm:top-11"
    @keydown="handleRailKeydown"
  >
    <Tooltip v-for="tab in tabOptions" :key="tab.id">
      <TooltipTrigger as-child>
        <button
          :id="tabIds[tab.id]"
          type="button"
          role="tab"
          :aria-selected="props.open && props.activeTab === tab.id"
          :aria-controls="props.open ? panelIds[tab.id] : undefined"
          :tabindex="props.activeTab === tab.id ? 0 : -1"
          :aria-label="tab.label"
          class="relative flex size-10 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          :class="
            props.open && props.activeTab === tab.id ? 'bg-primary/15 text-primary' : 'text-foreground hover:bg-muted focus-visible:text-foreground'
          "
          @click="selectTab(tab.id)"
        >
          <span
            v-if="props.open && props.activeTab === tab.id"
            aria-hidden="true"
            class="absolute inset-y-2 -start-2 w-0.5 rounded-e-full bg-primary"
          />
          <component :is="tab.icon" :size="19" aria-hidden="true" />
          <span
            v-if="tab.id === 'highlights' && props.annotations.length > 0"
            aria-hidden="true"
            class="absolute end-0.5 top-0.5 min-w-4 rounded-full bg-primary px-1 text-[9px] font-bold leading-4 text-primary-foreground"
          >
            {{ props.annotations.length > 99 ? '99+' : props.annotations.length }}
          </span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">{{ tab.label }}</TooltipContent>
    </Tooltip>
  </div>

  <!-- A tap on the page closes the floating overlay panel unless it is pinned open. -->
  <div v-if="layout === 'overlay' && props.open && !props.pinned" class="absolute inset-0 z-20" data-reader-sidebar-backdrop @click="closeSidebar" />

  <aside
    v-if="layout !== 'sheet' && props.open"
    data-testid="epub-sidebar-panel"
    class="absolute bottom-0 left-14 top-10 z-30 flex w-[var(--epub-sidebar-panel-width)] flex-col overflow-hidden border-e border-border bg-card text-card-foreground sm:top-11"
    :class="layout === 'overlay' ? 'shadow-2xl' : ''"
  >
    <div class="flex h-11 shrink-0 items-center gap-1 border-b border-border ps-3 pe-1">
      <h2 class="flex min-w-0 flex-1 items-baseline gap-2 text-sm font-semibold text-foreground">
        <span class="truncate">{{ activeTabLabel }}</span>
        <span v-if="panelCount" class="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">{{ panelCount }}</span>
      </h2>
      <Tooltip>
        <TooltipTrigger as-child>
          <button
            type="button"
            class="viewer-btn"
            :class="pinned ? 'bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary' : ''"
            :aria-label="pinLabel"
            :aria-pressed="pinned"
            @click="togglePinned"
          >
            <component :is="pinned ? PinOff : Pin" :size="15" />
          </button>
        </TooltipTrigger>
        <TooltipContent>{{ pinLabel }}</TooltipContent>
      </Tooltip>
      <button type="button" class="viewer-btn" :aria-label="t('reader.sidebar.close')" @click="closeSidebar">
        <X :size="17" />
      </button>
    </div>

    <div :id="panelIds[props.activeTab]" role="tabpanel" :aria-labelledby="tabIds[props.activeTab]" class="flex min-h-0 flex-1 flex-col">
      <ReaderSidebarPanes
        :active-tab="props.activeTab"
        :chapters="chapters"
        :bookmarks="bookmarks"
        :annotations="annotations"
        :current-cfi="currentCfi"
        :location-meta-by-cfi="locationMetaByCfi"
        :active-href="activeHref"
        :expanded-hrefs="expandedHrefs"
        :navigation-locked="navigationLocked"
        :search-results="searchResults"
        :is-searching="isSearching"
        :search-query="searchQuery"
        @navigateChapter="emit('navigateChapter', $event)"
        @navigateBookmark="emit('navigateBookmark', $event)"
        @navigateAnnotation="emit('navigateAnnotation', $event)"
        @navigateAnnotationChapter="emit('navigateAnnotationChapter', $event)"
        @deleteBookmark="emit('deleteBookmark', $event)"
        @deleteAnnotation="emit('deleteAnnotation', $event)"
        @toggleExpand="emit('toggleExpand', $event)"
        @search="emit('search', $event)"
        @clearSearch="emit('clearSearch')"
        @navigateSearch="emit('navigateSearch', $event)"
      />
    </div>
  </aside>

  <ReaderBottomSheet
    v-if="layout === 'sheet'"
    :open="props.open"
    :snap="sheetSnap"
    :label="t('reader.sidebar.tabsLabel')"
    @update:open="handleSheetOpen"
    @update:snap="handleSheetSnap"
  >
    <div class="flex shrink-0 items-center gap-2 px-3 pb-2">
      <div
        ref="sheetTabListEl"
        role="tablist"
        :aria-label="t('reader.sidebar.tabsLabel')"
        class="flex min-w-0 flex-1 gap-0.5 rounded-xl bg-muted p-1"
        @keydown="handleSheetTabKeydown"
      >
        <button
          v-for="tab in tabOptions"
          :id="tabIds[tab.id]"
          :key="tab.id"
          type="button"
          role="tab"
          :aria-selected="props.activeTab === tab.id"
          :aria-controls="panelIds[tab.id]"
          :tabindex="props.activeTab === tab.id ? 0 : -1"
          class="flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          :class="props.activeTab === tab.id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'"
          @click="selectTab(tab.id)"
        >
          <component :is="tab.icon" :size="14" class="shrink-0" aria-hidden="true" />
          <span class="truncate">{{ tab.shortLabel }}</span>
        </button>
      </div>
      <button type="button" class="viewer-btn" :aria-label="t('reader.sidebar.close')" @click="closeSidebar">
        <X :size="17" />
      </button>
    </div>

    <div
      :id="panelIds[props.activeTab]"
      role="tabpanel"
      :aria-labelledby="tabIds[props.activeTab]"
      class="flex min-h-0 flex-1 flex-col border-t border-border"
    >
      <ReaderSidebarPanes
        :active-tab="props.activeTab"
        :chapters="chapters"
        :bookmarks="bookmarks"
        :annotations="annotations"
        :current-cfi="currentCfi"
        :location-meta-by-cfi="locationMetaByCfi"
        :active-href="activeHref"
        :expanded-hrefs="expandedHrefs"
        :navigation-locked="navigationLocked"
        :search-results="searchResults"
        :is-searching="isSearching"
        :search-query="searchQuery"
        @navigateChapter="emit('navigateChapter', $event)"
        @navigateBookmark="emit('navigateBookmark', $event)"
        @navigateAnnotation="emit('navigateAnnotation', $event)"
        @navigateAnnotationChapter="emit('navigateAnnotationChapter', $event)"
        @deleteBookmark="emit('deleteBookmark', $event)"
        @deleteAnnotation="emit('deleteAnnotation', $event)"
        @toggleExpand="emit('toggleExpand', $event)"
        @search="emit('search', $event)"
        @clearSearch="emit('clearSearch')"
        @navigateSearch="emit('navigateSearch', $event)"
      />
    </div>
  </ReaderBottomSheet>
</template>
