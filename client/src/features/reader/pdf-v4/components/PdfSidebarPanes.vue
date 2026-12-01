<script setup lang="ts">
import type { AnnotationItem } from '@bookorbit/types'
import PdfBookmarksPanel from './PdfBookmarksPanel.vue'
import PdfNotesPanel from './PdfNotesPanel.vue'
import PdfOutlineTree from './PdfOutlineTree.vue'
import PdfSearchPanel from './PdfSearchPanel.vue'
import PdfThumbnailGrid from './PdfThumbnailGrid.vue'
import type { FlatPdfBookmark } from '../pdf-viewer-utils'
import type { PdfSidebarTab } from '../composables/usePdfSidebarLayout'
import type { PdfBookmarksStatus, PdfPageBookmark } from '../composables/usePdfBookmarks'

defineProps<{
  documentId: string
  activeTab: PdfSidebarTab
  active: boolean
  currentPage: number
  totalPages: number
  bookmarks: FlatPdfBookmark[]
  bookmarksLoading: boolean
  annotations: AnnotationItem[]
  loadError?: boolean
  loading?: boolean
  loadingMore?: boolean
  hasMore?: boolean
  pageBookmarks?: PdfPageBookmark[]
  pageBookmarksStatus?: PdfBookmarksStatus
  pageBookmarksBusy?: boolean
}>()

const emit = defineEmits<{
  selectPage: [pageIndex: number]
  navigateBookmark: [entry: FlatPdfBookmark]
  navigateHighlight: [annotation: AnnotationItem]
  deleteHighlight: [id: number]
  retryHighlights: []
  loadMoreHighlights: []
  navigatePageBookmark: [page: number]
  removePageBookmark: [id: number]
  retryPageBookmarks: []
}>()

function handleSelectPage(pageIndex: number) {
  emit('selectPage', pageIndex)
}

function handleNavigateBookmark(entry: FlatPdfBookmark) {
  emit('navigateBookmark', entry)
}

function handleNavigateHighlight(annotation: AnnotationItem) {
  emit('navigateHighlight', annotation)
}

function handleDeleteHighlight(id: number) {
  emit('deleteHighlight', id)
}

function handleRetryHighlights() {
  emit('retryHighlights')
}

function handleLoadMoreHighlights() {
  emit('loadMoreHighlights')
}

function handleNavigatePageBookmark(page: number) {
  emit('navigatePageBookmark', page)
}

function handleRemovePageBookmark(id: number) {
  emit('removePageBookmark', id)
}

function handleRetryPageBookmarks() {
  emit('retryPageBookmarks')
}
</script>

<template>
  <PdfThumbnailGrid
    v-if="activeTab === 'thumbnails'"
    :document-id="documentId"
    :current-page="currentPage"
    :total-pages="totalPages"
    @select="handleSelectPage"
  />
  <PdfOutlineTree
    v-else-if="activeTab === 'contents'"
    :bookmarks="bookmarks"
    :loading="bookmarksLoading"
    :current-page="currentPage"
    @navigate="handleNavigateBookmark"
  />
  <PdfBookmarksPanel
    v-else-if="activeTab === 'bookmarks'"
    :bookmarks="pageBookmarks ?? []"
    :status="pageBookmarksStatus ?? 'idle'"
    :busy="pageBookmarksBusy"
    :current-page="currentPage"
    :total-pages="totalPages"
    @navigate="handleNavigatePageBookmark"
    @remove="handleRemovePageBookmark"
    @retry="handleRetryPageBookmarks"
  />
  <PdfSearchPanel v-else-if="activeTab === 'search'" :document-id="documentId" :active="active" />
  <PdfNotesPanel
    v-else
    :annotations="annotations"
    :load-error="loadError"
    :loading="loading"
    :loading-more="loadingMore"
    :has-more="hasMore"
    @navigate="handleNavigateHighlight"
    @delete="handleDeleteHighlight"
    @retry="handleRetryHighlights"
    @load-more="handleLoadMoreHighlights"
  />
</template>
