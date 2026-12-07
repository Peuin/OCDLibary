<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ArrowLeft, BookOpen, Bookmark, BookmarkCheck, Maximize, Minimize, MoreHorizontal, Pin, PinOff, Search, Settings } from '@lucide/vue'
import { useMediaQuery } from '@vueuse/core'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import ReaderSettingsSheet from '../../shared/components/ReaderSettingsSheet.vue'

const props = defineProps<{
  /** Active outline entry, or the book title when the PDF has none. */
  title: string
  sidebarOpen: boolean
  settingsOpen: boolean
  /** Bookmarks loaded: only then is the toggle shown. */
  bookmarkAvailable: boolean
  bookmarked: boolean
  bookmarkBusy?: boolean
  fullscreen: boolean
  fullscreenSupported: boolean
  pinned: boolean
  peekMode?: boolean
}>()

const emit = defineEmits<{
  back: []
  toggleSidebar: []
  toggleSearch: []
  toggleBookmark: []
  toggleFullscreen: []
  togglePin: []
  'update:settingsOpen': [open: boolean]
  startReading: []
}>()

const { t } = useI18n()

// Same split as the EPUB header: a popover beside the page on wide screens, a bottom sheet on phones.
const isCompact = useMediaQuery('(max-width: 639px)')

function handleBack() {
  emit('back')
}

function handleToggleSidebar() {
  emit('toggleSidebar')
}

function handleToggleSearch() {
  emit('toggleSearch')
}

function handleToggleBookmark() {
  emit('toggleBookmark')
}

function handleToggleFullscreen() {
  emit('toggleFullscreen')
}

function handleTogglePin() {
  emit('togglePin')
}

function handleSettingsOpenChange(open: boolean) {
  emit('update:settingsOpen', open)
}

function handleToggleSettings() {
  emit('update:settingsOpen', !props.settingsOpen)
}

function handleStartReading() {
  emit('startReading')
}

function bookmarkLabel() {
  return props.bookmarked ? t('reader.pdf.header.removeBookmark') : t('reader.pdf.header.addBookmark')
}

function fullscreenLabel() {
  return props.fullscreen ? t('reader.header.exitFullscreen') : t('reader.header.enterFullscreen')
}

function pinLabel() {
  return props.pinned ? t('reader.pdf.header.unpinControls') : t('reader.pdf.header.pinControls')
}
</script>

