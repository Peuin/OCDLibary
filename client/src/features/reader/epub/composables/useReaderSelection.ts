import { ref } from 'vue'
import type { SelectionDetail } from './useFoliateSelection'

const MENU_HALF_WIDTH = 160
const MENU_SPACE_BELOW = 220

export function useReaderSelection() {
  /** The inline note composer next to the selected text. */
  const visible = ref(false)
  const position = ref({ x: 0, y: 0 })
  const showBelow = ref(false)
  const text = ref('')
  const cfi = ref<string | null>(null)
  const selectionRange = ref<Range | null>(null)
  const overlappingAnnotationId = ref<number | null>(null)
  const showNoteDialog = ref(false)
  const noteText = ref('')
  /** The note the composer started from, so only a real change is saved. */
  const noteInitial = ref('')
  /** The right-click menu with the other selection tools. */
  const menuVisible = ref(false)
  const menuPosition = ref({ x: 0, y: 0 })
  const menuShowBelow = ref(true)

  function show(detail: SelectionDetail, overlappingId: number | null = null, initialNote = '') {
    text.value = detail.text
    cfi.value = detail.cfi ?? null
    selectionRange.value = detail.range ?? null
    position.value = { x: detail.popupPosition.x, y: detail.popupPosition.y }
    showBelow.value = detail.popupPosition.showBelow
    overlappingAnnotationId.value = overlappingId
    noteText.value = initialNote
    noteInitial.value = initialNote
    menuVisible.value = false
    visible.value = true
  }

  /** Moves the composer to a refreshed selection without touching the note being written. */
  function reposition(detail: SelectionDetail) {
    selectionRange.value = detail.range ?? selectionRange.value
    position.value = { x: detail.popupPosition.x, y: detail.popupPosition.y }
    showBelow.value = detail.popupPosition.showBelow
  }

  function dismiss() {
    visible.value = false
    menuVisible.value = false
  }

  function openMenu(x: number, y: number) {
    menuPosition.value = { x: Math.max(MENU_HALF_WIDTH, Math.min(x, window.innerWidth - MENU_HALF_WIDTH)), y }
    menuShowBelow.value = y < window.innerHeight - MENU_SPACE_BELOW
    menuVisible.value = true
  }

  function closeMenu() {
    menuVisible.value = false
  }

  function openNoteDialog(initialNote = '') {
    noteText.value = initialNote
    showNoteDialog.value = true
    dismiss()
  }

  return {
    visible,
    position,
    showBelow,
    text,
    cfi,
    selectionRange,
    overlappingAnnotationId,
    showNoteDialog,
    noteText,
    noteInitial,
    menuVisible,
    menuPosition,
    menuShowBelow,
    show,
    reposition,
    dismiss,
    openMenu,
    closeMenu,
    openNoteDialog,
  }
}
