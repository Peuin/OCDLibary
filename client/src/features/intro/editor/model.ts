export type IntroSectionKey = 'banner' | 'history' | 'spirituality' | 'vietnam' | 'saints' | 'media' | 'links'
export type IntroImageRef = { id: string; alt: string }
export interface IntroScheduleItem {
  label: string
  value: string
}
export interface IntroPageCommunitySummary {
  id: string
  kind: 'nu' | 'nam' | 'dong-ba'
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
export interface IntroSectionBase {
  visible: boolean
  title: string
  subtitle: string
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
  primaryAction: { label: string; target: string }
  secondaryAction: { label: string; target: string }
  milestones: Array<{ id: string; year: string; text: string; icon: string }>
}
export interface IntroSnapshot {
  revision: number
  sections: {
    banner: IntroBannerSection
    history: IntroSectionBase & {
      action: { label: string; url: string } | null
      periods: Array<{
        id: string
        period: string
        title: string
        body: string
        footnote: string
        icon: string
      }>
    }
    spirituality: IntroSectionBase & {
      pillars: Array<{
        id: string
        title: string
        body: string
        footnote?: string
        icon: string
      }>
    }
    vietnam: IntroSectionBase & { items: IntroPageCommunity[] }
    saints: IntroSectionBase & {
      items: Array<{
        id: string
        name: string
        shortName: string | null
        rank: 'thanh' | 'chan-phuoc'
        years: string | null
        feast: string | null
        role: string
        bio: string
        featured: boolean
        source: string
        image: IntroImageRef | null
      }>
    }
    media: {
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
    links: {
      visible: boolean
      items: Array<{ id: string; label: string; url: string }>
    }
  }
}
export type Sections = IntroSnapshot['sections']
export const keys = ['banner', 'history', 'spirituality', 'vietnam', 'saints', 'media', 'links'] as const
export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value))
