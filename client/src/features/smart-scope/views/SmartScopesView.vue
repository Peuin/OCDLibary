<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { entityMenuPosition } from '@/components/entity-index/entity-menu-position'
import { useI18n } from 'vue-i18n'
import type { SmartScope } from '@bookorbit/types'
import EntityContextMenu from '@/components/EntityContextMenu.vue'
import EntityIndexView, { type EntityIndexItem } from '@/components/entity-index/EntityIndexView.vue'
import CreateSmartScopeDialog from '@/features/smart-scope/components/CreateSmartScopeDialog.vue'
import SmartScopeEditorPanel from '@/features/smart-scope/components/SmartScopeEditorPanel.vue'
import { useSmartScopes } from '@/features/smart-scope/composables/useSmartScopes'

defineOptions({ name: 'SmartScopesView' })

const { t } = useI18n()
const { bookScopes, loading, fetchSmartScopes } = useSmartScopes()

const createOpen = ref(false)
const contextMenuScope = ref<SmartScope | null>(null)
const contextMenuPosition = ref<{ x: number; y: number } | null>(null)
const editingScope = ref<SmartScope | null>(null)

function isScopeEditable(item: EntityIndexItem): boolean {
  return item.isOwner === true
}

function openCreate() {
  createOpen.value = true
}

function closeCreate() {
  createOpen.value = false
}

function closeContextMenu() {
  contextMenuScope.value = null
  contextMenuPosition.value = null
}

function openEditor() {
  editingScope.value = contextMenuScope.value
  closeContextMenu()
}

function closeEditor() {
  editingScope.value = null
}

function handleScopeContextMenu(item: EntityIndexItem, event: MouseEvent) {
  event.preventDefault()
  const scope = bookScopes.value.find((candidate) => candidate.id === item.id) ?? null
  if (scope?.isOwner !== true) {
    closeContextMenu()
    return
  }
  contextMenuScope.value = scope
  contextMenuPosition.value = entityMenuPosition(event)
}

async function onScopeSaved() {
  closeEditor()
  await fetchSmartScopes()
}

onMounted(() => {
  void fetchSmartScopes()
})
</script>

<template>
  <div class="h-full">
    <CreateSmartScopeDialog :open="createOpen" @close="closeCreate" />
    <SmartScopeEditorPanel :open="!!editingScope" :smartScope="editingScope" @close="closeEditor" @saved="onScopeSaved" />
    <EntityContextMenu :position="contextMenuPosition" :label="t('views.smartScope.edit')" @edit="openEditor" @close="closeContextMenu" />
    <EntityIndexView
      :title="t('titles.smartScopes')"
      title-icon="Aperture"
      fallback-icon="Aperture"
      :items="bookScopes"
      route-name="smartScope"
      :loading="loading"
      :search-placeholder="t('components.sidebar.filterSmartScopesPlaceholder')"
      :empty-title="t('components.sidebar.noSmartScopes')"
      :empty-hint="t('components.entityIndex.smartScopesEmptyHint')"
      can-add
      :add-label="t('components.sidebar.newSmartScope')"
      :item-editable="isScopeEditable"
      @add="openCreate"
      @item-contextmenu="handleScopeContextMenu"
    />
  </div>
</template>
