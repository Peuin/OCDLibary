<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { breakpointsTailwind, useBreakpoints } from '@vueuse/core'
import ParallelReaderMenu from '../../parallel/ParallelReaderMenu.vue'
import { useParallelReader } from '../../parallel/composables/useParallelReader'
import PdfParallelPane from './PdfParallelPane.vue'
import TranslationFilePane from '../../translation-file/components/TranslationFilePane.vue'
import TranslationSourceMenu from '../../translation-file/components/TranslationSourceMenu.vue'
import {
  bindExclusiveSources,
  currentSource,
  switchTranslationSource,
  useTranslationFileReader,
  type AiSourceControls,
  type TranslationSource,
} from '../../translation-file/composables/useTranslationFileReader'
import { useAuth } from '@/features/auth/composables/useAuth'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { AlertTriangle, Columns2, ExternalLink, LoaderCircle } from '@lucide/vue'
import { toast } from 'vue-sonner'
import type { DocumentState } from '@embedpdf/core'
import { PdfErrorCode } from '@embedpdf/models'
import { useAnnotationCapability } from '@embedpdf/plugin-annotation/vue'
import { useBookmarkCapability } from '@embedpdf/plugin-bookmark/vue'
import { DocumentContent } from '@embedpdf/plugin-document-manager/vue'
import { useRotate } from '@embedpdf/plugin-rotate/vue'
import { ScrollStrategy, useScroll, useScrollCapability } from '@embedpdf/plugin-scroll/vue'
import { useSelectionCapability } from '@embedpdf/plugin-selection/vue'
import { SpreadMode, useSpread } from '@embedpdf/plugin-spread/vue'
import { ZoomMode, useZoom, type ZoomLevel } from '@embedpdf/plugin-zoom/vue'
import type { AnnotationItem, PdfReaderSettings } from '@bookorbit/types'
import { useFullscreen } from '../../shared/composables/useFullscreen'
import { useVisibility } from '../../shared/composables/useVisibility'
import ReaderChromeFrame from '../../shared/components/ReaderChromeFrame.vue'
import KeyboardShortcutsModal from '../../epub/components/KeyboardShortcutsModal.vue'
import PdfDocumentViewport from './PdfDocumentViewport.vue'
import PdfPasswordPrompt from './PdfPasswordPrompt.vue'
import PdfReaderFooter from './PdfReaderFooter.vue'
import PdfReaderHeader from './PdfReaderHeader.vue'
import PdfReaderSettingsPanel from './PdfReaderSettingsPanel.vue'
import PdfReaderSidebar from './PdfReaderSidebar.vue'
import { flattenPdfBookmarks, fromRotation, safeExternalPdfUrl, type FlatPdfBookmark } from '../pdf-viewer-utils'
import { usePdfBookmarks } from '../composables/usePdfBookmarks'
import { clampPdfPage, usePdfChromeState } from '../composables/usePdfChromeState'
import { handlePdfLetterShortcut, type PdfLetterShortcutHandlers } from '../lib/pdf-keyboard-shortcuts'
import { usePdfHighlights } from '../composables/usePdfHighlights'
import { usePdfInteractionMode } from '../composables/usePdfInteractionMode'
import { usePdfPagination } from '../composables/usePdfPagination'
import { usePdfResponsiveSpread } from '../composables/usePdfResponsiveSpread'
import { usePdfSidebarLayout, type PdfSidebarTab } from '../composables/usePdfSidebarLayout'
import NoteDialog from '../../shared/components/NoteDialog.vue'
import SelectionLookup, { type SelectionLookupRequest } from '../../shared/components/SelectionLookup.vue'
import PdfSelectionPopup from './PdfSelectionPopup.vue'
import InlineNoteComposer from '../../shared/components/InlineNoteComposer.vue'
import type { PdfNoteMarker } from './PdfNoteMarkerLayer.vue'
import { copyToClipboard } from '@/lib/clipboard'
import { usePdfContentHit } from '../composables/usePdfContentHit'
import type { PdfContentHitRange } from '../lib/content-hit'

const props = defineProps<{
  documentId: string
  bookId: number
  fileId: number
  initialPage: number
  contentHit?: PdfContentHitRange | null
  settings: PdfReaderSettings
  peekMode?: boolean
  /** Shown in the header when the PDF has no outline entry for the current page. */
  bookTitle?: string
  bookLanguage?: string
}>()

const { t } = useI18n()
const isParallelDesktop = useBreakpoints(breakpointsTailwind).greaterOrEqual('lg')
const parallel = useParallelReader({
  bookFileId: props.fileId,
  supported: () => !props.peekMode,
  isDesktop: isParallelDesktop,
  allowInterleaved: false,
})
const showTranslationTab = computed(() => parallel.showTabs.value && parallel.activeTab.value === 'translation')

// SCRUM-136: "Tệp dịch" source, independent of AI providers and AI permission.
const route = useRoute()
const { user: authUser } = useAuth()
const translationFileReader = useTranslationFileReader({
  bookId: props.bookId,
  sourceFileId: props.fileId,
  originalFormat: 'pdf',
  supported: () => !props.peekMode,
  isDesktop: isParallelDesktop,
  initialFileId: typeof route.query.translationFile === 'string' ? route.query.translationFile : null,
  userId: () => authUser.value?.id,
})
const aiSourceControls: AiSourceControls = { available: parallel.available, enabled: parallel.enabled, toggle: () => parallel.toggle() }
bindExclusiveSources(aiSourceControls, translationFileReader)
const translationSource = computed(() => currentSource(aiSourceControls, translationFileReader))
const translationFilePane = ref<InstanceType<typeof TranslationFilePane> | null>(null)
const showFileTranslationTab = computed(() => translationFileReader.showTabs.value && translationFileReader.activeTab.value === 'translation')
watch(
  () => !props.peekMode,
  (canStart) => {
    if (canStart && !translationFileReader.files.loaded.value) void translationFileReader.init()
  },
  { immediate: true },
)

