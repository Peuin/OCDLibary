export type TranslationFile = {
  id: string;
  bookId: number;
  language: string;
  label: string | null;
  originalName: string;
  format: "epub" | "pdf";
  sizeBytes: number;
  createdAt: string;
  canDownload: boolean;
  canDelete: boolean;
};

export type TranslationFileList = {
  items: TranslationFile[];
  canUpload: boolean;
  maxBytes: number;
};
