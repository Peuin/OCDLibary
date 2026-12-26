import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import PdfDocumentViewport from '../components/PdfDocumentViewport.vue'

const passthroughStub = (testId: string) =>
  defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      return () => h('div', { ...attrs, 'data-testid': testId }, slots.default?.())
    },
  })

const layerStub = (testId: string) =>
  defineComponent({
    inheritAttrs: false,
    setup(_, { attrs }) {
      return () => h('div', { ...attrs, 'data-testid': testId })
    },
  })

describe('PdfDocumentViewport', () => {
  it('keeps rotation outside the sized pointer layer so page backdrops fill at every zoom', () => {
    const wrapper = mount(PdfDocumentViewport, {
      props: { documentId: 'doc-1' },
      global: {
        stubs: {
          GlobalPointerProvider: passthroughStub('global-pointer'),
          Viewport: passthroughStub('viewport'),
          ZoomGestureWrapper: passthroughStub('zoom-wrapper'),
          Scroller: defineComponent({
            setup(_, { slots }) {
              return () => h('div', { 'data-testid': 'scroller' }, slots.default?.({ page: { pageIndex: 3 } }))
            },
          }),
          Rotate: passthroughStub('rotate'),
          PagePointerProvider: passthroughStub('page-pointer'),
          RenderLayer: layerStub('render'),
          TilingLayer: layerStub('tiling'),
          PdfSearchHighlightLayer: layerStub('search'),
          SelectionLayer: layerStub('selection'),
          AnnotationLayer: layerStub('annotation'),
        },
      },
    })

    const rotate = wrapper.get('[data-testid="rotate"]')
    const pointer = rotate.get('[data-testid="page-pointer"]')

    expect(pointer.get('[data-testid="render"]').attributes('scale')).toBe('0.5')
    expect(pointer.find('[data-testid="tiling"]').exists()).toBe(true)
    expect(pointer.get('[data-testid="search"]').attributes('page-index')).toBe('3')
  })

  it('adds the note marker layer only to pages that have notes and forwards a marker click', async () => {
    const markerLayer = defineComponent({
      props: { markers: { type: Array, required: true } },
      emits: ['open'],
      setup(props, { emit }) {
        return () => h('button', { 'data-testid': 'note-markers', 'data-count': props.markers.length, onClick: () => emit('open', 7) })
      },
    })
    const wrapper = mount(PdfDocumentViewport, {
      props: {
        documentId: 'doc-1',
        noteMarkers: [
          { id: 7, pageIndex: 3, x: 10, y: 20, color: '#FACC15', note: 'a' },
          { id: 8, pageIndex: 4, x: 10, y: 20, color: '#FACC15', note: 'b' },
        ],
      },
      global: {
        stubs: {
          GlobalPointerProvider: passthroughStub('global-pointer'),
          Viewport: passthroughStub('viewport'),
          ZoomGestureWrapper: passthroughStub('zoom-wrapper'),
          Scroller: defineComponent({
            setup(_, { slots }) {
              return () => h('div', [slots.default?.({ page: { pageIndex: 3 } }), slots.default?.({ page: { pageIndex: 5 } })])
            },
          }),
          Rotate: passthroughStub('rotate'),
          PagePointerProvider: passthroughStub('page-pointer'),
          RenderLayer: layerStub('render'),
          TilingLayer: layerStub('tiling'),
          PdfSearchHighlightLayer: layerStub('search'),
          SelectionLayer: layerStub('selection'),
          AnnotationLayer: layerStub('annotation'),
          PdfNoteMarkerLayer: markerLayer,
        },
      },
    })

    const layers = wrapper.findAll('[data-testid="note-markers"]')
    expect(layers).toHaveLength(1)
    expect(layers[0]!.attributes('data-count')).toBe('1')
    await layers[0]!.trigger('click')
    expect(wrapper.emitted('openNote')).toEqual([[7]])
  })
})
