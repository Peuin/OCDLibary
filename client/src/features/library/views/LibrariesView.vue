<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { entityMenuPosition } from '@/components/entity-index/entity-menu-position'
import { useI18n } from 'vue-i18n'
import EntityContextMenu from '@/components/EntityContextMenu.vue'
import EntityIndexView, { type EntityIndexItem } from '@/components/entity-index/EntityIndexView.vue'
import LibraryCreatorModal from '@/features/library/components/LibraryCreatorModal.vue'
import { useLibraries } from '@/features/library/composables/useLibraries'
import { useLibraryCreationRedirect } from '@/features/library/composables/useLibraryCreationRedirect'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import type { Library } from '@bookorbit/types'

defineOptions({ name: 'LibrariesView' })

const { t } = useI18n()
const { libraries, loading, fetchLibraries } = useLibraries()
const { hasPermission } = usePermissions()
const { handleLibraryCreated } = useLibraryCreationRedirect()

const createOpen = ref(false)
const contextMenuLibrary = ref<Library | null>(null)
const contextMenuPosition = ref<{ x: number; y: number } | null>(null)
const editingLibrary = ref<Library | null>(null)
const canManageLibraries = computed(() => hasPermission('manage_libraries'))

/** Podcast libraries have their own index; listing them here would route them to the book view. */
const bookLibraries = computed(() => libraries.value.filter((library) => library.type !== 'podcasts'))

function isLibraryEditable(item: EntityIndexItem): boolean {
  return canManageLibraries.value && item.accessLevel === 'owner'
}

function openCreate() {
  createOpen.value = true
}

function closeCreate() {
  createOpen.value = false
}

function closeContextMenu() {
  contextMenuLibrary.value = null
  contextMenuPosition.value = null
}

function openEditor() {
  editingLibrary.value = contextMenuLibrary.value
  closeContextMenu()
}

function closeEditor() {
  editingLibrary.value = null
}

function handleLibraryContextMenu(item: EntityIndexItem, event: MouseEvent) {
  event.preventDefault()
  const library = libraries.value.find((candidate) => candidate.id === item.id) ?? null
  if (!canManageLibraries.value || library?.accessLevel !== 'owner') {
    closeContextMenu()
    return
  }
  contextMenuLibrary.value = library
  contextMenuPosition.value = entityMenuPosition(event)
}

async function onLibrarySaved(library: Library) {
  if (editingLibrary.value) {
    closeEditor()
    await fetchLibraries()
    return
  }
  createOpen.value = false
  await handleLibraryCreated(library)
}

onMounted(() => {
  void fetchLibraries()
})
</script>

<template>
  <div class="h-full">
    <LibraryCreatorModal v-if="createOpen" initial-type="books" @close="closeCreate" @saved="onLibrarySaved" />
    <LibraryCreatorModal v-if="editingLibrary" :library="editingLibrary" @close="closeEditor" @saved="onLibrarySaved" />
    <EntityContextMenu
      :position="contextMenuPosition"
      :label="t('settings.admin.libraries.editLibrary')"
      @edit="openEditor"
      @close="closeContextMenu"
    />
    <EntityIndexView
      :title="t('titles.libraries')"
      title-icon="BookCopy"
      fallback-icon="BookCopy"
      :items="bookLibraries"
      route-name="library"
      :loading="loading"
      :search-placeholder="t('components.sidebar.filterLibrariesPlaceholder')"
      :empty-title="t('components.sidebar.noLibraries')"
      :empty-hint="t('components.entityIndex.librariesEmptyHint')"
      :can-add="canManageLibraries"
      :add-label="t('components.sidebar.newLibrary')"
      :item-editable="isLibraryEditable"
      @add="openCreate"
      @item-contextmenu="handleLibraryContextMenu"
    />
  </div>
</template>
