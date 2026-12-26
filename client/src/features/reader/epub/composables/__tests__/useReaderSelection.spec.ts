import { describe, expect, it } from 'vitest'
import { useReaderSelection } from '../useReaderSelection'

describe('useReaderSelection', () => {
  it('shows selection popup with provided details and clears overlapping id when not given', () => {
    const selection = useReaderSelection()
    selection.overlappingAnnotationId.value = 99

    selection.show({
      text: 'Selected text',
      cfi: 'epubcfi(/6/2)',
      range: null,
      popupPosition: { x: 120, y: 240, showBelow: true },
    })

    expect(selection.visible.value).toBe(true)
    expect(selection.text.value).toBe('Selected text')
    expect(selection.cfi.value).toBe('epubcfi(/6/2)')
    expect(selection.position.value).toEqual({ x: 120, y: 240 })
    expect(selection.showBelow.value).toBe(true)
    expect(selection.overlappingAnnotationId.value).toBeNull()
  })

  it('sets overlappingAnnotationId when passed to show()', () => {
    const selection = useReaderSelection()

    selection.show(
      {
        text: 'Highlighted text',
        cfi: 'epubcfi(/6/4!/4/2,/1:0,/1:10)',
        range: null,
        popupPosition: { x: 100, y: 200, showBelow: false },
      },
      42,
    )

    expect(selection.visible.value).toBe(true)
    expect(selection.overlappingAnnotationId.value).toBe(42)
  })

  it('dismisses popup and opens note dialog with provided note body', () => {
    const selection = useReaderSelection()
    selection.visible.value = true
    selection.noteText.value = 'old note'

    selection.openNoteDialog('existing note')

    expect(selection.showNoteDialog.value).toBe(true)
    expect(selection.noteText.value).toBe('existing note')
    expect(selection.visible.value).toBe(false)

    selection.dismiss()
    expect(selection.visible.value).toBe(false)
  })

  it('starts the composer from the given note and keeps it when the same selection moves', () => {
    const selection = useReaderSelection()
    const detail = { text: 'Quote', cfi: 'epubcfi(/6/2)', range: null, popupPosition: { x: 10, y: 20, showBelow: true } }

    selection.show(detail, 5, 'saved note')
    expect(selection.noteText.value).toBe('saved note')
    expect(selection.noteInitial.value).toBe('saved note')

    selection.noteText.value = 'edited'
    selection.reposition({ ...detail, popupPosition: { x: 50, y: 60, showBelow: false } })
    expect(selection.noteText.value).toBe('edited')
    expect(selection.position.value).toEqual({ x: 50, y: 60 })
    expect(selection.showBelow.value).toBe(false)
  })

  it('opens the right-click menu inside the window and closes it with the composer', () => {
    const selection = useReaderSelection()
    selection.show({ text: 'Quote', cfi: 'epubcfi(/6/2)', range: null, popupPosition: { x: 10, y: 20, showBelow: true } })

    selection.openMenu(5, 100)
    expect(selection.menuVisible.value).toBe(true)
    expect(selection.menuPosition.value.x).toBe(160)
    expect(selection.menuShowBelow.value).toBe(true)

    selection.openMenu(window.innerWidth, window.innerHeight - 10)
    expect(selection.menuPosition.value.x).toBe(window.innerWidth - 160)
    expect(selection.menuShowBelow.value).toBe(false)

    selection.closeMenu()
    expect(selection.menuVisible.value).toBe(false)
    expect(selection.visible.value).toBe(true)

    selection.openMenu(300, 300)
    selection.dismiss()
    expect(selection.menuVisible.value).toBe(false)
    expect(selection.visible.value).toBe(false)
  })
})