<template>
  <header
    class="relative flex h-10 shrink-0 items-center gap-1 border-b border-border bg-background/90 px-2 backdrop-blur-md sm:h-11 sm:px-3"
    data-pdf-reader-header
  >
    <div class="flex shrink-0 items-center gap-1">
      <Tooltip>
        <TooltipTrigger as-child>
          <button type="button" class="viewer-btn" :aria-label="t('reader.header.goBack')" @click="handleBack">
            <ArrowLeft :size="18" />
          </button>
        </TooltipTrigger>
        <TooltipContent>{{ t('reader.header.goBack') }}</TooltipContent>
      </Tooltip>

      <div class="viewer-sep" />

      <Tooltip>
        <TooltipTrigger as-child>
          <button
            type="button"
            class="viewer-btn"
            :class="props.sidebarOpen ? '!bg-muted !text-foreground' : ''"
            :aria-label="t('reader.pdf.header.navigation')"
            :aria-expanded="props.sidebarOpen"
            @click="handleToggleSidebar"
          >
            <BookOpen :size="18" />
          </button>
        </TooltipTrigger>
        <TooltipContent>{{ t('reader.pdf.header.navigation') }}</TooltipContent>
      </Tooltip>
    </div>

    <div class="pointer-events-none absolute inset-x-0 top-0 hidden h-full items-center justify-center sm:flex">
      <p class="max-w-[40vw] truncate text-center font-serif text-sm font-medium text-muted-foreground" data-pdf-reader-title>{{ props.title }}</p>
    </div>

    <div class="ml-auto flex shrink-0 items-center gap-1">
      <div v-if="props.peekMode" class="flex h-7 items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-1.5 text-primary">
        <span class="hidden text-[11px] font-medium lg:inline">{{ t('reader.peek.badge') }}</span>
        <button
          type="button"
          class="h-6 rounded-sm bg-primary px-2 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90"
          @click="handleStartReading"
        >
          {{ t('reader.peek.startReading') }}
        </button>
      </div>

      <slot name="extraActions" />

      <template v-if="!isCompact">
        <Tooltip>
          <TooltipTrigger as-child>
            <button type="button" class="viewer-btn" :aria-label="t('common.search')" @click="handleToggleSearch">
              <Search :size="18" />
            </button>
          </TooltipTrigger>
          <TooltipContent>{{ t('common.search') }}</TooltipContent>
        </Tooltip>

        <Tooltip v-if="props.bookmarkAvailable">
          <TooltipTrigger as-child>
            <button
              type="button"
              class="viewer-btn"
              :class="props.bookmarked ? '!text-primary' : ''"
              :aria-label="bookmarkLabel()"
              :aria-pressed="props.bookmarked"
              :disabled="props.bookmarkBusy"
              data-pdf-bookmark-toggle
              @click="handleToggleBookmark"
            >
              <BookmarkCheck v-if="props.bookmarked" :size="18" />
              <Bookmark v-else :size="18" />
            </button>
          </TooltipTrigger>
          <TooltipContent>{{ bookmarkLabel() }}</TooltipContent>
        </Tooltip>

        <Tooltip v-if="props.fullscreenSupported">
          <TooltipTrigger as-child>
            <button type="button" class="viewer-btn" :aria-label="fullscreenLabel()" @click="handleToggleFullscreen">
              <Minimize v-if="props.fullscreen" :size="18" />
              <Maximize v-else :size="18" />
            </button>
          </TooltipTrigger>
          <TooltipContent>{{ fullscreenLabel() }}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger as-child>
            <button
              type="button"
              class="viewer-btn"
              :class="props.pinned ? '!bg-muted !text-primary' : ''"
              :aria-label="pinLabel()"
              :aria-pressed="props.pinned"
              @click="handleTogglePin"
            >
              <PinOff v-if="props.pinned" :size="18" />
              <Pin v-else :size="18" />
            </button>
          </TooltipTrigger>
          <TooltipContent>{{ pinLabel() }}</TooltipContent>
        </Tooltip>

        <Popover :open="props.settingsOpen" @update:open="handleSettingsOpenChange">
          <PopoverTrigger as-child>
            <button
              type="button"
              class="viewer-btn"
              :class="props.settingsOpen ? '!bg-muted !text-foreground' : ''"
              :title="t('reader.pdf.toolbar.settings')"
              :aria-label="t('reader.pdf.toolbar.settings')"
            >
              <Settings :size="18" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            side="bottom"
            :side-offset="10"
            class="flex max-h-[min(80vh,40rem)] w-[21rem] max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-xl border-border bg-card p-0 shadow-2xl"
          >
            <slot name="settingsPanel" />
          </PopoverContent>
        </Popover>
      </template>

      <template v-else>
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <button type="button" class="viewer-btn" :aria-label="t('reader.pdf.toolbar.moreTools')">
              <MoreHorizontal :size="18" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="bottom" :side-offset="8" class="w-56 border-border bg-card p-1.5 shadow-xl">
            <button type="button" class="pdf-header-menu-item" @click="handleToggleSearch"><Search :size="15" /> {{ t('common.search') }}</button>
            <button
              v-if="props.bookmarkAvailable"
              type="button"
              class="pdf-header-menu-item"
              :class="props.bookmarked ? 'text-primary' : ''"
              :aria-pressed="props.bookmarked"
              :disabled="props.bookmarkBusy"
              data-pdf-bookmark-toggle
              @click="handleToggleBookmark"
            >
              <BookmarkCheck v-if="props.bookmarked" :size="15" />
              <Bookmark v-else :size="15" />
              {{ bookmarkLabel() }}
            </button>
            <button v-if="props.fullscreenSupported" type="button" class="pdf-header-menu-item" @click="handleToggleFullscreen">
              <Minimize v-if="props.fullscreen" :size="15" />
              <Maximize v-else :size="15" />
              {{ fullscreenLabel() }}
            </button>
            <button type="button" class="pdf-header-menu-item" :aria-pressed="props.pinned" @click="handleTogglePin">
              <PinOff v-if="props.pinned" :size="15" />
              <Pin v-else :size="15" />
              {{ pinLabel() }}
            </button>
          </DropdownMenuContent>
        </DropdownMenu>

        <button
          type="button"
          class="viewer-btn"
          :class="props.settingsOpen ? '!bg-muted !text-foreground' : ''"
          :title="t('reader.pdf.toolbar.settings')"
          :aria-label="t('reader.pdf.toolbar.settings')"
          @click="handleToggleSettings"
        >
          <Settings :size="18" />
        </button>
        <ReaderSettingsSheet :open="props.settingsOpen" @update:open="handleSettingsOpenChange">
          <slot name="settingsPanel" />
        </ReaderSettingsSheet>
      </template>
    </div>
  </header>
</template>

<style scoped>
.pdf-header-menu-item {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 0.5rem;
  border-radius: 0.375rem;
  padding: 0.5rem 0.625rem;
  text-align: start;
  font-size: 0.75rem;
  line-height: 1rem;
}

.pdf-header-menu-item:hover {
  background: var(--muted);
}

.pdf-header-menu-item:disabled {
  opacity: 0.6;
}
</style>
