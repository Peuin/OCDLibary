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

/** Galleries kept apart in settings and on disk. Each one has its own home page widget. */
export const HOA_THIEN_LIEN_FOLDERS = ["hoa-thien-lien", "hinh-anh"] as const;
export type HoaThienLienFolder = (typeof HOA_THIEN_LIEN_FOLDERS)[number];

export const MAX_HOA_THIEN_LIEN_IMAGE_BYTES = 20 * 1024 * 1024;

/** Longest value accepted for each text shown beside an image. */
export const HOA_THIEN_LIEN_TEXT_LIMITS = {
  title: 200,
  description: 3000,
  date: 200,
} as const;

/** Texts shown beside an image. Title and description may be empty; date is null when not set. */
export interface HoaThienLienDetails {
  title: string;
  description: string;
  /** Free-form date text such as "13/12" or "1542-1591". It is never parsed as a calendar date. */
  date: string | null;
}

export interface HoaThienLienImage extends HoaThienLienDetails {
  id: number;
  fileUrl: string;
  thumbnailUrl: string;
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

/** What the two home page image widgets show at the same time. */
export interface HoaThienLienRandomResponse {
  /** From "hoa-thien-lien". */
  image: HoaThienLienImage | null;
  /** From "hinh-anh". Carries the same title as `image` when such a picture exists. */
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
