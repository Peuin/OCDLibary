export type HoaThienLienImageFormat = "jpeg" | "png" | "webp" | "gif";

export const HOA_THIEN_LIEN_MIME_TYPES: Record<
  HoaThienLienImageFormat,
  string
> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

/** Galleries kept apart in settings and on disk. The home page widget shows them side by side. */
export const HOA_THIEN_LIEN_FOLDERS = ["hoa-thien-lien", "hinh-anh"] as const;
export type HoaThienLienFolder = (typeof HOA_THIEN_LIEN_FOLDERS)[number];

export const MAX_HOA_THIEN_LIEN_IMAGE_BYTES = 20 * 1024 * 1024;

/** Longest value accepted for each text shown beside an image. */
export const HOA_THIEN_LIEN_TEXT_LIMITS = {
  name: 200,
  years: 50,
  feastDay: 100,
  biography: 1000,
  quoteTitle: 120,
  quote: 1000,
  quoteSource: 120,
} as const;

/** Texts shown beside an image. Every one is optional; an empty string means not set. */
export type HoaThienLienDetails = Record<
  keyof typeof HOA_THIEN_LIEN_TEXT_LIMITS,
  string
>;

export interface HoaThienLienImage extends HoaThienLienDetails {
  id: number;
  originalFileName: string;
  format: HoaThienLienImageFormat;
  width: number;
  height: number;
  fileSize: number;
  createdAt: string;
}

export interface HoaThienLienImagePage {
  items: HoaThienLienImage[];
  total: number;
  /** 0-based. */
  page: number;
  size: number;
}

/** The two halves of the home page widget. */
export interface HoaThienLienRandomResponse {
  /** From "hoa-thien-lien", shown on the left. */
  image: HoaThienLienImage | null;
  /** From "hinh-anh", shown on the right. Carries the same name as `image` when such a picture exists. */
  picture: HoaThienLienImage | null;
}

export const HOA_THIEN_LIEN_EFFECTS = [
  "fade",
  "slide",
  "zoom",
  "none",
] as const;
export const HOA_THIEN_LIEN_INTERVALS = [
  0, 5, 10, 15, 30, 60, 120, 300,
] as const;

/** How the home page widget rotates through the gallery. Shared by every account. */
export interface HoaThienLienDisplay {
  effect: (typeof HOA_THIEN_LIEN_EFFECTS)[number];
  /** 0 only changes the image when the page opens. */
  intervalSeconds: (typeof HOA_THIEN_LIEN_INTERVALS)[number];
}

export const DEFAULT_HOA_THIEN_LIEN_DISPLAY: HoaThienLienDisplay = {
  effect: "fade",
  intervalSeconds: 10,
};