function setTranslationSource(next: TranslationSource) {
  switchTranslationSource(next, aiSourceControls, translationFileReader)
}

function handleTranslationFileFailed(code: string) {
  translationFileReader.deactivate()
  toast.error(t(`translationFiles.paneErrors.${code}`))
}
// Every reader gets the status: without the AI permission the menu still opens shared AI translations.
watch(
  () => !props.peekMode,
  (canStart) => {
    if (canStart && !parallel.status.value) void parallel.init()
  },
  { immediate: true },
)

const emit = defineEmits<{
  back: []
  pageChange: [pageNumber: number, totalPages: number]
  retry: []
  settingsChange: [patch: Partial<PdfReaderSettings>]
  startReading: []
}>()

const { state: scrollState, provides: scroll } = useScroll(() => props.documentId)
const contentHitState = usePdfContentHit(
  () => props.documentId,
  () => props.contentHit ?? null,
)
const { provides: scrollCapability } = useScrollCapability()
const { state: zoomState, provides: zoom } = useZoom(() => props.documentId)
const { provides: spread } = useSpread(() => props.documentId)
const { rotation, provides: rotate } = useRotate(() => props.documentId)
const { isPanning, togglePan, activateTextSelection } = usePdfInteractionMode(() => props.documentId)
const { provides: selectionCapability } = useSelectionCapability()
const { provides: annotationCapability } = useAnnotationCapability()
const { provides: outlineCapability } = useBookmarkCapability()
const { isFullscreen, isFullscreenSupported, toggleFullscreen } = useFullscreen()

const sidebar = usePdfSidebarLayout()
const settingsOpen = ref(false)
const pendingExternalUrl = ref<URL | null>(null)
const restoredInitialPage = ref(false)
const viewerSurface = ref<HTMLElement | null>(null)
const selectionLookup = ref<SelectionLookupRequest | null>(null)
const selectionPopup = ref<{ getElement: () => HTMLElement | null } | null>(null)
const noteComposer = ref<{ getElement: () => HTMLElement | null; focus: () => void } | null>(null)
const currentScrollMode = ref<PdfReaderSettings['scrollMode']>(props.settings.scrollMode)
const currentSpreadPreference = ref<PdfReaderSettings['spread']>(props.settings.spread)
const hasExplicitFacingPages = computed(
  () => currentScrollMode.value === 'page' && (currentSpreadPreference.value === 'odd' || currentSpreadPreference.value === 'even'),
)
let previewingZoom = false
const currentZoomMode = computed<PdfReaderSettings['zoomMode']>(() => {
  if (zoomState.value.zoomLevel === ZoomMode.FitPage) return 'fit-page'
  if (zoomState.value.zoomLevel === ZoomMode.FitWidth) return 'fit-width'
  if (zoomState.value.zoomLevel === ZoomMode.Automatic) return 'automatic'
  return 'custom'
})
const currentRotation = computed(() => fromRotation(rotation.value))
const externalHost = computed(() => pendingExternalUrl.value?.hostname ?? '')
const showHelp = ref(false)
const outline = shallowRef<FlatPdfBookmark[]>([])
let outlineRequested = false
// A docked sidebar stays open while reading, so only surfaces that cover the page hold the chrome.
const hasOpenUi = computed(
  () =>
    (sidebar.open.value && sidebar.layout.value !== 'dock') ||
    settingsOpen.value ||
    showHelp.value ||
    selectionLookup.value !== null ||
    showTranslationTab.value ||
    showFileTranslationTab.value ||
    pendingExternalUrl.value !== null,
)
const {
  headerVisible,
  footerVisible,
  isPinned: chromePinned,
  handleMiddleTap,
  togglePinned: toggleChromePinned,
  showHeader,
  showFooter,
  setVisibilityLock,
} = useVisibility()
const {
  pageRange,
  getPageRange,
  goToPage: handleGoToPage,
  previousPage: handlePreviousPage,
  nextPage: handleNextPage,
  handleWheel: handleViewportWheel,
  handleTouchStart,
  handleTouchEnd,
  handleTouchCancel,
} = usePdfPagination({
  mode: currentScrollMode,
  scrollState,
  scroll,
  touchPageTurningEnabled: isPanning,
  // Turning a page does not bring the chrome back, as in the EPUB reader.
  onActivity: () => {},
})
const chrome = usePdfChromeState({
  pageRange,
  totalPages: computed(() => scrollState.value.totalPages),
  outline,
  goToPage: handleGoToPage,
})
const translationPage = computed(() => clampPdfPage(scrollState.value.currentPage, scrollState.value.totalPages))
const primaryPdfLocator = computed(() => ({ page: translationPage.value, total: scrollState.value.totalPages }))
watch(primaryPdfLocator, (loc) => translationFilePane.value?.notifyPrimary(loc))
// The outline lives in the sidebar and belongs to the original, so opening it shows the original tab.
watch(
  () => sidebar.open.value,
  (open) => {
    if (open && translationFileReader.showTabs.value) translationFileReader.setActiveTab('original')
  },
)
const pdfBookmarks = usePdfBookmarks({
  fileId: () => props.fileId,
  pageRange: chrome.pageRange,
  onError: (kind) => {
    if (kind === 'load') toast.error(t('reader.pdf.bookmarks.loadError'))
    else if (kind === 'save') toast.error(t('reader.pdf.bookmarks.saveError'))
    else toast.error(t('reader.pdf.bookmarks.removeError'))
  },
})
const headerTitle = computed(() => chrome.activeOutlineTitle.value || props.bookTitle?.trim() || '')
const pdfShortcutGroups = computed(() => [
  {
    title: t('reader.shortcuts.groups.panels'),
    shortcuts: [
      { key: 't', description: t('reader.pdf.shortcuts.toggleNavigation') },
      { key: 's', description: t('reader.shortcuts.toggleSearch') },
      { key: '?', description: t('reader.shortcuts.toggleHelp') },
      { key: 'Esc', description: t('reader.shortcuts.closePanel') },
    ],
  },
  {
    title: t('reader.shortcuts.groups.reading'),
    shortcuts: [
      { key: '← →', description: t('reader.shortcuts.prevNextPage') },
      { key: 'Home', description: t('reader.pdf.shortcuts.firstPage') },
      { key: 'End', description: t('reader.pdf.shortcuts.lastPage') },
      { key: '+ −', description: t('reader.pdf.shortcuts.zoom') },
      { key: '0', description: t('reader.pdf.shortcuts.resetZoom') },
    ],
  },
  {
    title: t('reader.shortcuts.groups.actions'),
    shortcuts: [
      { key: 'b', description: t('reader.shortcuts.toggleBookmark') },
      { key: 'f', description: t('reader.shortcuts.toggleFullscreen') },
    ],
  },
])

