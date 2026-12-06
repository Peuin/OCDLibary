export const PDF_CONVERTIBLE_FORMATS = [
  "epub",
  "kepub",
  "mobi",
  "azw",
  "azw3",
  "fb2",
  "cbz",
  "cbr",
  "cb7",
] as const;

export type PdfConversionState =
  | "none"
  | "pending"
  | "processing"
  | "ready"
  | "failed";

export type PdfConversionErrorCode =
  | "drm"
  | "conversion_failed"
  | "timeout"
  | "too_large"
  | "source_missing";

export interface PdfConversionStatus {
  fileId: number;
  available: boolean;
  supported: boolean;
  status: PdfConversionState;
  errorCode: PdfConversionErrorCode | null;
  sizeBytes: number | null;
  updatedAt: string | null;
}
