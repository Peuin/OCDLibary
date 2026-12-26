import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import PdfNoteMarkerLayer from '../components/PdfNoteMarkerLayer.vue'

vi.mock('@embedpdf/core/vue', () => ({
  useDocumentState: () => ref({ scale: 2 }),
}))

describe('PdfNoteMarkerLayer', () => {
  it('places a dot at the end of each noted highlight, scaled to the page, with the note as tooltip', async () => {
    const longNote = `Dòng một\n${'x'.repeat(200)}`
    const wrapper = mount(PdfNoteMarkerLayer, {
      props: { documentId: 'doc-1', markers: [{ id: 3, pageIndex: 0, x: 40, y: 15, color: '#38BDF8', note: longNote }] },
    })

    const dot = wrapper.get('[data-testid="pdf-note-marker"]')
    expect(dot.attributes('style')).toContain('left: 82px')
    expect(dot.attributes('style')).toContain('top: 30px')
    expect(dot.attributes('title')).toMatch(/^Dòng một x+…$/)
    expect(dot.attributes('title')!.length).toBe(118)

    await dot.trigger('click')
    expect(wrapper.emitted('open')).toEqual([[3]])
  })
})
