/** Identifies the bytes a PDF was made from, so a rewritten source is never served an old PDF. */
export function pdfSourceKey(file: { fileHash: string | null; sizeBytes: number | null; mtime: Date | null }): string {
  return file.fileHash ?? `m${file.mtime?.getTime() ?? 0}-s${file.sizeBytes ?? 0}`;
}
