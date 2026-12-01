import { computed, ref, watch, type MaybeRefOrGetter, toValue } from 'vue'
import { useDocumentState, useRegistry } from '@embedpdf/core/vue'
import type { Rect } from '@embedpdf/models'
import { extractContentHitRects, type PdfContentHitRange } from '../lib/content-hit'

export function usePdfContentHit(documentId: MaybeRefOrGetter<string>, hit: MaybeRefOrGetter<PdfContentHitRange | null>) {
  const { registry } = useRegistry()
  const documentState = useDocumentState(documentId)
  const rects = ref<Rect[]>([])
  const loading = ref(false)
  let sequence = 0

  watch(
    [() => documentState.value?.document, () => toValue(hit)],
    async ([document, currentHit]) => {
      const current = ++sequence
      rects.value = []
      if (!document || !currentHit) return
      const engine = registry.value?.getEngine()
      const page = document.pages[currentHit.pageIndex]
      if (!engine || !page) return

      loading.value = true
      try {
        const glyphs = await engine.getPageGlyphs(document, page).toPromise()
        if (current !== sequence) return
        rects.value = extractContentHitRects(glyphs, currentHit)
      } catch {
        if (current === sequence) rects.value = []
      } finally {
        if (current === sequence) loading.value = false
      }
    },
    { immediate: true },
  )

  const scrollTarget = computed(() => {
    const first = rects.value[0]
    const currentHit = toValue(hit)
    if (!first || !currentHit) return null
    return {
      pageNumber: currentHit.pageIndex + 1,
      pageCoordinates: { x: first.origin.x, y: first.origin.y },
      behavior: 'auto' as const,
      alignX: 50,
      alignY: 30,
    }
  })

  return { rects, loading, scrollTarget }
}
