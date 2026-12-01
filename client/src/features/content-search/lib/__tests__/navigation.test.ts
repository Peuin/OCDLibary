import { describe, expect, it } from 'vitest'
import type { ContentSearchItem } from '@bookorbit/types'
import { buildContentHitRoute } from '../navigation'

const item: ContentSearchItem = { bookId: 7, bookFileId: 70, title: 'Book', authors: [], format: 'EPUB', score: 1, hits: [] }

describe('buildContentHitRoute', () => {
  it('maps zero-based PDF hit pages to the one-based reader page query', () => {
    expect(
      buildContentHitRoute(
        { ...item, format: 'pdf' },
        { chunkId: 1, snippet: '', location: { type: 'pdf', pageIndex: 4, charIndex: 100, charCount: 20 } },
      ),
    ).toEqual({
      name: 'reader',
      params: { bookId: 7, fileId: 70 },
      query: { format: 'pdf', page: '5', contentCharIndex: '100', contentCharCount: '20' },
    })
  })

  it('maps EPUB hits to spine and quote reader query parameters', () => {
    expect(
      buildContentHitRoute(item, { chunkId: 1, snippet: '', location: { type: 'epub', spineIndex: 8, charOffset: 20, quote: 'lòng thương xót' } }),
    ).toEqual({
      name: 'reader',
      params: { bookId: 7, fileId: 70 },
      query: { format: 'epub', contentSpineIndex: '8', contentQuote: 'lòng thương xót' },
    })
  })

  it('falls back to the book detail route for plain text hits', () => {
    expect(buildContentHitRoute(item, { chunkId: 1, snippet: '', location: { type: 'txt', charOffset: 20 } })).toEqual({
      name: 'book-detail',
      params: { bookId: 7 },
    })
  })
})
