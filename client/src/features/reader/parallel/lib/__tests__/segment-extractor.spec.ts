import { describe, expect, it } from 'vitest'
import {
  appendInterleavedTranslation,
  applySegmentTranslation,
  blockStartRange,
  chunkForRequests,
  extractSegments,
  findAnchorBlock,
  isNodeInTranslation,
  isTranslatableText,
  normalizeSegmentText,
  relocateAnchorCfi,
  removeInterleavedTranslations,
  sourceTextOf,
  splitLongText,
  TRANSLATION_ATTR,
} from '../segment-extractor'

function parse(body: string): Document {
  return new DOMParser().parseFromString(`<html><head><title>t</title></head><body>${body}</body></html>`, 'text/html')
}

describe('normalizeSegmentText', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeSegmentText('  Hello \n\t  world  ')).toBe('Hello world')
  })
})

describe('isTranslatableText', () => {
  it('needs at least one letter in any script', () => {
    expect(isTranslatableText('Chapter')).toBe(true)
    expect(isTranslatableText('Chương một')).toBe(true)
    expect(isTranslatableText('第一章')).toBe(true)
    expect(isTranslatableText('42')).toBe(false)
    expect(isTranslatableText('* * *')).toBe(false)
    expect(isTranslatableText('- 3 -')).toBe(false)
  })
})

describe('extractSegments', () => {
  it('returns leaf blocks in document order with section-scoped ids', () => {
    const doc = parse('<h1>Title</h1><p>First   paragraph.</p><blockquote><p>Quoted</p></blockquote><ul><li>Item</li></ul>')
    const segments = extractSegments(doc, 3)

    expect(segments.map((segment) => [segment.id, segment.element.tagName.toLowerCase(), segment.text])).toEqual([
      ['3:0', 'h1', 'Title'],
      ['3:1', 'p', 'First paragraph.'],
      ['3:2', 'p', 'Quoted'],
      ['3:3', 'li', 'Item'],
    ])
  })

  it('keeps a container block when it has no nested block of its own', () => {
    const doc = parse(
      '<blockquote>Plain quote</blockquote><figure><img src="x"><figcaption>A caption</figcaption></figure><table><tr><td>Cell</td></tr></table>',
    )
    expect(extractSegments(doc, 0).map((segment) => segment.text)).toEqual(['Plain quote', 'A caption', 'Cell'])
  })

  it('skips the outer list item when it nests another list', () => {
    const doc = parse('<ul><li>Outer<ul><li>Inner</li></ul></li></ul>')
    expect(extractSegments(doc, 0).map((segment) => segment.text)).toEqual(['Inner'])
  })

  it('skips empty, numeric and ornamental blocks', () => {
    const doc = parse('<p>   </p><p>12</p><p>* * *</p><p>Real text</p>')
    const segments = extractSegments(doc, 1)
    expect(segments.map((segment) => segment.text)).toEqual(['Real text'])
    expect(segments[0]!.id).toBe('1:0')
  })

  it('reads text across inline markup', () => {
    const doc = parse('<p>She <em>really</em> <a href="#">meant</a> it.</p>')
    expect(extractSegments(doc, 0)[0]!.text).toBe('She really meant it.')
  })

  it('ignores interleaved translations already in the document', () => {
    const doc = parse('<p>Hello</p>')
    appendInterleavedTranslation(doc.querySelector('p')!, 'Xin chào')

    const segments = extractSegments(doc, 0)
    expect(segments).toHaveLength(1)
    expect(segments[0]!.text).toBe('Hello')
  })

  it('accepts an element as the root', () => {
    const doc = parse('<section id="a"><p>Inside</p></section><p>Outside</p>')
    expect(extractSegments(doc.getElementById('a')!, 0).map((segment) => segment.text)).toEqual(['Inside'])
  })
})