const { apply: applyResponsiveSpread } = usePdfResponsiveSpread(viewerSurface, currentSpreadPreference, spread, scroll)
const highlights = usePdfHighlights({
  bookId: props.bookId,
  fileId: props.fileId,
  documentId: () => props.documentId,
  getSurface: () => viewerSurface.value,
  getPopup: () => noteComposer.value?.getElement() ?? null,
})

const noteMarkers = computed<PdfNoteMarker[]>(() =>
  highlights.annotations.value.flatMap((annotation) => {
    if (!annotation.pdf || !annotation.note?.trim()) return []
    const segments = annotation.pdf.rects.length > 0 ? annotation.pdf.rects : [annotation.pdf.rect]
    const last = segments[segments.length - 1]
    if (!last) return []
    return [{ id: annotation.id, pageIndex: annotation.pdf.page, x: last.x + last.width, y: last.y, color: annotation.color, note: annotation.note }]
  }),
)

function handleBack() {
  emit('back')
}

function handleZoomOut() {
  zoom.value?.zoomOut()
}

function handleZoomIn() {
  zoom.value?.zoomIn()
}

function handleToggleSidebar() {
  sidebar.setOpen(!sidebar.open.value)
}

function handleToggleSearch() {
  sidebar.selectTab('search')
}

function handleToggleHelp() {
  showHelp.value = !showHelp.value
}

function handleCloseHelp() {
  showHelp.value = false
}

function bookmarkTitle() {
  const page = chrome.pageRange.value.start
  const outlineTitle = chrome.activeOutlineTitle.value
  const title = outlineTitle
    ? t('reader.pdf.bookmarks.titleWithOutline', { page, title: outlineTitle })
    : t('reader.pdf.bookmarks.defaultTitle', { page })
  return title.slice(0, 500)
}

function handleToggleBookmark() {
  void pdfBookmarks.toggle(bookmarkTitle())
}

function handleNavigatePageBookmark(page: number) {
  handleGoToPage(page)
  if (sidebar.layout.value === 'sheet') sidebar.close()
}

function handleRemovePageBookmark(id: number) {
  void pdfBookmarks.remove(id)
}

function handleRetryPageBookmarks() {
  void pdfBookmarks.load()
}

function handleSeek(fraction: number) {
  chrome.seekToPercent(fraction)
}

function handleSetInteraction(mode: 'select' | 'pan') {
  if (mode === 'select') activateTextSelection()
  else if (!isPanning.value) togglePan()
}

function loadOutline() {
  const capability = outlineCapability.value
  if (outlineRequested || !capability) return
  outlineRequested = true
  try {
    capability
      .forDocument(props.documentId)
      .getBookmarks()
      .wait(
        ({ bookmarks: items }) => {
          outline.value = flattenPdfBookmarks(items)
        },
        () => {
          outline.value = []
        },
      )
  } catch {
    outline.value = []
  }
}

function handleSidebarClose() {
  sidebar.close()
}

function handleSidebarTab(tab: PdfSidebarTab) {
  sidebar.selectTab(tab)
}

function handleSidebarWidth(width: number) {
  sidebar.setWidth(width)
}

function handleSettingsOpen(open: boolean) {
  settingsOpen.value = open
}

function handleStartReading() {
  emit('startReading')
}

function handleHighlightAction(color: string, style: string) {
  highlights.closeMenu()
  // A note typed in the composer travels with the highlight instead of being dropped.
  const note = highlights.hasDraftChange() ? highlights.noteText.value : undefined
  void highlights.applyHighlight(color, style, note).then((ok) => {
    if (ok) highlights.noteText.value = ''
  })
}

function handleComposerText(value: string) {
  highlights.noteText.value = value
}

function handleComposerCommit() {
  void highlights.commitDraft()
}

async function handleComposerCopy() {
  await copyToClipboard(highlights.selectedText.value)
}

