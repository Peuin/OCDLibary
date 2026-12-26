export interface AnnotationEntry {
  color: string
  style: string
}

const NOTE_MARKER_RADIUS = 3.5

export function useFoliateAnnotations() {
  const annotationStyleMap = new Map<string, AnnotationEntry>()
  const noteMarkerCfis = new Set<string>()

  function createSVG(tag: string): SVGElement {
    return document.createElementNS('http://www.w3.org/2000/svg', tag)
  }

  function getDrawFunction(style: string) {
    switch (style) {
      case 'underline':
        return (rects: DOMRectList, { color = 'red' }: { color?: string } = {}) => {
          const g = createSVG('g')
          g.setAttribute('fill', color)
          for (const { left, bottom, width } of Array.from(rects)) {
            const el = createSVG('rect')
            el.setAttribute('x', String(left))
            el.setAttribute('y', String(bottom - 2))
            el.setAttribute('height', '2')
            el.setAttribute('width', String(width))
            g.append(el)
          }
          return g
        }
      case 'strikethrough':
        return (rects: DOMRectList, { color = 'red' }: { color?: string } = {}) => {
          const g = createSVG('g')
          g.setAttribute('fill', color)
          for (const { left, top, bottom, width } of Array.from(rects)) {
            const el = createSVG('rect')
            el.setAttribute('x', String(left))
            el.setAttribute('y', String((top + bottom) / 2))
            el.setAttribute('height', '2')
            el.setAttribute('width', String(width))
            g.append(el)
          }
          return g
        }
      case 'invert':
        return (rects: DOMRectList, { color = '#FFFFFF' }: { color?: string } = {}) => {
          const g = createSVG('g')
          g.setAttribute('fill', color)
          ;(g as SVGElement).style.mixBlendMode = 'difference'
          for (const { left, top, height, width } of Array.from(rects)) {
            const el = createSVG('rect')
            el.setAttribute('x', String(left))
            el.setAttribute('y', String(top))
            el.setAttribute('height', String(height))
            el.setAttribute('width', String(width))
            g.append(el)
          }
          return g
        }
      case 'squiggly':
        return (rects: DOMRectList, { color = 'red' }: { color?: string } = {}) => {
          const g = createSVG('g')
          g.setAttribute('fill', 'none')
          g.setAttribute('stroke', color)
          g.setAttribute('stroke-width', '2')
          const block = 3
          for (const { left, bottom, width } of Array.from(rects)) {
            const el = createSVG('path')
            const n = Math.round(width / block / 1.5)
            const inline = width / n
            const ls = Array.from({ length: n }, (_, i) => `l${inline} ${i % 2 ? block : -block}`).join('')
            el.setAttribute('d', `M${left} ${bottom}${ls}`)
            g.append(el)
          }
          return g
        }
      default:
        return (rects: DOMRectList, { color = 'yellow' }: { color?: string } = {}) => {
          const g = createSVG('g')
          g.setAttribute('fill', color)
          ;(g as SVGElement).style.opacity = '0.3'
          ;(g as SVGElement).style.mixBlendMode = 'multiply'
          for (const { left, top, height, width } of Array.from(rects)) {
            const el = createSVG('rect')
            el.setAttribute('x', String(left))
            el.setAttribute('y', String(top))
            el.setAttribute('height', String(height))
            el.setAttribute('width', String(width))
            g.append(el)
          }
          return g
        }
    }
  }

  function addAnnotation(view: unknown, cfi: string, color = '#FACC15', style = 'highlight') {
    annotationStyleMap.set(cfi, { color, style })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(view as any)?.addAnnotation?.({ value: cfi })
  }

  function addAnnotations(view: unknown, anns: { cfi: string; color: string; style: string }[]) {
    for (const ann of anns) {
      annotationStyleMap.set(ann.cfi, { color: ann.color, style: ann.style })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ;(view as any)?.addAnnotation?.({ value: ann.cfi })
    }
  }

  function deleteAnnotation(view: unknown, cfi: string) {
    annotationStyleMap.delete(cfi)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(view as any)?.deleteAnnotation?.({ value: cfi })
  }

  function redrawAnnotation(view: unknown, cfi: string, color: string, style: string) {
    annotationStyleMap.set(cfi, { color, style })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(view as any)?.deleteAnnotation?.({ value: cfi })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(view as any)?.addAnnotation?.({ value: cfi })
  }

  function reAddAll(view: unknown, index?: number) {
    const target = view as { resolveCFI?: (cfi: string) => { index: number }; addAnnotation?: (annotation: { value: string }) => unknown } | null
    for (const [cfi] of annotationStyleMap) {
      if (index !== undefined && target?.resolveCFI?.(cfi)?.index !== index) continue
      void target?.addAnnotation?.({ value: cfi })
    }
  }

  /** Wraps a highlight drawing with a small dot after its last line, so notes are visible while reading. */
  function withNoteMarker(drawFn: (rects: DOMRectList, options?: { color?: string }) => SVGElement) {
    return (rects: DOMRectList, options: { color?: string } = {}) => {
      const g = createSVG('g')
      g.append(drawFn(rects, options))
      const list = Array.from(rects)
      const last = list[list.length - 1]
      if (!last) return g
      const dot = createSVG('circle')
      dot.setAttribute('cx', String(last.right + NOTE_MARKER_RADIUS + 1))
      dot.setAttribute('cy', String(last.top + NOTE_MARKER_RADIUS))
      dot.setAttribute('r', String(NOTE_MARKER_RADIUS))
      dot.setAttribute('fill', options.color ?? '#FACC15')
      dot.setAttribute('stroke', '#ffffff')
      dot.setAttribute('stroke-width', '1')
      dot.setAttribute('data-note-marker', 'true')
      g.append(dot)
      return g
    }
  }

  function handleDrawAnnotationEvent(e: CustomEvent) {
    const { draw, annotation } = e.detail ?? {}
    if (!draw || !annotation?.value) return
    const stored = annotationStyleMap.get(annotation.value)
    if (!stored) return
    const drawFn = getDrawFunction(stored.style)
    draw(noteMarkerCfis.has(annotation.value) ? withNoteMarker(drawFn) : drawFn, { color: stored.color })
  }

  /** Marks which highlights carry a note and redraws only the ones whose marker changed. */
  function setNoteMarkers(view: unknown, cfis: Iterable<string>) {
    const next = new Set(cfis)
    const changed = [...next].filter((cfi) => !noteMarkerCfis.has(cfi))
    for (const cfi of noteMarkerCfis) if (!next.has(cfi)) changed.push(cfi)
    noteMarkerCfis.clear()
    for (const cfi of next) noteMarkerCfis.add(cfi)
    for (const cfi of changed) {
      const stored = annotationStyleMap.get(cfi)
      if (stored) redrawAnnotation(view, cfi, stored.color, stored.style)
    }
  }

  return {
    annotationStyleMap,
    getDrawFunction,
    addAnnotation,
    addAnnotations,
    deleteAnnotation,
    redrawAnnotation,
    reAddAll,
    handleDrawAnnotationEvent,
    setNoteMarkers,
    noteMarkerCfis,
  }
}