describe('applySegmentTranslation', () => {
  it('replaces a single text node in place, keeping its wrapper', () => {
    const doc = parse('<p><span class="x">Hello</span></p>')
    const p = doc.querySelector('p')!
    applySegmentTranslation(p, 'Xin chào')
    expect(p.innerHTML).toBe('<span class="x">Xin chào</span>')
  })

  it('falls back to plain text when the block has several text nodes', () => {
    const doc = parse('<p>She <em>really</em> meant it.</p>')
    const p = doc.querySelector('p')!
    applySegmentTranslation(p, 'Cô ấy thật sự có ý đó.')
    expect(p.innerHTML).toBe('Cô ấy thật sự có ý đó.')
    expect(p.tagName).toBe('P')
  })

  it('keeps the block element so CFIs computed on the original still resolve', () => {
    const doc = parse('<p id="one">One</p><p id="two">Two <b>bold</b></p>')
    const before = [...doc.body.children]
    for (const segment of extractSegments(doc, 0)) applySegmentTranslation(segment.element, `vi:${segment.text}`)
    expect([...doc.body.children]).toEqual(before)
  })
})

describe('interleaved translations', () => {
  it('appends one translation as the last child and updates it on repeat', () => {
    const doc = parse('<p>Hello <em>there</em></p>')
    const p = doc.querySelector('p')!
    appendInterleavedTranslation(p, 'Xin chào')
    appendInterleavedTranslation(p, 'Chào bạn')

    const inserted = p.querySelectorAll(`[${TRANSLATION_ATTR}]`)
    expect(inserted).toHaveLength(1)
    expect(inserted[0]!.tagName.toLowerCase()).toBe('p')
    expect(inserted[0]!.textContent).toBe('Chào bạn')
    expect(p.lastElementChild).toBe(inserted[0])
    expect(p.childNodes[0]!.nodeValue).toBe('Hello ')
  })

  it('knows whether a node sits inside an inserted translation', () => {
    const doc = parse('<p>Hello</p>')
    const p = doc.querySelector('p')!
    const inserted = appendInterleavedTranslation(p, 'Xin chào')
    expect(isNodeInTranslation(inserted.firstChild)).toBe(true)
    expect(isNodeInTranslation(p.firstChild)).toBe(false)
    expect(isNodeInTranslation(null)).toBe(false)
  })

  it('removes every inserted translation', () => {
    const doc = parse('<p>One</p><p>Two</p>')
    for (const segment of extractSegments(doc, 0)) appendInterleavedTranslation(segment.element, 'x')
    expect(removeInterleavedTranslations(doc)).toBe(2)
    expect(doc.body.innerHTML).toBe('<p>One</p><p>Two</p>')
    expect(sourceTextOf(doc.querySelector('p')!)).toBe('One')
  })
})

describe('splitLongText', () => {
  it('returns short text unchanged', () => {
    expect(splitLongText('Short.', 100)).toEqual(['Short.'])
  })

  it('splits at sentence ends without exceeding the limit', () => {
    const text = 'One two three. Four five six. Seven eight nine.'
    const pieces = splitLongText(text, 20)
    expect(pieces).toEqual(['One two three.', 'Four five six.', 'Seven eight nine.'])
    for (const piece of pieces) expect(piece.length).toBeLessThanOrEqual(20)
  })

  it('hard-cuts a sentence longer than the limit', () => {
    const pieces = splitLongText('a'.repeat(25), 10)
    expect(pieces).toEqual(['a'.repeat(10), 'a'.repeat(10), 'a'.repeat(5)])
  })
})

describe('chunkForRequests', () => {
  const item = (id: string, length: number) => ({ id, text: 'x'.repeat(length) })

  it('respects the item count limit', () => {
    const items = Array.from({ length: 5 }, (_, index) => item(String(index), 1))
    expect(chunkForRequests(items, 2, 1000).map((batch) => batch.length)).toEqual([2, 2, 1])
  })

  it('respects the character limit', () => {
    const items = [item('a', 6), item('b', 6), item('c', 3)]
    expect(chunkForRequests(items, 80, 10).map((batch) => batch.map((entry) => entry.id))).toEqual([['a'], ['b', 'c']])
  })

  it('returns no batches for no items', () => {
    expect(chunkForRequests([])).toEqual([])
  })
})

