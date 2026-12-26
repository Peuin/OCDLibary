import { describe, expect, it, vi } from 'vitest'
import { useFoliateAnnotations } from '../useFoliateAnnotations'

describe('useFoliateAnnotations', () => {
  it('stores style metadata and calls view.addAnnotation for single add', () => {
    const view = { addAnnotation: vi.fn<(arg: { value: string }) => void>() }
    const anns = useFoliateAnnotations()

    anns.addAnnotation(view, 'epubcfi(/6/2)', '#38BDF8', 'underline')

    expect(anns.annotationStyleMap.get('epubcfi(/6/2)')).toEqual({ color: '#38BDF8', style: 'underline' })
    expect(view.addAnnotation).toHaveBeenCalledWith({ value: 'epubcfi(/6/2)' })
  })

  it('adds and deletes multiple annotations against foliate view', () => {
    const view = {
      addAnnotation: vi.fn<(arg: { value: string }) => void>(),
      deleteAnnotation: vi.fn<(arg: { value: string }) => void>(),
    }
    const anns = useFoliateAnnotations()

    anns.addAnnotations(view, [
      { cfi: 'epubcfi(/6/4)', color: '#4ADE80', style: 'highlight' },
      { cfi: 'epubcfi(/6/6)', color: '#FB923C', style: 'strikethrough' },
    ])
    anns.deleteAnnotation(view, 'epubcfi(/6/4)')

    expect(view.addAnnotation).toHaveBeenCalledTimes(2)
    expect(view.deleteAnnotation).toHaveBeenCalledWith({ value: 'epubcfi(/6/4)' })
    expect(anns.annotationStyleMap.has('epubcfi(/6/4)')).toBe(false)
    expect(anns.annotationStyleMap.get('epubcfi(/6/6)')).toEqual({ color: '#FB923C', style: 'strikethrough' })
  })

  it('redraws an existing annotation by deleting then re-adding it with updated style metadata', () => {
    const view = {
      addAnnotation: vi.fn<(arg: { value: string }) => void>(),
      deleteAnnotation: vi.fn<(arg: { value: string }) => void>(),
    }
    const anns = useFoliateAnnotations()

    anns.addAnnotation(view, 'epubcfi(/6/4)', '#FACC15', 'highlight')
    view.addAnnotation.mockClear()

    anns.redrawAnnotation(view, 'epubcfi(/6/4)', '#38BDF8', 'underline')

    expect(anns.annotationStyleMap.get('epubcfi(/6/4)')).toEqual({ color: '#38BDF8', style: 'underline' })
    expect(view.deleteAnnotation).toHaveBeenCalledWith({ value: 'epubcfi(/6/4)' })
    expect(view.addAnnotation).toHaveBeenCalledWith({ value: 'epubcfi(/6/4)' })
    expect(view.deleteAnnotation.mock.invocationCallOrder[0]!).toBeLessThan(view.addAnnotation.mock.invocationCallOrder[0]!)
  })

  it('re-adds all known annotations after renderer reload', () => {
    vi.useFakeTimers()
    const view = { addAnnotation: vi.fn<(arg: { value: string }) => void>() }
    const anns = useFoliateAnnotations()

    anns.addAnnotation(null, 'epubcfi(/6/8)', '#FACC15', 'highlight')
    anns.addAnnotation(null, 'epubcfi(/6/10)', '#F472B6', 'squiggly')

    anns.reAddAll(view)
    vi.advanceTimersByTime(100)

    expect(view.addAnnotation).toHaveBeenCalledWith({ value: 'epubcfi(/6/8)' })
    expect(view.addAnnotation).toHaveBeenCalledWith({ value: 'epubcfi(/6/10)' })
    expect(view.addAnnotation).toHaveBeenCalledTimes(2)

    vi.useRealTimers()
  })

  it('re-adds only the annotations for the newly attached section', () => {
    const anns = useFoliateAnnotations()
    anns.addAnnotations(null, [
      { cfi: 'one', color: 'red', style: 'highlight' },
      { cfi: 'two', color: 'blue', style: 'underline' },
    ])
    const view = { resolveCFI: (cfi: string) => ({ index: cfi === 'one' ? 1 : 2 }), addAnnotation: vi.fn<(annotation: { value: string }) => void>() }
    anns.reAddAll(view, 2)
    expect(view.addAnnotation).toHaveBeenCalledExactlyOnceWith({ value: 'two' })
    anns.deleteAnnotation(null, 'two')
    view.addAnnotation.mockClear()
    anns.reAddAll(view, 2)
    expect(view.addAnnotation).not.toHaveBeenCalled()
  })

  it('hydrates draw callback using stored style/color', () => {
    const anns = useFoliateAnnotations()
    const draw = vi.fn<(drawer: unknown, options: { color: string }) => void>()

    anns.addAnnotation(null, 'epubcfi(/6/12)', '#FB923C', 'underline')
    anns.handleDrawAnnotationEvent(
      new CustomEvent('draw-annotation', {
        detail: {
          draw,
          annotation: { value: 'epubcfi(/6/12)' },
        },
      }),
    )

    expect(draw).toHaveBeenCalledTimes(1)
    expect(draw).toHaveBeenCalledWith(expect.any(Function), { color: '#FB923C' })

    const drawer = draw.mock.calls[0]?.[0] as (rects: DOMRectList, opts?: { color?: string }) => SVGElement
    const rects = [{ left: 1, top: 2, bottom: 8, width: 10, height: 6 }] as unknown as DOMRectList
    const node = drawer(rects, { color: '#FB923C' })
    expect(node.tagName.toLowerCase()).toBe('g')
    expect(node.getAttribute('fill')).toBe('#FB923C')
  })

  it('adds a small note dot after the last line of a highlight that has a note', () => {
    const anns = useFoliateAnnotations()
    const view = { addAnnotation: vi.fn<(a: unknown) => void>(), deleteAnnotation: vi.fn<(a: unknown) => void>() }
    anns.addAnnotation(view, 'epubcfi(/6/12)', '#38BDF8', 'highlight')
    anns.addAnnotation(view, 'epubcfi(/6/14)', '#FB923C', 'underline')
    view.addAnnotation.mockClear()

    anns.setNoteMarkers(view, ['epubcfi(/6/12)'])
    // Only the highlight whose marker changed is redrawn.
    expect(view.deleteAnnotation).toHaveBeenCalledTimes(1)
    expect(view.addAnnotation).toHaveBeenCalledWith({ value: 'epubcfi(/6/12)' })

    const draw = vi.fn<(drawer: unknown, options: { color: string }) => void>()
    anns.handleDrawAnnotationEvent(new CustomEvent('draw-annotation', { detail: { draw, annotation: { value: 'epubcfi(/6/12)' } } }))
    const drawer = draw.mock.calls[0]?.[0] as (rects: DOMRectList, opts?: { color?: string }) => SVGElement
    const rects = [
      { left: 1, top: 2, right: 11, bottom: 8, width: 10, height: 6 },
      { left: 1, top: 10, right: 31, bottom: 16, width: 30, height: 6 },
    ] as unknown as DOMRectList
    const dot = drawer(rects, { color: '#38BDF8' }).querySelector('[data-note-marker]')
    expect(dot?.getAttribute('cx')).toBe('35.5')
    expect(dot?.getAttribute('fill')).toBe('#38BDF8')

    const plainDraw = vi.fn<(drawer: unknown, options: { color: string }) => void>()
    anns.handleDrawAnnotationEvent(new CustomEvent('draw-annotation', { detail: { draw: plainDraw, annotation: { value: 'epubcfi(/6/14)' } } }))
    const plainDrawer = plainDraw.mock.calls[0]![0] as (rects: DOMRectList, opts?: { color?: string }) => SVGElement
    const plain = plainDrawer(rects, { color: '#FB923C' })
    expect(plain.querySelector('[data-note-marker]')).toBeNull()

    view.deleteAnnotation.mockClear()
    anns.setNoteMarkers(view, [])
    expect(view.deleteAnnotation).toHaveBeenCalledWith({ value: 'epubcfi(/6/12)' })
  })
})
