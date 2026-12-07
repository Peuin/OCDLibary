<script setup lang="ts">
import { BookA, Languages } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

defineProps<{ disabled?: boolean; hideTranslation?: boolean }>()
const emit = defineEmits<{ translate: []; define: [] }>()
const { t } = useI18n()

function handleTranslate() {
  emit('translate')
}

function handleDefine() {
  emit('define')
}
</script>

<template>
  <Tooltip v-if="!hideTranslation">
    <TooltipTrigger as-child>
      <button
        type="button"
        class="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        :aria-label="t('reader.selection.translate')"
        :disabled="disabled"
        @click="handleTranslate"
      >
        <Languages :size="15" />
      </button>
    </TooltipTrigger>
    <TooltipContent>{{ t('reader.selection.translate') }}</TooltipContent>
  </Tooltip>

  <Tooltip>
    <TooltipTrigger as-child>
      <button
        type="button"
        class="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        :aria-label="t('reader.selection.define')"
        :disabled="disabled"
        @click="handleDefine"
      >
        <BookA :size="15" />
      </button>
    </TooltipTrigger>
    <TooltipContent>{{ t('reader.selection.define') }}</TooltipContent>
  </Tooltip>
</template>