describe('findAnchorBlock', () => {
  function parse(html: string): Document {
    return new DOMParser().parseFromString(`<html><body>${html}</body></html>`, 'text/html')
  }

  it('keeps the same block after a shorter translation, where the old character offset no longer fits', () => {
    const doc = parse('<p>A long source paragraph that the translation will shorten.</p>')
    const paragraph = doc.querySelector('p')!
    const text = paragraph.firstChild!
    const block = findAnchorBlock(text)!

    applySegmentTranslation(paragraph, 'Ngắn.')

    expect(block).toBe(paragraph)
    expect(block.isConnected).toBe(true)
    // The pre-translation offset 40 is now out of bounds for the text.
    expect(paragraph.textContent!.length).toBeLessThan(40)
    const range = blockStartRange(block)
    expect(range.collapsed).toBe(true)
    expect(range.startContainer).toBe(paragraph)
    expect(range.startOffset).toBe(0)
  })

  it('keeps the segment when its inline markup is flattened by the translation', () => {
    const doc = parse('<p>Before <em>stressed</em> after</p>')
    const paragraph = doc.querySelector('p')!
    const inner = doc.querySelector('em')!.firstChild!
    const block = findAnchorBlock(inner)

    applySegmentTranslation(paragraph, 'Trước nhấn sau')

    expect(inner.isConnected).toBe(false)
    expect(block).toBe(paragraph)
    expect(block!.isConnected).toBe(true)
  })

  it('anchors a position inside an interleaved translation to its source block', () => {
    const doc = parse('<p>Hello</p>')
    const paragraph = doc.querySelector('p')!
    const translation = appendInterleavedTranslation(paragraph, 'Xin chào')
    expect(findAnchorBlock(translation.firstChild)).toBe(paragraph)
  })

  it('falls back to the nearest structural block, then the body', () => {
    const doc = parse('<div><span>loose text</span></div>text')
    expect(findAnchorBlock(doc.querySelector('span')!.firstChild)).toBe(doc.querySelector('div'))
    expect(findAnchorBlock(doc.body.lastChild)).toBe(doc.body)
    expect(findAnchorBlock(null)).toBeNull()
  })
})

describe('relocateAnchorCfi', () => {
  it('resolves the block start rather than the raw character offset', () => {
    const doc = parse('<p>First.</p><p>Second <em>block</em> here.</p>')
    const inner = doc.querySelector('em')!.firstChild!
    const range = doc.createRange()
    range.setStart(inner, 2)
    range.collapse(true)
    const calls: { index: number; container: Node; offset: number }[] = []
    const view = {
      getCFI: (index: number, r: Range) => {
        calls.push({ index, container: r.startContainer, offset: r.startOffset })
        return 'epubcfi(block)'
      },
    }

    expect(relocateAnchorCfi({ cfi: 'epubcfi(raw)', range, index: 4 }, view)).toBe('epubcfi(block)')
    expect(calls).toEqual([{ index: 4, container: doc.querySelectorAll('p')[1], offset: 0 }])
  })

  it('uses section.current when detail.index is absent', () => {
    const doc = parse('<p>Text</p>')
    const range = doc.createRange()
    range.setStart(doc.querySelector('p')!.firstChild!, 1)
    range.collapse(true)
    const indices: number[] = []
    const view = { getCFI: (index: number) => (indices.push(index), 'cfi') }

    expect(relocateAnchorCfi({ range, section: { current: 7 } }, view)).toBe('cfi')
    expect(indices).toEqual([7])
  })

  it('falls back to the raw CFI when no anchor can be resolved', () => {
    expect(relocateAnchorCfi({ cfi: 'epubcfi(raw)', index: 1 }, { getCFI: () => 'epubcfi(block)' })).toBe('epubcfi(raw)')
    const doc = parse('<p>Text</p>')
    const range = doc.createRange()
    range.setStart(doc.querySelector('p')!.firstChild!, 0)
    range.collapse(true)
    expect(relocateAnchorCfi({ cfi: 'epubcfi(raw)', range, index: 1 }, null)).toBe('epubcfi(raw)')
    expect(relocateAnchorCfi({ cfi: 'epubcfi(raw)', range, index: 1 }, { getCFI: () => null })).toBe('epubcfi(raw)')
    expect(
      relocateAnchorCfi(
        { cfi: 'epubcfi(raw)', range, index: 1 },
        {
          getCFI: () => {
            throw new Error('boom')
          },
        },
      ),
    ).toBe('epubcfi(raw)')
  })
})
