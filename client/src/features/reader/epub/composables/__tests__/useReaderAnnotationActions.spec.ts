import { ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type { Annotation } from '../useAnnotations'
import { useReaderAnnotationActions } from '../useReaderAnnotationActions'

function makeAnnotation(overrides: Partial<Annotation> = {}): Annotation {
  return {
    id: 42,
    bookId: 9,
    cfi: 'epubcfi(/6/4!/4/2,/1:0,/1:10)',
    jumpFileId: 33,
    pageno: null,
    text: 'Selected text',
    color: '#FACC15',
    style: 'highlight',
    note: null,
    chapterTitle: 'Intro',
    origin: 'web',
    positionStatus: 'exact',
    chapterIndex: null,
    highlightedAt: '2026-01-01T00:00:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function makeHarness(initialAnnotations: Annotation[] = []) {
  const annotationItems = ref<Annotation[]>(initialAnnotations)
  const create = vi.fn<() => Promise<Annotation | null>>()
  const update = vi.fn<() => Promise<Annotation | null>>()
  const addAnnotation = vi.fn<(cfi: string, color: string, style: string) => void>()
  const redrawAnnotation = vi.fn<(cfi: string, color: string, style: string) => void>()

  const selection = {
    text: ref('Selected text'),
    cfi: ref<string | null>('epubcfi(/6/4!/4/2,/1:0,/1:10)'),
    overlappingAnnotationId: ref<number | null>(null),
    showNoteDialog: ref(false),
    noteText: ref(''),
    noteInitial: ref(''),
    visible: ref(false),
    dismiss: vi.fn<() => void>(() => {
      selection.visible.value = false
    }),
    openNoteDialog: vi.fn<(initialNote?: string) => void>((initialNote = '') => {
      selection.noteText.value = initialNote
      selection.showNoteDialog.value = true
      selection.dismiss()
    }),
  }

  const actions = useReaderAnnotationActions({
    bookId: 9,
    fileId: 33,
    chapterTitle: ref('Intro'),
    annotations: {
      annotations: annotationItems,
      create,
      update,
    },
    selection,
    addAnnotation,
    redrawAnnotation,
  })

  return { actions, annotationItems, create, update, addAnnotation, redrawAnnotation, selection }
}

describe('useReaderAnnotationActions', () => {
  it('creates and draws a new highlight when the selection does not overlap an existing annotation', async () => {
    const created = makeAnnotation({ id: 99, color: '#38BDF8', style: 'underline' })
    const { actions, create, update, addAnnotation, redrawAnnotation, selection } = makeHarness()
    create.mockResolvedValueOnce(created)

    await actions.handleHighlight('#38BDF8', 'underline')

    expect(create).toHaveBeenCalledWith(9, {
      cfi: 'epubcfi(/6/4!/4/2,/1:0,/1:10)',
      bookFileId: 33,
      text: 'Selected text',
      color: '#38BDF8',
      style: 'underline',
      note: null,
      chapterTitle: 'Intro',
    })
    expect(update).not.toHaveBeenCalled()
    expect(addAnnotation).toHaveBeenCalledWith(created.cfi, '#38BDF8', 'underline')
    expect(redrawAnnotation).not.toHaveBeenCalled()
    expect(selection.dismiss).toHaveBeenCalledTimes(1)
  })

  it('updates and redraws an existing annotation instead of creating a duplicate', async () => {
    const existing = makeAnnotation({ id: 42, color: '#FACC15', style: 'highlight' })
    const updated = makeAnnotation({ id: 42, color: '#F472B6', style: 'squiggly' })
    const { actions, create, update, addAnnotation, redrawAnnotation, selection } = makeHarness([existing])
    selection.overlappingAnnotationId.value = 42
    update.mockResolvedValueOnce(updated)

    await actions.handleHighlight('#F472B6', 'squiggly')

    expect(update).toHaveBeenCalledWith(9, 42, { color: '#F472B6', style: 'squiggly' })
    expect(create).not.toHaveBeenCalled()
    expect(addAnnotation).not.toHaveBeenCalled()
    expect(redrawAnnotation).toHaveBeenCalledWith(updated.cfi, '#F472B6', 'squiggly')
    expect(selection.dismiss).toHaveBeenCalledTimes(1)
  })

  it('saves a note onto an existing annotation without changing its drawn style', async () => {
    const existing = makeAnnotation({ id: 42, note: 'old note' })
    const updated = makeAnnotation({ id: 42, note: 'edited note' })
    const { actions, create, update, redrawAnnotation, selection } = makeHarness([existing])
    selection.overlappingAnnotationId.value = 42
    selection.showNoteDialog.value = true
    selection.noteText.value = 'draft'
    update.mockResolvedValueOnce(updated)

    await actions.handleSaveNote('edited note')

    expect(update).toHaveBeenCalledWith(9, 42, { note: 'edited note' })
    expect(create).not.toHaveBeenCalled()
    expect(redrawAnnotation).not.toHaveBeenCalled()
    expect(selection.showNoteDialog.value).toBe(false)
    expect(selection.noteText.value).toBe('')
  })

  it('creates a default highlight with the saved note when annotating new text', async () => {
    const created = makeAnnotation({ id: 99, note: 'new note' })
    const { actions, create, update, addAnnotation, selection } = makeHarness()
    selection.showNoteDialog.value = true
    selection.noteText.value = 'draft'
    create.mockResolvedValueOnce(created)

    await actions.handleSaveNote('new note')

    expect(create).toHaveBeenCalledWith(9, expect.objectContaining({ color: '#FACC15', style: 'highlight', note: 'new note' }))
    expect(update).not.toHaveBeenCalled()
    expect(addAnnotation).toHaveBeenCalledWith(created.cfi, '#FACC15', 'highlight')
    expect(selection.showNoteDialog.value).toBe(false)
    expect(selection.noteText.value).toBe('')
  })

  it('opens the note dialog with the existing annotation note when available', () => {
    const existing = makeAnnotation({ id: 42, note: 'old note' })
    const { actions, selection } = makeHarness([existing])
    selection.overlappingAnnotationId.value = 42

    actions.handleOpenNoteDialog()

    expect(selection.openNoteDialog).toHaveBeenCalledWith('old note')
    expect(selection.noteText.value).toBe('old note')
    expect(selection.showNoteDialog.value).toBe(true)
  })

  it('keeps the note dialog and text open when creating a noted highlight fails', async () => {
    const { actions, create, addAnnotation, selection } = makeHarness()
    selection.showNoteDialog.value = true
    selection.noteText.value = 'Dòng 1\nDòng 2'
    create.mockResolvedValueOnce(null)

    const ok = await actions.handleSaveNote('Dòng 1\nDòng 2')

    expect(ok).toBe(false)
    expect(addAnnotation).not.toHaveBeenCalled()
    expect(selection.showNoteDialog.value).toBe(true)
    expect(selection.noteText.value).toBe('Dòng 1\nDòng 2')
    expect(actions.noteSaveFailed.value).toBe(true)
    expect(actions.noteSaving.value).toBe(false)
  })

  it('keeps the note dialog open when updating an existing note fails or throws, then saves on retry', async () => {
    const existing = makeAnnotation({ id: 42, note: 'old note' })
    const updated = makeAnnotation({ id: 42, note: 'edited note' })
    const { actions, update, selection } = makeHarness([existing])
    selection.overlappingAnnotationId.value = 42
    selection.showNoteDialog.value = true
    selection.noteText.value = 'edited note'
    update.mockRejectedValueOnce(new Error('offline'))

    expect(await actions.handleSaveNote('edited note')).toBe(false)
    expect(selection.showNoteDialog.value).toBe(true)
    expect(selection.noteText.value).toBe('edited note')
    expect(actions.noteSaveFailed.value).toBe(true)

    update.mockResolvedValueOnce(updated)
    expect(await actions.handleSaveNote('edited note')).toBe(true)
    expect(selection.showNoteDialog.value).toBe(false)
    expect(selection.noteText.value).toBe('')
    expect(actions.noteSaveFailed.value).toBe(false)
  })

  it('ignores a second save while the first one is still running', async () => {
    const created = makeAnnotation({ id: 99, note: 'new note' })
    const { actions, create, selection } = makeHarness()
    selection.showNoteDialog.value = true
    let resolveCreate: (value: Annotation | null) => void = () => {}
    create.mockImplementationOnce(
      () =>
        new Promise<Annotation | null>((resolve) => {
          resolveCreate = resolve
        }),
    )

    const first = actions.handleSaveNote('new note')
    expect(actions.noteSaving.value).toBe(true)
    expect(await actions.handleSaveNote('new note')).toBe(false)
    resolveCreate(created)

    expect(await first).toBe(true)
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('closes and clears the note on cancel, but not while saving', async () => {
    const { actions, create, selection } = makeHarness()
    selection.showNoteDialog.value = true
    selection.noteText.value = 'draft'
    let resolveCreate: (value: Annotation | null) => void = () => {}
    create.mockImplementationOnce(
      () =>
        new Promise<Annotation | null>((resolve) => {
          resolveCreate = resolve
        }),
    )

    const pending = actions.handleSaveNote('draft')
    actions.handleCancelNote()
    expect(selection.showNoteDialog.value).toBe(true)
    resolveCreate(null)
    await pending

    actions.handleCancelNote()
    expect(selection.showNoteDialog.value).toBe(false)
    expect(selection.noteText.value).toBe('')
    expect(actions.noteSaveFailed.value).toBe(false)
  })

  describe('inline note composer', () => {
    it('closes an untouched composer without saving anything', async () => {
      const { actions, create, update, selection } = makeHarness()
      selection.visible.value = true

      await expect(actions.commitInlineNote()).resolves.toBe(true)

      expect(create).not.toHaveBeenCalled()
      expect(update).not.toHaveBeenCalled()
      expect(selection.visible.value).toBe(false)
    })

    it('creates a highlight with the typed note when the composer closes', async () => {
      const { actions, create, addAnnotation, selection } = makeHarness()
      create.mockResolvedValueOnce(makeAnnotation({ id: 7, note: 'Dòng 1\nDòng 2' }))
      selection.visible.value = true
      selection.noteText.value = 'Dòng 1\nDòng 2'

      await expect(actions.commitInlineNote()).resolves.toBe(true)

      expect(create).toHaveBeenCalledWith(9, expect.objectContaining({ note: 'Dòng 1\nDòng 2', color: '#FACC15', style: 'highlight' }))
      expect(addAnnotation).toHaveBeenCalledTimes(1)
      expect(selection.visible.value).toBe(false)
      expect(selection.noteText.value).toBe('')
    })

    it('keeps the composer and the text open when saving fails', async () => {
      const { actions, create, selection } = makeHarness()
      create.mockResolvedValueOnce(null)
      selection.visible.value = true
      selection.noteText.value = 'Không được mất'

      await expect(actions.commitInlineNote()).resolves.toBe(false)

      expect(selection.visible.value).toBe(true)
      expect(selection.noteText.value).toBe('Không được mất')
      expect(actions.noteSaveFailed.value).toBe(true)
    })

    it('updates only the note of an existing highlight when it changed', async () => {
      const existing = makeAnnotation({ note: 'cũ' })
      const { actions, update, selection } = makeHarness([existing])
      update.mockResolvedValueOnce(makeAnnotation({ note: 'mới' }))
      selection.visible.value = true
      selection.overlappingAnnotationId.value = 42
      selection.noteInitial.value = 'cũ'
      selection.noteText.value = 'cũ'
      expect(actions.hasInlineNoteChange()).toBe(false)

      selection.noteText.value = 'mới'
      await expect(actions.commitInlineNote()).resolves.toBe(true)

      expect(update).toHaveBeenCalledWith(9, 42, { note: 'mới' })
      expect(selection.visible.value).toBe(false)
    })

    it('carries the draft into the large note dialog', () => {
      const { actions, selection } = makeHarness([makeAnnotation({ note: 'saved' })])
      selection.visible.value = true
      selection.overlappingAnnotationId.value = 42
      selection.noteText.value = 'draft in progress'

      actions.handleOpenNoteDialog()

      expect(selection.openNoteDialog).toHaveBeenCalledWith('draft in progress')
    })

    it('keeps the selection when a highlight fails so a typed note is not lost', async () => {
      const { actions, create, selection } = makeHarness()
      create.mockResolvedValueOnce(null)
      selection.visible.value = true

      await expect(actions.handleHighlight('#38BDF8', 'underline', 'note')).resolves.toBe(false)

      expect(selection.dismiss).not.toHaveBeenCalled()
    })
  })
})