function handleMenuCopy() {
  highlights.closeMenu()
}

function handleMenuDismiss() {
  highlights.closeMenu()
  noteComposer.value?.focus()
}

const MENU_MARGIN = 8

/** Places the menu at the pointer inside the viewer surface, flipped and clamped to stay visible. */
function openMenuAt(clientX: number, clientY: number) {
  const surface = viewerSurface.value
  if (!surface) return
  const bounds = surface.getBoundingClientRect()
  highlights.openMenu(clientX - bounds.left, clientY - bounds.top)
  void nextTick(() => {
    const menu = selectionPopup.value?.getElement()
    if (!menu) return
    const { x, y } = highlights.menuPosition.value
    const maxX = Math.max(MENU_MARGIN, bounds.width - menu.offsetWidth - MENU_MARGIN)
    const fitsBelow = y + menu.offsetHeight + MENU_MARGIN <= bounds.height
    highlights.menuPosition.value = {
      x: Math.min(Math.max(x, MENU_MARGIN), maxX),
      y: fitsBelow ? y : Math.max(MENU_MARGIN, y - menu.offsetHeight),
    }
  })
}

/** Right click on a selection or a saved highlight opens the other tools; anywhere else keeps the browser menu. */
function handleSurfaceContextMenu(event: MouseEvent) {
  if (highlights.isSaving.value || highlights.showNoteDialog.value) return
  const target = event.target as Element | null
  if (target?.closest('[data-reader-note-composer], [data-reader-selection-menu]')) return
  if (!highlights.popupVisible.value) {
    const annotation = highlights.annotationAtPoint(event.clientX, event.clientY)
    if (!annotation || !highlights.openAnnotation(annotation.id)) return
  }
  event.preventDefault()
  openMenuAt(event.clientX, event.clientY)
}

/** A right press must not clear the PDF selection the menu is about to act on. */
function handleSurfacePointerDownCapture(event: PointerEvent) {
  if (event.button === 2 && highlights.popupVisible.value) {
    event.stopPropagation()
    return
  }
  if (event.button !== 0) return
  const target = event.target as Element | null
  if (target?.closest('[data-reader-note-composer], [data-reader-selection-menu]')) return
  highlights.closeMenu()
  // Leaving the composer saves a changed note (the PDF selection clearing does the same for selections).
  if (highlights.popupVisible.value && highlights.overlappingAnnotationId.value !== null) void highlights.commitDraft()
}

function handleComposerMore(anchor: { x: number; y: number }) {
  openMenuAt(anchor.x, anchor.y + 8)
}

function handleOpenNoteMarker(id: number) {
  if (highlights.popupVisible.value && highlights.hasDraftChange()) return
  highlights.openAnnotation(id)
}

const noteSaveFailed = ref(false)

function handleHighlightNote() {
  noteSaveFailed.value = false
  highlights.openNoteDialog()
}

function handleHighlightNoteText(value: string) {
  highlights.noteText.value = value
}

async function handleHighlightSaveNote(note: string) {
  if (highlights.isSaving.value) return
  noteSaveFailed.value = false
  let ok = false
  try {
    ok = await highlights.saveNote(note)
  } catch {
    ok = false
  }
  // saveNote keeps the dialog and its text open when the request fails, so the reader can retry.
  noteSaveFailed.value = !ok && highlights.showNoteDialog.value
}

function handleHighlightCancelNote() {
  noteSaveFailed.value = false
  highlights.cancelNoteDialog()
}

function handleNavigateHighlight(annotation: AnnotationItem) {
  highlights.navigateTo(annotation)
  if (sidebar.layout.value === 'sheet') sidebar.close()
}

function handleDeleteHighlight(id: number) {
  void highlights.deleteAnnotation(id)
}

function handleRetryHighlights() {
  void highlights.retryLoad()
}

function handleLoadMoreHighlights() {
  void highlights.loadMore()
}

async function openSelectionLookup(action: SelectionLookupRequest['action']) {
  const text = highlights.selectedText.value.trim()
  const rect = selectionPopup.value?.getElement()?.getBoundingClientRect()
  if (!text || !rect) return
  highlights.closeMenu()
  // Save a changed note before the lookup replaces the composer, so nothing typed is lost.
  if (highlights.hasDraftChange() && !(await highlights.commitDraft())) return

  selectionLookup.value = {
    action,
    text,
    position: { x: rect.left + rect.width / 2, y: rect.top, showBelow: true },
  }
  highlights.dismissPopup()
}

function handleDefineSelection() {
  void openSelectionLookup('define')
}

function handleTranslateSelection() {
  void openSelectionLookup('translate')
}

function closeSelectionLookup() {
  selectionLookup.value = null
}

function handleSelectionPopupResize() {
  highlights.repositionPopup()
}

// The composer is measured only once it renders, so place it again with its real size.
watch(
  () => highlights.popupVisible.value,
  (visible) => {
    if (visible) void nextTick(handleSelectionPopupResize)
  },
  { flush: 'post' },
)

function handleScrollMode(mode: PdfReaderSettings['scrollMode']) {
  currentScrollMode.value = mode
  scroll.value?.setScrollStrategy(mode === 'horizontal' ? ScrollStrategy.Horizontal : ScrollStrategy.Vertical)
  emit('settingsChange', { scrollMode: mode })
  handleGoToPage(pageRange.value.start)
}

