import type { RouteLocationRaw } from 'vue-router'
import type { ContentSearchHit, ContentSearchItem } from '@bookorbit/types'

export function buildContentHitRoute(item: ContentSearchItem, hit: ContentSearchHit): RouteLocationRaw {
  const format = item.format.toLowerCase()
  if (hit.location.type === 'pdf') {
    return {
      name: 'reader',
      params: { bookId: item.bookId, fileId: item.bookFileId },
      query: {
        format,
        page: String(hit.location.pageIndex + 1),
        contentCharIndex: String(hit.location.charIndex),
        contentCharCount: String(hit.location.charCount),
      },
    }
  }
  if (hit.location.type === 'epub') {
    return {
      name: 'reader',
      params: { bookId: item.bookId, fileId: item.bookFileId },
      query: {
        format,
        contentSpineIndex: String(hit.location.spineIndex),
        contentQuote: hit.location.quote,
      },
    }
  }
  return { name: 'book-detail', params: { bookId: item.bookId } }
}
