<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Collection } from '@bookorbit/types'
import EntityContextMenu from '@/components/EntityContextMenu.vue'
import { canMutateCollection } from '../lib/collection-access'

const props = defineProps<{
  collection: Collection | null
  position: { x: number; y: number } | null
}>()

const emit = defineEmits<{
  edit: [collection: Collection]
  close: []
}>()

const { t } = useI18n()
const canEdit = computed(() => canMutateCollection(props.collection))

const menuPosition = computed(() => (props.collection && canEdit.value ? props.position : null))

function handleEdit() {
  if (!props.collection || !canEdit.value) return
  emit('edit', props.collection)
}

function handleClose() {
  emit('close')
}
</script>

<template>
  <EntityContextMenu :position="menuPosition" :label="t('views.collection.editCollection')" @edit="handleEdit" @close="handleClose" />
</template>
