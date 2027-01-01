<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { FileStack } from '@lucide/vue'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select } from '@/components/ui/select'
import type { TranslationFile } from '../api/translation-files.types'
import type { TranslationFileTab, TranslationSource } from '../composables/useTranslationFileReader'
import { languageLabel } from '../composables/useTranslationFiles'

const props = defineProps<{
  bookId: number
  source: TranslationSource
  aiAvailable: boolean
  files: TranslationFile[]
  canUpload: boolean
  selectedId: string | null
  showTabs: boolean
  activeTab: TranslationFileTab
}>()

const emit = defineEmits<{
  'update:source': [source: TranslationSource]
  select: [id: string]
  'update:activeTab': [tab: TranslationFileTab]
}>()

const { t } = useI18n()

const selected = computed(() => props.files.find((file) => file.id === props.selectedId) ?? props.files[0] ?? null)
const languages = computed(() => [...new Set(props.files.map((file) => file.language))])
const editions = computed(() => props.files.filter((file) => file.language === selected.value?.language))
const filesRoute = computed(() => ({ name: 'book-detail', params: { bookId: props.bookId }, query: { tab: 'files' } }))

const options = computed(() => [
  { value: 'off' as const, label: t('translationFiles.source.off'), disabled: false, hint: null },
  {
    value: 'ai' as const,
    label: t('translationFiles.source.ai'),
    disabled: !props.aiAvailable,
    hint: props.aiAvailable ? null : t('translationFiles.source.aiUnavailable'),
  },
  {
    value: 'file' as const,
    label: t('translationFiles.source.file'),
    disabled: props.files.length === 0,
    hint: props.files.length === 0 ? t('translationFiles.source.fileEmpty') : null,
  },
])

function choose(value: TranslationSource, disabled: boolean) {
  if (disabled || value === props.source) return
  emit('update:source', value)
}

function handleLanguage(value: string | number) {
  const file = props.files.find((item) => item.language === String(value))
  if (file) emit('select', file.id)
}

function handleEdition(value: string | number) {
  emit('select', String(value))
}

function editionLabel(file: TranslationFile): string {
  return file.label || file.originalName
}

function showOriginal() {
  emit('update:activeTab', 'original')
}

function showTranslation() {
  emit('update:activeTab', 'translation')
}
</script>

<template>
  <div class="flex items-center gap-1">
    <div
      v-if="showTabs"
      role="tablist"
      :aria-label="t('reader.parallel.tabsLabel')"
      class="flex h-7 items-center rounded-md bg-muted p-0.5 text-[11px] font-medium"
      data-testid="translation-file-tabs"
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
          :class="source === 'file' ? '!text-primary' : ''"
          :aria-label="t('translationFiles.source.menuLabel')"
          :title="t('translationFiles.source.menuLabel')"
          data-testid="translation-source-trigger"
        >
          <FileStack :size="18" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        :side-offset="10"
        class="w-72 max-w-[calc(100vw-1rem)] space-y-4 rounded-xl border-border bg-card p-4 shadow-2xl"
      >
        <div>
          <p class="text-sm font-semibold text-foreground">{{ t('translationFiles.source.title') }}</p>
          <p class="mt-0.5 text-xs text-muted-foreground">{{ t('translationFiles.source.subtitle') }}</p>
        </div>

        <div role="radiogroup" :aria-label="t('translationFiles.source.title')" class="flex flex-col gap-1" data-testid="translation-source-options">
          <button
            v-for="option in options"
            :key="option.value"
            type="button"
            role="radio"
            :aria-checked="source === option.value"
            :aria-disabled="option.disabled ? 'true' : undefined"
            class="flex w-full flex-col items-start rounded-md border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="[
              source === option.value ? 'border-primary bg-primary/5 font-medium text-foreground' : 'border-border text-foreground hover:bg-muted',
              option.disabled ? 'cursor-not-allowed opacity-60' : '',
            ]"
            :data-testid="`translation-source-${option.value}`"
            @click="choose(option.value, option.disabled)"
          >
            <span>{{ option.label }}</span>
            <span v-if="option.hint" class="mt-0.5 text-xs font-normal text-muted-foreground">{{ option.hint }}</span>
          </button>
        </div>

        <template v-if="files.length > 0 && selected">
          <div v-if="languages.length > 1" class="space-y-1.5">
            <label for="translation-file-language" class="text-xs font-medium text-muted-foreground">{{
              t('translationFiles.source.language')
            }}</label>
            <Select
              id="translation-file-language"
              :model-value="selected.language"
              data-testid="translation-file-language"
              @update:model-value="handleLanguage"
            >
              <option v-for="code in languages" :key="code" :value="code">{{ languageLabel(code) }}</option>
            </Select>
          </div>
          <div v-if="editions.length > 1" class="space-y-1.5">
            <label for="translation-file-edition" class="text-xs font-medium text-muted-foreground">{{ t('translationFiles.source.edition') }}</label>
            <Select
              id="translation-file-edition"
              :model-value="selected.id"
              data-testid="translation-file-edition"
              @update:model-value="handleEdition"
            >
              <option v-for="file in editions" :key="file.id" :value="file.id">{{ editionLabel(file) }}</option>
            </Select>
          </div>
          <p v-if="languages.length <= 1 && editions.length <= 1" class="text-xs text-muted-foreground">
            {{ t('translationFiles.source.single', { language: languageLabel(selected.language), edition: editionLabel(selected) }) }}
          </p>
        </template>

        <RouterLink
          v-if="canUpload"
          :to="filesRoute"
          class="block text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-testid="translation-source-manage"
        >
          {{ files.length ? t('translationFiles.source.manage') : t('translationFiles.source.attachInFiles') }}
        </RouterLink>
      </PopoverContent>
    </Popover>
  </div>
</template>