function handleSpread(mode: PdfReaderSettings['spread']) {
  currentSpreadPreference.value = mode
  emit('settingsChange', { spread: mode })
  if (mode === 'auto') applyResponsiveSpread()
  else spread.value?.setSpreadMode(mode === 'odd' ? SpreadMode.Odd : mode === 'even' ? SpreadMode.Even : SpreadMode.None)
}

function toggleFacingPages() {
  if (hasExplicitFacingPages.value) {
    handleSpread('none')
    return
  }
  handleScrollMode('page')
  handleSpread('odd')
  handleZoom('fit-page')
}

function handleZoom(mode: PdfReaderSettings['zoomMode'], scale?: number) {
  let value: ZoomLevel = ZoomMode.FitPage
  if (mode === 'fit-width') value = ZoomMode.FitWidth
  if (mode === 'automatic') value = ZoomMode.Automatic
  if (mode === 'custom') value = scale ?? zoomState.value.currentZoomLevel
  zoom.value?.requestZoom(value)
}

function handleZoomPreview(scale: number) {
  previewingZoom = true
  try {
    zoom.value?.requestZoom(scale)
  } finally {
    previewingZoom = false
  }
}

function handleRotateBackward() {
  rotate.value?.rotateBackward()
}

function handleRotateForward() {
  rotate.value?.rotateForward()
}

function handleCancelExternalLink() {
  pendingExternalUrl.value = null
}

function handleOpenExternalLink() {
  const url = pendingExternalUrl.value
  pendingExternalUrl.value = null
  if (url) window.open(url.href, '_blank', 'noopener,noreferrer')
}

function handleRetryDocument() {
  emit('retry')
}

function hasDocumentPages(documentState: DocumentState) {
  return (documentState.document?.pageCount ?? 0) > 0
}

const EDGE_REVEAL_PX = 48
let tapStart: { x: number; y: number } | null = null

/** Pointer near the top or bottom edge brings that bar back while the chrome is unpinned. */
function handleReaderPointerMove(event: PointerEvent) {
  if (chromePinned.value || event.pointerType === 'touch') return
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
  if (event.clientY - bounds.top <= EDGE_REVEAL_PX) showHeader()
  else if (bounds.bottom - event.clientY <= EDGE_REVEAL_PX) showFooter()
}

function handleSurfacePointerDown(event: PointerEvent) {
  tapStart = { x: event.clientX, y: event.clientY }
}

/** A still tap in the middle third of the page shows or hides the chrome, as in the EPUB reader. */
function handleSurfaceClick(event: MouseEvent) {
  const start = tapStart
  tapStart = null
  const surface = viewerSurface.value
  if (!start || !surface || highlights.popupVisible.value) return
  if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return
  if ((window.getSelection?.()?.toString() ?? '') !== '') return
  if ((event.target as HTMLElement | null)?.closest('a, button, input, textarea, select, [role="button"]')) return
  const bounds = surface.getBoundingClientRect()
  const x = (event.clientX - bounds.left) / (bounds.width || 1)
  if (x > 1 / 3 && x < 2 / 3) handleMiddleTap()
}

/**
 * PDF-only single-key shortcuts. The EPUB handler is switched off for PDF in `ReaderView`, so
 * each of these keys runs exactly one handler.
 */
const letterShortcuts: PdfLetterShortcutHandlers = {
  toggleSidebar: handleToggleSidebar,
  toggleSearch: handleToggleSearch,
  toggleBookmark: () => {
    if (!pdfBookmarks.available.value) return false
    handleToggleBookmark()
    return true
  },
  toggleFullscreen: () => {
    if (!isFullscreenSupported.value) return false
    void toggleFullscreen()
    return true
  },
  toggleHelp: handleToggleHelp,
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && highlights.menuVisible.value) {
    highlights.closeMenu()
    return
  }
  if (selectionLookup.value) {
    if (event.key === 'Escape') closeSelectionLookup()
    return
  }

  const target = event.target as HTMLElement | null
  const editing = target?.matches('input, textarea, select, button, a, [role="button"], [role="menuitem"], [contenteditable="true"]') === true

  if (handlePdfLetterShortcut(event, letterShortcuts)) return

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
    event.preventDefault()
    sidebar.selectTab('search')
    return
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'c' && !editing) {
    selectionCapability.value?.forDocument(props.documentId).copyToClipboard()
    return
  }
  if (editing) return

  if (event.key === 'Escape') {
    if (showHelp.value) handleCloseHelp()
    else if (pendingExternalUrl.value) handleCancelExternalLink()
    else if (sidebar.open.value) handleSidebarClose()
    return
  }
  if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
    event.preventDefault()
    handlePreviousPage()
  } else if (event.key === 'ArrowRight' || event.key === 'PageDown') {
    event.preventDefault()
    handleNextPage()
  } else if (event.key === 'Home') {
    event.preventDefault()
    handleGoToPage(1)
  } else if (event.key === 'End') {
    event.preventDefault()
    handleGoToPage(scrollState.value.totalPages)
  } else if (event.key === '+' || event.key === '=') {
    event.preventDefault()
    handleZoomIn()
  } else if (event.key === '-') {
    event.preventDefault()
    handleZoomOut()
  } else if (event.key === '0') {
    event.preventDefault()
    handleZoom(currentZoomMode.value === 'custom' ? 'fit-page' : currentZoomMode.value)
  }
}

watch(hasOpenUi, (open) => setVisibilityLock(open))

watch(outlineCapability, loadOutline, { immediate: true })

watch(
  [contentHitState.scrollTarget, scroll, restoredInitialPage],
  ([target, scope, restored]) => {
    if (!target || !scope || !restored) return
    void scope.scrollToPage(target)
  },
  { flush: 'post' },
)

