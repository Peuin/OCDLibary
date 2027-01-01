export type IntroSectionKey =
  | "banner"
  | "history"
  | "spirituality"
  | "vietnam"
  | "saints"
  | "media"
  | "links";
export type IntroImageRef = { id: string; alt: string };
export interface IntroScheduleItem {
  label: string;
  value: string;
}
export interface IntroPageCommunitySummary {
  id: string;
  kind: "nu" | "nam" | "dong-ba";
  tag: string;
  rowLabel: string;
  name: string;
  place: string;
  body: string;
}
export interface IntroPageCommunity extends IntroPageCommunitySummary {
  kicker: string;
  image: IntroImageRef | null;
  founded: string | null;
  patron: string | null;
  diocese: string | null;
  history: string | null;
  schedule: IntroScheduleItem[];
  address: string | null;
  contact: string | null;
}
export interface IntroGalleryItem {
  id: string;
  image: IntroImageRef;
  figcaption: string;
}
export interface IntroFlower {
  id: string;
  saint: string;
  quote: string;
  years: string | null;
  feast: string | null;
  num: string | null;
}
export interface IntroSectionBase {
  visible: boolean;
  title: string;
  subtitle: string;
}
export interface IntroBannerSection {
  visible: boolean;
  pageTitle: string;
  badge: string;
  title: string;
  quote: string;
  quoteSource: string;
  summary: string;
  image: IntroImageRef | null;
  primaryAction: { label: string; target: string };
  secondaryAction: { label: string; target: string };
  milestones: Array<{ id: string; year: string; text: string; icon: string }>;
}
export interface IntroSnapshot {
  revision: number;
  sections: {
    banner: IntroBannerSection;
    history: IntroSectionBase & {
      action: { label: string; url: string } | null;
      periods: Array<{
        id: string;
        period: string;
        title: string;
        body: string;
        footnote: string;
        icon: string;
      }>;
    };
    spirituality: IntroSectionBase & {
      pillars: Array<{
        id: string;
        title: string;
        body: string;
        footnote?: string;
        icon: string;
      }>;
    };
    vietnam: IntroSectionBase & { items: IntroPageCommunity[] };
    saints: IntroSectionBase & {
      items: Array<{
        id: string;
        name: string;
        shortName: string | null;
        rank: "thanh" | "chan-phuoc";
        years: string | null;
        feast: string | null;
        role: string;
        bio: string;
        featured: boolean;
        source: string;
        image: IntroImageRef | null;
      }>;
    };
    media: {
      visible: boolean;
      title: string;
      subtitle: string;
      galleryEnabled: boolean;
      flowerEnabled: boolean;
      gallery: IntroGalleryItem[];
      flowerTitle: string;
      flowerKicker: string;
      flowers: IntroFlower[];
    };
    links: {
      visible: boolean;
      items: Array<{ id: string; label: string; url: string }>;
    };
  };
}
export type IntroSections = IntroSnapshot["sections"];
export type IntroMediaValidation =
  { valid: true } | { valid: false; errors: string[] };
const feastPattern = /^(0?[1-9]|[12]\d|3[01])\/(0?[1-9]|1[0-2])$/;
export function validateIntroGallery(
  gallery: IntroGalleryItem[],
  enabled: boolean,
): IntroMediaValidation {
  const errors: string[] = [];
  if (enabled && gallery.length === 0) errors.push("gallery:at-least-one-item");
  if (gallery.length > 24) errors.push("gallery:too-many-items");
  const ids = new Set<string>();
  const imageIds = new Set<string>();
  for (const [index, item] of gallery.entries()) {
    if (ids.has(item.id)) errors.push(`gallery.${index}.id:duplicate`);
    if (!/^[a-z0-9-]{1,64}$/.test(item.id))
      errors.push(`gallery.${index}.id:invalid`);
    ids.add(item.id);
    if (item.image?.id) {
      if (imageIds.has(item.image.id))
        errors.push(`gallery.${index}.image:duplicate`);
      imageIds.add(item.image.id);
    }
    if (
      !item.image ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        item.image.id,
      ) ||
      item.image.alt.trim().length < 1 ||
      item.image.alt.length > 250 ||
      item.figcaption.length > 500
    )
      errors.push(`gallery.${index}.image:invalid`);
  }
  return errors.length ? { valid: false, errors } : { valid: true };
}
export function validateIntroFlowers(
  flowers: IntroFlower[],
  enabled: boolean,
): IntroMediaValidation {
  const errors: string[] = [];
  if (enabled && flowers.length === 0) errors.push("flowers:at-least-one-item");
  if (flowers.length > 100) errors.push("flowers:too-many-items");
  const ids = new Set<string>();
  flowers.forEach((flower, index) => {
    if (ids.has(flower.id)) errors.push(`flowers.${index}.id:duplicate`);
    if (!/^[a-z0-9-]{1,64}$/.test(flower.id))
      errors.push(`flowers.${index}.id:invalid`);
    ids.add(flower.id);
    if (
      !flower.saint.trim() ||
      flower.saint.length > 200 ||
      !flower.quote.trim() ||
      flower.quote.length > 3000 ||
      (flower.years?.length ?? 0) > 60 ||
      (flower.num?.length ?? 0) > 80
    )
      errors.push(`flowers.${index}:invalid`);
    if (flower.feast) {
      const match = feastPattern.exec(flower.feast);
      const day = Number(match?.[1]);
      const month = Number(match?.[2]);
      const daysInMonth =
        month === 2 ? 29 : [4, 6, 9, 11].includes(month) ? 30 : 31;
      if (!match || day > daysInMonth)
        errors.push(`flowers.${index}.feast:invalid`);
    }
  });
  return errors.length ? { valid: false, errors } : { valid: true };
}
