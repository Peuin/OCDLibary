/**
 * Public props of the read components the editor preview reuses (SCRUM-133). Kept in a plain module
 * so `import type { CommunityDialogProps } from '@/features/intro/components/introComponentProps'`
 * works from any file without reaching into an SFC.
 */
import type { IntroImageRef, IntroMediaSectionValue, IntroPageCommunity, IntroPageCommunitySummary } from '../api/introTypes'
import type { IntroGalleryFigure } from '../composables/useIntroMedia'

export type IntroImageUrlResolver = (image: IntroImageRef) => string

export interface CommunityDialogProps {
  /** Whether the dialog is shown. It starts closed and only opens on a user action. */
  open: boolean
  /** Row data already on the page; shown at once and kept when details are missing. */
  summary: IntroPageCommunitySummary | null
  /** Full details from `GET /communities/:id`, or the editor draft for a preview. */
  detail: IntroPageCommunity | null
  /** `loading` shows a quiet notice, `error` shows `error` with a retry button. */
  status?: 'idle' | 'loading' | 'ready' | 'error'
  error?: string | null
  /** Image URL for the hero. Defaults to the reader endpoint; the editor passes the admin preview. */
  imageUrl?: IntroImageUrlResolver
  /** Element focused again on close, normally the row that opened the dialog. */
  returnFocus?: HTMLElement | null
}

export interface IntroMediaSectionProps {
  media: IntroMediaSectionValue
  /** Section number in the heading, 5 on the read page. */
  number?: number
  /** Changing it sends "Đổi hoa" back to the first flower: the snapshot revision, or a preview token. */
  resetKey?: string | number | null
  /**
   * Unused since the gallery mirrors Settings → Hình ảnh (its figures carry their own URLs). Kept
   * optional so existing callers such as the editor preview still type-check.
   */
  imageUrl?: IntroImageUrlResolver
  /**
   * Figures to show instead of loading Settings → Hình ảnh, for a caller that already holds that
   * list (the editor preview). Left out or null: the section loads the library itself.
   */
  galleryFigures?: readonly IntroGalleryFigure[] | null
}
