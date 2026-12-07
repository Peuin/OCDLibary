<script lang="ts">
export interface SelectionLookupRequest {
  action: 'define' | 'translate'
  text: string
  position: { x: number; y: number; showBelow: boolean }
}
</script>

<script setup lang="ts">
import type { BatchSelectionOptions } from '../../epub/composables/useTranslation'
import DictionaryPopover from '../../epub/components/DictionaryPopover.vue'
import TranslationPopover from '../../epub/components/TranslationPopover.vue'
import TranslationSheet from '../../epub/components/TranslationSheet.vue'

defineProps<{ request: SelectionLookupRequest | null; language: string; batch?: BatchSelectionOptions }>()
const emit = defineEmits<{ close: [] }>()
const isTouchDevice = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0)

function handleClose() {
  emit('close')
}
</script>

<template>
  <DictionaryPopover v-if="request?.action === 'define'" :word="request.text" :position="request.position" :lang="language" @close="handleClose" />
  <TranslationSheet v-else-if="request && isTouchDevice" :text="request.text" :batch="batch" @close="handleClose" />
  <TranslationPopover v-else-if="request" :text="request.text" :batch="batch" :position="request.position" @close="handleClose" />
</template>
