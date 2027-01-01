<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookCopy, Languages } from '@lucide/vue'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import BookTranslationsPanel from '../BookTranslationsPanel.vue'
import ParallelLayoutToggle from './ParallelLayoutToggle.vue'
import TranslationLanguagePicker from './TranslationLanguagePicker.vue'
import type { ParallelLayout, TranslationLanguage } from './api/translation.api'
import type { ParallelTab } from './composables/useParallelReader'

withDefaults(
  defineProps<{
    bookId: number
    fileId: number
    enabled: boolean
    layout: ParallelLayout
    isDesktop: boolean
    targetLang: string
    syncScroll: boolean
    languages: TranslationLanguage[]
    showTabs: boolean
    activeTab: ParallelTab
    pageCount?: number | null
    sizeBytes?: number | null
    pagedSource?: boolean
    /** The reader may read shared AI translations but not ask the provider for new ones. */
    reuseOnly?: boolean
    /** False while no AI provider is configured: shared translations stay readable, new ones cannot start. */
    providerEnabled?: boolean
  }>(),
  { providerEnabled: true },
)

const emit = defineEmits<{
  toggle: []
  'update:layout': [layout: ParallelLayout]
  'update:targetLang': [code: string]
  'update:syncScroll': [value: boolean]
  'update:activeTab': [tab: ParallelTab]
}>()

const { t } = useI18n()
const bookTranslationsOpen = ref(false)

function handleToggle() {
  emit('toggle')
}

function handleLayout(layout: ParallelLayout) {
  emit('update:layout', layout)
}

function handleTargetLang(code: string) {
  emit('update:targetLang', code)
}

function handleSyncScroll(value: boolean) {
  emit('update:syncScroll', value)
}

function showOriginal() {
  emit('update:activeTab', 'original')
}

function showTranslation() {
  emit('update:activeTab', 'translation')
}

function openBookTranslations() {
  bookTranslationsOpen.value = true
}

function setBookTranslationsOpen(open: boolean) {
  bookTranslationsOpen.value = open
}
</script>

<template>
  <div class="flex items-center gap-1">
    <div
      v-if="showTabs"
      role="tablist"
      :aria-label="t('reader.parallel.tabsLabel')"
      class="flex h-7 items-center rounded-md bg-muted p-0.5 text-[11px] font-medium"
    >
      <button
        type="button"
        role="tab"
        :aria-selected="activeTab === 'original'"
        class="h-6 rounded px-2 transition-colors"
        :class="activeTab === 'original' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'"
        @click="showOriginal"
      >
        {{ t('reader.parallel.tabs.original') }}
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="activeTab === 'translation'"
        class="h-6 rounded px-2 transition-colors"
        :class="activeTab === 'translation' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'"
        @click="showTranslation"
      >
        {{ t('reader.parallel.tabs.translation') }}
      </button>
    </div>

    <Popover>
      <PopoverTrigger as-child>
        <button
          class="viewer-btn"
          :class="enabled ? '!text-primary' : ''"
          :aria-label="t('reader.parallel.menuLabel')"
          :title="t('reader.parallel.menuLabel')"
          data-testid="parallel-menu-trigger"
        >
          <Languages :size="18" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        :side-offset="10"
        class="w-72 max-w-[calc(100vw-1rem)] space-y-4 rounded-xl border-border bg-card p-4 shadow-2xl"
      >
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="text-sm font-semibold text-foreground">{{ t('reader.parallel.title') }}</p>
            <p class="mt-0.5 text-xs text-muted-foreground">{{ t('reader.parallel.subtitle') }}</p>
          </div>
          <ToggleSwitch :model-value="enabled" :aria-label="t('reader.parallel.toggle')" @update:model-value="handleToggle" />
        </div>

        <p v-if="reuseOnly" class="rounded-md bg-muted/60 px-2.5 py-2 text-xs leading-snug text-muted-foreground" data-testid="parallel-reuse-only">
          {{ t('translationFiles.aiShared.menuHint') }}
        </p>

        <TranslationLanguagePicker
          id="parallel-target-language"
          :model-value="targetLang"
          :languages="languages"
          @update:model-value="handleTargetLang"
        />
        <ParallelLayoutToggle :model-value="layout" :is-desktop="isDesktop" :paged-source="pagedSource" @update:model-value="handleLayout" />

        <label v-if="!pagedSource" class="flex items-center justify-between gap-3 text-sm text-foreground">
          <span>{{ t('reader.parallel.syncScroll') }}</span>
          <ToggleSwitch :model-value="syncScroll" :aria-label="t('reader.parallel.syncScroll')" @update:model-value="handleSyncScroll" />
        </label>

        <button
          type="button"
          v-if="!pagedSource"
          class="flex w-full items-center gap-2 rounded-md border border-border px-3 py-2 text-sm text-foreground transition-colors hover:bg-muted"
          @click="openBookTranslations"
        >
          <BookCopy class="size-4 text-muted-foreground" aria-hidden="true" />
          {{ t('reader.bookTranslations.open') }}
        </button>
      </PopoverContent>
    </Popover>

    <Sheet v-if="!pagedSource" :open="bookTranslationsOpen" @update:open="setBookTranslationsOpen">
      <SheetContent side="right" class="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{{ t('reader.bookTranslations.title') }}</SheetTitle>
          <SheetDescription>{{ t('reader.bookTranslations.subtitle') }}</SheetDescription>
        </SheetHeader>
        <div class="px-4 pb-6">
          <BookTranslationsPanel
            :book-id="bookId"
            :file-id="fileId"
            :page-count="pageCount"
            :size-bytes="sizeBytes"
            :languages="languages"
            :provider-enabled="providerEnabled"
          />
        </div>
      </SheetContent>
    </Sheet>
  </div>
</template>