watch(
  () => props.settings.scrollMode,
  (mode) => {
    currentScrollMode.value = mode
  },
)

watch(
  () => props.settings.spread,
  (mode) => {
    currentSpreadPreference.value = mode
    if (mode === 'auto') applyResponsiveSpread()
  },
)

watch(
  scrollCapability,
  (capability, _previous, onCleanup) => {
    if (!capability) return
    const unsubscribeLayout = capability.onLayoutReady((event) => {
      if (event.documentId !== props.documentId || !event.isInitial) return
      highlights.renderAll()
      if (restoredInitialPage.value) return
      const page = Math.min(Math.max(props.initialPage, 1), event.totalPages || 1)
      restoredInitialPage.value = true
      if (page > 1) scroll.value?.scrollToPage({ pageNumber: page })
    })
    const unsubscribePage = capability.onPageChange((event) => {
      if (event.documentId !== props.documentId || !restoredInitialPage.value) return
      const range = getPageRange(event.pageNumber, event.totalPages)
      emit('pageChange', range.end, event.totalPages)
    })
    onCleanup(() => {
      unsubscribeLayout()
      unsubscribePage()
    })
  },
  { immediate: true },
)

watch(
  zoom,
  (scope, _previous, onCleanup) => {
    if (!scope) return
    const unsubscribe = scope.onZoomChange((event) => {
      if (previewingZoom) return
      if (event.level === ZoomMode.FitPage) emit('settingsChange', { zoomMode: 'fit-page' })
      else if (event.level === ZoomMode.FitWidth) emit('settingsChange', { zoomMode: 'fit-width' })
      else if (event.level === ZoomMode.Automatic) emit('settingsChange', { zoomMode: 'automatic' })
      else emit('settingsChange', { zoomMode: 'custom', customScale: event.newZoom })
    })
    onCleanup(unsubscribe)
  },
  { immediate: true },
)

watch(
  spread,
  (scope, _previous, onCleanup) => {
    if (!scope) return
    const unsubscribe = scope.onSpreadChange((mode) => {
      if (currentSpreadPreference.value === 'auto') return
      emit('settingsChange', { spread: mode === SpreadMode.Odd ? 'odd' : mode === SpreadMode.Even ? 'even' : 'none' })
    })
    onCleanup(unsubscribe)
  },
  { immediate: true },
)

watch(
  rotate,
  (scope, _previous, onCleanup) => {
    if (!scope) return
    const unsubscribe = scope.onRotateChange((value) => emit('settingsChange', { rotation: fromRotation(value) }))
    onCleanup(unsubscribe)
  },
  { immediate: true },
)

