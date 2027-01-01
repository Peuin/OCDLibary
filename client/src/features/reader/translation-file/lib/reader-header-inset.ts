export interface ReaderHeaderState {
  isPinned: boolean
  headerVisible: boolean
  /** The tap-zone guide hides the header while it is open. */
  tapZonesOpen: boolean
}

/**
 * The EPUB reader's header is `position: fixed` over the page. The original EPUB keeps its text clear of it
 * through its own page margins, but the translation pane has a toolbar at its top edge, so it has to start
 * below a pinned header. An unpinned header only shows for a moment, so the pane stays flush with the top.
 */
export function reserveReaderHeaderSpace(state: ReaderHeaderState): boolean {
  return state.isPinned && state.headerVisible && !state.tapZonesOpen
}
