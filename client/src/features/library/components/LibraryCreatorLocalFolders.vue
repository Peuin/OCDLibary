<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { FolderHeart, Plus, Trash2 } from '@lucide/vue'
import { useLibraryFolderSelection } from '../composables/useLibraryFolderSelection'
import FolderPickerModal from './FolderPickerModal.vue'

const { t } = useI18n()

const props = defineProps<{
  localFolders: string[]
}>()

const emit = defineEmits<{
  'update:localFolders': [value: string[]]
  'update:pickerOpen': [value: boolean]
}>()

const { pickerOpen, openPicker, closePicker, addBrowsedFolders, removeFolder } = useLibraryFolderSelection({
  folders: () => props.localFolders,
  updateFolders: (folders) => emit('update:localFolders', folders),
  updatePickerOpen: (open) => emit('update:pickerOpen', open),
})
</script>

<template>
  <section class="space-y-3 px-6 pb-6" aria-labelledby="local-folders-title">
    <div class="flex items-center gap-2">
      <h4 id="local-folders-title" class="text-sm font-semibold text-foreground">{{ t('library.creator.folders.local.title') }}</h4>
      <span class="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
        {{ localFolders.length > 0 ? localFolders.length : t('library.creator.folders.local.optional') }}
      </span>
    </div>
    <p class="text-sm text-muted-foreground">{{ t('library.creator.folders.local.description') }}</p>

    <button
      v-if="localFolders.length === 0"
      type="button"
      class="flex min-h-20 w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/15 px-5 py-3 text-center transition-colors hover:border-primary/50 hover:bg-muted/40"
      @click="openPicker"
    >
      <span class="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <FolderHeart :size="19" />
      </span>
      <span>
        <span class="block text-sm font-semibold text-foreground">{{ t('library.creator.folders.local.addTitle') }}</span>
        <span class="mt-1 block text-sm text-muted-foreground">{{ t('library.creator.folders.local.addDescription') }}</span>
      </span>
    </button>

    <template v-else>
      <div class="overflow-hidden rounded-lg border border-border bg-card divide-y divide-border">
        <div v-for="folder in localFolders" :key="folder" class="flex min-h-12 items-center gap-2.5 px-3 py-2">
          <FolderHeart :size="16" class="shrink-0 text-primary" />
          <p class="min-w-0 flex-1 truncate font-mono text-[13px] text-foreground" :title="folder">{{ folder }}</p>
          <button
            type="button"
            class="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
            :aria-label="t('library.creator.folders.local.remove', { folder })"
            @click="removeFolder(folder)"
          >
            <Trash2 :size="16" />
          </button>
        </div>
      </div>
      <button
        type="button"
        class="flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
        @click="openPicker"
      >
        <Plus :size="16" />
        {{ t('library.creator.folders.local.add') }}
      </button>
    </template>
  </section>

  <FolderPickerModal v-if="pickerOpen" :selected-paths="localFolders" @select="addBrowsedFolders" @close="closePicker" />
</template>