watch(
  annotationCapability,
  (capability, _previous, onCleanup) => {
    if (!capability) return
    const unsubscribe = capability.forDocument(props.documentId).onNavigate((event) => {
      if (event.result.outcome !== 'uri') return
      pendingExternalUrl.value = safeExternalPdfUrl(event.result.uri)
    })
    onCleanup(unsubscribe)
  },
  { immediate: true },
)

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  void pdfBookmarks.load()
})
onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <ReaderChromeFrame
    class="bg-background"
    :pinned="chromePinned"
    :header-visible="headerVisible"
    :footer-visible="footerVisible"
    @pointermove="handleReaderPointerMove"
  >
    <template #header>
      <PdfReaderHeader
        :show-sidebar-toggle="sidebar.layout.value === 'sheet'"
        :title="headerTitle"
        :sidebar-open="sidebar.open.value"
        :settings-open="settingsOpen"
        :fullscreen="isFullscreen"
        :fullscreen-supported="isFullscreenSupported"
        :pinned="chromePinned"
        :peek-mode="props.peekMode"
        @back="handleBack"
        @toggle-sidebar="handleToggleSidebar"
        @toggle-search="handleToggleSearch"
        @toggle-fullscreen="toggleFullscreen"
        @toggle-pin="toggleChromePinned"
        @update:settings-open="handleSettingsOpen"
        @start-reading="handleStartReading"
      >
        <template #extraActions>
          <button
            type="button"
            class="viewer-btn"
            :class="hasExplicitFacingPages ? '!text-primary' : ''"
            :aria-label="t('reader.pdf.settings.facingPages')"
            :aria-pressed="hasExplicitFacingPages"
            :title="t('reader.pdf.settings.facingPages')"
            @click="toggleFacingPages"
          >
            <Columns2 :size="18" />
          </button>
          <TranslationSourceMenu
            v-if="translationFileReader.menuAvailable.value"
            :book-id="props.bookId"
            :source="translationSource"
            :ai-available="parallel.available.value"
            :files="translationFileReader.files.items.value"
            :can-upload="translationFileReader.files.canUpload.value"
            :selected-id="translationFileReader.selectedId.value"
            :show-tabs="translationFileReader.showTabs.value"
            :active-tab="translationFileReader.activeTab.value"
            @update:source="setTranslationSource"
            @select="translationFileReader.select"
            @update:active-tab="translationFileReader.setActiveTab"
          />
          <ParallelReaderMenu
            v-if="parallel.available.value && translationSource !== 'file'"
            :book-id="props.bookId"
            :file-id="props.fileId"
            :enabled="parallel.enabled.value"
            :layout="parallel.layout.value === 'interleaved' ? 'split' : parallel.layout.value"
            :is-desktop="isParallelDesktop"
            :target-lang="parallel.targetLang.value"
            :sync-scroll="true"
            :languages="parallel.languages.value"
            :show-tabs="parallel.showTabs.value"
            :active-tab="parallel.activeTab.value"
            :reuse-only="parallel.reuseOnly.value"
            :provider-enabled="parallel.status.value?.enabled === true"
            paged-source
            @toggle="parallel.toggle"
            @update:layout="parallel.setLayout"
            @update:target-lang="parallel.setTargetLang"
            @update:active-tab="parallel.setActiveTab"
          />
        </template>
        <template #settingsPanel>
          <PdfReaderSettingsPanel
            :scroll-mode="currentScrollMode"
            :spread="currentSpreadPreference"
            :rotation="currentRotation"
            :zoom-mode="currentZoomMode"
            :custom-scale="zoomState.currentZoomLevel"
            :pan-active="isPanning"
            @preview-zoom="handleZoomPreview"
            @set-scroll-mode="handleScrollMode"
            @set-spread="handleSpread"
            @set-zoom="handleZoom"
            @rotate-backward="handleRotateBackward"
            @rotate-forward="handleRotateForward"
            @set-interaction="handleSetInteraction"
          />
        </template>
      </PdfReaderHeader>
    </template>

    <template #sidebar>
      <PdfReaderSidebar
        :document-id="props.documentId"
        :active-tab="sidebar.activeTab.value"
        :open="sidebar.open.value"
        :layout="sidebar.layout.value"
        :width="sidebar.width.value"
        :annotations="highlights.annotations.value"
        :load-error="highlights.loadError.value"
        :loading="highlights.loading.value"
        :loading-more="highlights.loadingMore.value"
        :has-more="highlights.hasMore.value"
        :page-bookmarks="pdfBookmarks.bookmarks.value"
        :page-bookmarks-status="pdfBookmarks.status.value"
        :page-bookmarks-busy="pdfBookmarks.busy.value"
        @close="handleSidebarClose"
        @update:active-tab="handleSidebarTab"
        @update:width="handleSidebarWidth"
        @navigate-highlight="handleNavigateHighlight"
        @delete-highlight="handleDeleteHighlight"
        @retry-highlights="handleRetryHighlights"
        @load-more-highlights="handleLoadMoreHighlights"
        @navigate-page-bookmark="handleNavigatePageBookmark"
        @remove-page-bookmark="handleRemovePageBookmark"
        @retry-page-bookmarks="handleRetryPageBookmarks"
      />
    </template>

    <div class="relative flex min-h-0 flex-1 overflow-hidden">
      <div
        ref="viewerSurface"
        :inert="showTranslationTab || showFileTranslationTab"
        class="relative min-w-0 flex-1 overflow-hidden"
        @wheel="handleViewportWheel"
        @touchstart="handleTouchStart"
        @touchend="handleTouchEnd"
        @touchcancel="handleTouchCancel"
        @pointerdown.capture="handleSurfacePointerDownCapture"
        @pointerdown="handleSurfacePointerDown"
        @click="handleSurfaceClick"
        @contextmenu="handleSurfaceContextMenu"
      >
        <DocumentContent :document-id="props.documentId">
          <template #default="{ documentState, isLoading, isError, isLoaded }">
            <div v-if="isLoading" class="absolute inset-0 flex items-center justify-center bg-background">
              <div class="flex flex-col items-center gap-3 text-muted-foreground" role="status" aria-live="polite">
                <LoaderCircle :size="28" class="animate-spin text-primary" />
                <span class="text-sm">{{ t('reader.pdf.loading') }}</span>
              </div>
            </div>
            <PdfPasswordPrompt
              v-else-if="isError && documentState.errorCode === PdfErrorCode.Password"
              :document-state="documentState"
              @back="handleBack"
            />
            <div v-else-if="isError" class="absolute inset-0 flex items-center justify-center p-6">
              <div class="max-w-sm text-center">
                <AlertTriangle :size="30" class="mx-auto mb-3 text-destructive" />
                <p class="mb-2 text-sm font-medium text-foreground">{{ t('reader.pdf.openError') }}</p>
                <p class="text-xs text-muted-foreground">{{ documentState.error || t('reader.pdf.loadFallback') }}</p>
                <div class="mt-4 flex justify-center gap-2">
                  <button
                    class="rounded-md border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground"
                    @click="handleBack"
                  >
                    {{ t('reader.header.goBack') }}
                  </button>
                  <button class="rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground" @click="handleRetryDocument">
                    {{ t('reader.retry') }}
                  </button>
                </div>
              </div>
            </div>
            <div v-else-if="isLoaded && !hasDocumentPages(documentState)" class="absolute inset-0 flex items-center justify-center p-6">
              <div class="max-w-sm text-center">
                <AlertTriangle :size="30" class="mx-auto mb-3 text-destructive" />
                <p class="mb-2 text-sm font-medium text-foreground">{{ t('reader.pdf.noPages') }}</p>
                <p class="text-xs text-muted-foreground">{{ t('reader.pdf.noPagesHint') }}</p>
                <div class="mt-4 flex justify-center gap-2">
                  <button
                    class="rounded-md border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground"
                    @click="handleBack"
                  >
                    {{ t('reader.header.goBack') }}
                  </button>
                  <button class="rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground" @click="handleRetryDocument">
                    {{ t('reader.retry') }}
                  </button>
                </div>
              </div>
            </div>
            <PdfDocumentViewport
              v-else-if="isLoaded"
              :document-id="props.documentId"
              :content-hit-rects="contentHitState.rects.value"
              :content-hit-page-index="props.contentHit?.pageIndex ?? null"
              :note-markers="noteMarkers"
              @open-note="handleOpenNoteMarker"
            />
          </template>
        </DocumentContent>
        <InlineNoteComposer
          v-if="highlights.popupVisible.value && !highlights.showNoteDialog.value"
          ref="noteComposer"
          placement="absolute"
          :model-value="highlights.noteText.value"
          :position="highlights.popupPosition.value"
          :saving="highlights.isSaving.value"
          :save-failed="highlights.noteSaveFailed.value"
          @update:model-value="handleComposerText"
          @commit="handleComposerCommit"
          @copy-selection="handleComposerCopy"
          @more="handleComposerMore"
        />
        <PdfSelectionPopup
          ref="selectionPopup"
          :visible="highlights.menuVisible.value"
          :position="highlights.menuPosition.value"
          :show-below="true"
          :selected-text="highlights.selectedText.value"
          :overlapping-annotation-id="highlights.overlappingAnnotationId.value"
          :disabled="highlights.isSaving.value"
          :hide-translation="!parallel.available.value"
          @highlight="handleHighlightAction"
          @note="handleHighlightNote"
          @define="handleDefineSelection"
          @translate="handleTranslateSelection"
          @delete-annotation="handleDeleteHighlight"
          @copy="handleMenuCopy"
          @dismiss="handleMenuDismiss"
        />
        <SelectionLookup
          :request="selectionLookup"
          :language="props.bookLanguage ?? 'en'"
          :batch="{ bookFileId: props.fileId, targetLang: parallel.targetLang.value, languages: parallel.languages.value }"
          @close="closeSelectionLookup"
        />
      </div>

      <PdfParallelPane
        v-if="parallel.paneVisible.value"
        :class="showTranslationTab ? 'absolute inset-0 z-10' : ''"
        :document-id="props.documentId"
        :book-file-id="props.fileId"
        :page="translationPage"
        :target-lang="parallel.targetLang.value"
        :reuse-only="parallel.reuseOnly.value"
        :layout="showTranslationTab ? 'tabs' : 'split'"
        :split-ratio="parallel.splitRatio.value"
        @update:split-ratio="parallel.setSplitRatio"
      />
      <TranslationFilePane
        v-if="translationFileReader.showPane.value && translationFileReader.selectedFile.value"
        ref="translationFilePane"
        :key="translationFileReader.selectedFile.value.id"
        placement="flex"
        :book-id="props.bookId"
        :file="translationFileReader.selectedFile.value"
        original-format="pdf"
        :initial-primary="primaryPdfLocator"
        :alignment-key="translationFileReader.alignmentKey(translationFileReader.selectedFile.value)"
        :layout="translationFileReader.layout.value"
        :split-ratio="translationFileReader.splitRatio.value"
        :visible="translationFileReader.paneVisible.value"
        @update:split-ratio="translationFileReader.setSplitRatio"
        @failed="handleTranslationFileFailed"
      />
    </div>

    <template #footer>
      <PdfReaderFooter
        :page-start="chrome.pageRange.value.start"
        :page-end="chrome.pageRange.value.end"
        :total-pages="chrome.totalPages.value"
        :percent="chrome.percent.value"
        :can-prev="chrome.canPrev.value"
        :can-next="chrome.canNext.value"
        :bookmark-available="pdfBookmarks.available.value"
        :bookmarked="pdfBookmarks.isCurrentPageBookmarked.value"
        :bookmark-busy="pdfBookmarks.busy.value"
        @previous-page="handlePreviousPage"
        @next-page="handleNextPage"
        @seek="handleSeek"
        @go-to-page="handleGoToPage"
        @toggle-bookmark="handleToggleBookmark"
      />
    </template>

    <template #overlay>
      <div v-if="pendingExternalUrl" class="fixed inset-0 z-[70] flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm">
        <div class="w-full max-w-md rounded-xl border border-border bg-card p-5 text-card-foreground shadow-2xl">
          <div class="mb-4 flex items-start gap-3">
            <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><ExternalLink :size="18" /></div>
            <div class="min-w-0">
              <h2 class="font-serif text-base font-semibold">{{ t('reader.pdf.externalLinkTitle') }}</h2>
              <p class="mt-1 text-xs text-muted-foreground">{{ t('reader.pdf.externalLinkDescription', { host: externalHost }) }}</p>
              <p class="mt-2 truncate rounded-md bg-muted px-2 py-1.5 text-[11px] text-muted-foreground">{{ pendingExternalUrl.href }}</p>
            </div>
          </div>
          <div class="flex justify-end gap-2">
            <button
              class="rounded-md border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground"
              @click="handleCancelExternalLink"
            >
              {{ t('common.cancel') }}
            </button>
            <button class="rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground" @click="handleOpenExternalLink">
              {{ t('reader.pdf.openLink') }}
            </button>
          </div>
        </div>
      </div>

      <NoteDialog
        v-if="highlights.showNoteDialog.value"
        :selectedText="highlights.selectedText.value"
        :modelValue="highlights.noteText.value"
        :saving="highlights.isSaving.value"
        :saveFailed="noteSaveFailed"
        :baseline="highlights.noteInitial.value"
        @update:modelValue="handleHighlightNoteText"
        @save="handleHighlightSaveNote"
        @cancel="handleHighlightCancelNote"
      />

      <KeyboardShortcutsModal v-if="showHelp" :groups="pdfShortcutGroups" @close="handleCloseHelp" />
    </template>
  </ReaderChromeFrame>
</template>
