/**
 * Wire types for `/api/v1/intro` (SPEC SCRUM-129 §4).
 *
 * They mirror `packages/types/src/intro.ts` from the BE patch field for field, so the client builds
 * on its own while the shared contract is still being reviewed. Once both land, these become plain
 * re-exports of `@bookorbit/types` without touching any caller.
 */

export type IntroSectionKey = 'banner' | 'history' | 'spirituality' | 'vietnam' | 'saints' | 'media' | 'links'
export type IntroCommunityKind = 'nu' | 'nam' | 'dong-ba'
export type IntroSaintRank = 'thanh' | 'chan-phuoc'

export interface IntroImageRef {
  id: string
  alt: string
}

export interface IntroScheduleItem {
  label: string
  value: string
}

export interface IntroAction {
  label: string
  target: string
}

export interface IntroMilestoneItem {
  id: string
  year: string
  text: string
  icon: string
}

export interface IntroBannerSection {
  visible: boolean
  pageTitle: string
  badge: string
  title: string
  quote: string
  quoteSource: string
  summary: string
  image: IntroImageRef | null
  primaryAction: IntroAction
  secondaryAction: IntroAction
  milestones: IntroMilestoneItem[]
}

export interface IntroSectionBase {
  visible: boolean
  title: string
  subtitle: string
}

export interface IntroHistoryPeriodItem {
  id: string
  period: string
  title: string
  body: string
  footnote: string
  icon: string
}

export interface IntroHistorySection extends IntroSectionBase {
  action: { label: string; url: string } | null
  periods: IntroHistoryPeriodItem[]
}

export interface IntroPillarItem {
  id: string
  title: string
  body: string
  footnote?: string
  icon: string
}

export interface IntroSpiritualitySection extends IntroSectionBase {
  pillars: IntroPillarItem[]
}

export interface IntroPageCommunitySummary {
  id: string
  kind: IntroCommunityKind
  tag: string
  rowLabel: string
  name: string
  place: string
  body: string
}

export interface IntroPageCommunity extends IntroPageCommunitySummary {
  kicker: string
  image: IntroImageRef | null
  founded: string | null
  patron: string | null
  diocese: string | null
  history: string | null
  schedule: IntroScheduleItem[]
  address: string | null
  contact: string | null
}

export interface IntroVietnamSection<Item = IntroPageCommunity> extends IntroSectionBase {
  items: Item[]
}

export interface IntroSaintItem {
  id: string
  name: string
  shortName: string | null
  rank: IntroSaintRank
  years: string | null
  feast: string | null
  role: string
  bio: string
  featured: boolean
  source: string
  image: IntroImageRef | null
}

/** The reader response drops the internal `source` note. */
export type IntroReadSaintItem = Omit<IntroSaintItem, 'source'> & { source?: string }

export interface IntroSaintsSection<Item = IntroSaintItem> extends IntroSectionBase {
  items: Item[]
}

export interface IntroGalleryItem {
  id: string
  image: IntroImageRef
  figcaption: string
}

export interface IntroFlower {
  id: string
  saint: string
  quote: string
  years: string | null
  feast: string | null
  num: string | null
}

export interface IntroMediaSectionValue {
  visible: boolean
  title: string
  subtitle: string
  galleryEnabled: boolean
  flowerEnabled: boolean
  gallery: IntroGalleryItem[]
  flowerTitle: string
  flowerKicker: string
  flowers: IntroFlower[]
}

export interface IntroLinkItem {
  id: string
  label: string
  url: string
}

export interface IntroLinksSection {
  visible: boolean
  items: IntroLinkItem[]
}

/** Admin snapshot: all seven keys, hidden ones included, full community details. */
export interface IntroSections {
  banner: IntroBannerSection
  history: IntroHistorySection
  spirituality: IntroSpiritualitySection
  vietnam: IntroVietnamSection
  saints: IntroSaintsSection
  media: IntroMediaSectionValue
  links: IntroLinksSection
}

export interface IntroSnapshot {
  revision: number
  sections: IntroSections
}

/** Reader snapshot: only visible keys, community summaries, no fallback links. */
export interface IntroReadSections {
  banner?: IntroBannerSection
  history?: IntroHistorySection
  spirituality?: IntroSpiritualitySection
  vietnam?: IntroVietnamSection<IntroPageCommunitySummary>
  saints?: IntroSaintsSection<IntroReadSaintItem>
  media?: IntroMediaSectionValue
}

export interface IntroReadSnapshot {
  revision: number
  sections: IntroReadSections
}

export interface IntroCommunityResponse {
  revision: number
  item: IntroPageCommunity
}

export interface IntroMediaAsset {
  id: string
  width: number
  height: number
  bytes: number
}

export interface IntroMediaPage {
  items: IntroMediaAsset[]
  total: number
}
