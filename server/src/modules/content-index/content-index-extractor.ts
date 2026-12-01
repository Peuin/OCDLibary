import { readFile } from 'node:fs/promises';
import { stat } from 'node:fs/promises';
import { TextDecoder } from 'node:util';
import { posix } from 'node:path';
import * as cheerio from 'cheerio';
import * as unzipper from 'unzipper';

export type ExtractedUnit = {
  text: string;
  spineIndex: number | null;
  charOffset: number;
  pageIndex: number | null;
  preserveSourceOffsets?: boolean;
};
export type IndexChunk = ExtractedUnit & { seq: number; charCount: number };
export type ExtractionResult = { status: 'indexed' | 'unsupported' | 'skipped'; reason?: string; units: ExtractedUnit[] };
const MAX_CHUNK_CHARS = 1000;
export const MAX_PDF_BYTES = 200 * 1024 * 1024;

export function normalizeContentText(value: string): string {
  return value
    .normalize('NFC')
    .replace(/[\u00ad\u200b-\u200f\uFEFF]/g, '')
    .replace(/[\t\n\r\f\v ]+/g, ' ')
    .trim();
}

export function chunkExtractedUnits(units: readonly ExtractedUnit[], maxChars = MAX_CHUNK_CHARS): IndexChunk[] {
  const chunks: IndexChunk[] = [];
  for (const unit of units) {
    const pdf = unit.preserveSourceOffsets === true;
    const paragraphs: PdfParagraph[] = pdf
      ? normalizePdfParagraphs(unit.text)
      : unit.text
          .normalize('NFC')
          .split(/\n+/)
          .map((text) => ({ text: normalizeContentText(text) }))
          .filter((part) => part.text);
    let buffer = '';
    let offset = 0;
    let sourceStart = 0;
    let sourceEnd = 0;
    const flush = () => {
      if (!buffer) return;
      const charOffset = unit.charOffset + (pdf ? sourceStart : offset);
      const charCount = pdf ? sourceEnd - sourceStart : buffer.length;
      chunks.push({ ...unit, seq: chunks.length, charOffset, text: buffer, charCount });
      offset += buffer.length;
      buffer = '';
    };
    for (const paragraph of paragraphs) {
      if (paragraph.text.length > maxChars) {
        flush();
        for (let start = 0; start < paragraph.text.length; start += maxChars) {
          const end = Math.min(start + maxChars, paragraph.text.length);
          const piece = paragraph.text.slice(start, end);
          const charOffset = unit.charOffset + (pdf ? paragraph.spans![start]![0] : offset + start);
          const charCount = pdf ? paragraph.spans![end - 1]![1] - paragraph.spans![start]![0] : piece.length;
          chunks.push({ ...unit, seq: chunks.length, charOffset, text: piece, charCount });
        }
        offset += paragraph.text.length;
        continue;
      }
      const candidate = buffer ? `${buffer} ${paragraph.text}` : paragraph.text;
      if (candidate.length > maxChars) flush();
      if (buffer) {
        buffer += ` ${paragraph.text}`;
      } else {
        buffer = paragraph.text;
        if (pdf) {
          sourceStart = paragraph.spans![0]![0];
          sourceEnd = paragraph.spans![paragraph.spans!.length - 1]![1];
        }
      }
      if (pdf) sourceEnd = paragraph.spans![paragraph.spans!.length - 1]![1];
    }
    flush();
  }
  return chunks;
}

type PdfParagraph = { text: string; spans?: Array<[number, number]>; sourceStart?: number; sourceEnd?: number };

/** Normalize PDF text while retaining the UTF-16 source span for each output character. */
function normalizePdfParagraphs(value: string): PdfParagraph[] {
  const paragraphs: PdfParagraph[] = [];
  const separators = /\n+/g;
  let paragraphStart = 0;
  for (const match of value.matchAll(separators)) {
    const paragraph = normalizePdfParagraph(value.slice(paragraphStart, match.index), paragraphStart);
    if (paragraph.text)
      paragraphs.push({ ...paragraph, sourceStart: paragraph.spans![0]![0], sourceEnd: paragraph.spans![paragraph.spans!.length - 1]![1] });
    paragraphStart = match.index! + match[0].length;
  }
  const last = normalizePdfParagraph(value.slice(paragraphStart), paragraphStart);
  if (last.text) paragraphs.push({ ...last, sourceStart: last.spans![0]![0], sourceEnd: last.spans![last.spans!.length - 1]![1] });
  return paragraphs;
}

function normalizePdfParagraph(value: string, baseOffset: number): PdfParagraph {
  const chars: Array<{ text: string; start: number; end: number }> = [];
  for (let index = 0; index < value.length;) {
    const start = index;
    let point = String.fromCodePoint(value.codePointAt(index)!);
    index += point.length;
    while (index < value.length) {
      const next = String.fromCodePoint(value.codePointAt(index)!);
      if (!/^\p{M}$/u.test(next)) break;
      point += next;
      index += next.length;
    }
    const text = point.normalize('NFC');
    if (/^[\u00ad\u200b-\u200f\uFEFF]+$/u.test(text)) continue;
    if (/^[\t\r\f\v ]+$/u.test(text)) {
      const prior = chars[chars.length - 1];
      if (prior?.text === ' ') prior.end = baseOffset + index;
      else chars.push({ text: ' ', start: baseOffset + start, end: baseOffset + index });
      continue;
    }
    for (let offset = 0; offset < text.length; offset++) chars.push({ text: text[offset]!, start: baseOffset + start, end: baseOffset + index });
  }
  while (chars[0]?.text === ' ') chars.shift();
  while (chars.at(-1)?.text === ' ') chars.pop();
  return { text: chars.map((char) => char.text).join(''), spans: chars.map(({ start, end }) => [start, end]) };
}

export async function extractTextFile(path: string): Promise<ExtractionResult> {
  const bytes = await readFile(path);
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { status: 'indexed', units: [{ text: text.replace(/\r\n?/g, '\n'), spineIndex: null, charOffset: 0, pageIndex: null }] };
  } catch {
    return { status: 'unsupported', reason: 'invalid_utf8', units: [] };
  }
}

export async function extractEpubText(path: string): Promise<ExtractionResult> {
  const archive = await unzipper.Open.file(path);
  const container = archive.files.find((file) => file.path === 'META-INF/container.xml');
  if (!container) return { status: 'unsupported', reason: 'missing_container', units: [] };
  const containerXml = (await container.buffer()).toString('utf8');
  const rootfile = containerXml.match(/<rootfile\b[^>]*\bfull-path=["']([^"']+)["']/i)?.[1];
  if (!rootfile) return { status: 'unsupported', reason: 'missing_package', units: [] };
  const opf = archive.files.find((file) => file.path === rootfile);
  if (!opf) return { status: 'unsupported', reason: 'missing_package', units: [] };
  const $opf = cheerio.load((await opf.buffer()).toString('utf8'), { xmlMode: true });
  const manifest = new Map<string, string>();
  $opf('manifest item').each((_, node) => {
    const id = $opf(node).attr('id');
    const href = $opf(node).attr('href');
    if (id && href) manifest.set(id, posix.normalize(posix.join(posix.dirname(rootfile), href)));
  });
  const spineIds: string[] = [];
  $opf('spine itemref').each((_, node) => {
    const id = $opf(node).attr('idref');
    if (id) spineIds.push(id);
  });
  const units: ExtractedUnit[] = [];
  for (const [spineIndex, id] of spineIds.entries()) {
    const filePath = manifest.get(id);
    const entry = filePath && archive.files.find((file) => file.path === filePath);
    if (!entry) continue;
    const $ = cheerio.load((await entry.buffer()).toString('utf8'));
    $('script,style,svg,head').remove();
    const blocks: string[] = [];
    $('body')
      .children()
      .each((_, el) => {
        const text = normalizeContentText($(el).text());
        if (text) blocks.push(text);
      });
    const text = blocks.length ? blocks.join('\n') : normalizeContentText($('body').text());
    if (text) units.push({ text, spineIndex, charOffset: 0, pageIndex: null });
  }
  return units.length ? { status: 'indexed', units } : { status: 'unsupported', reason: 'no_text', units: [] };
}

/** PDFium worker adapter contract. The worker owns the WASM instance and closes each page after reading it. */
export interface PdfiumPageText {
  text: string;
  countChars: number;
}
export interface PdfiumWorkerAdapter {
  readPages(path: string, maxBytes: number): Promise<PdfiumPageText[]>;
}

export async function extractPdfText(path: string, adapter: PdfiumWorkerAdapter): Promise<ExtractionResult> {
  const fileStat = await stat(path);
  if (fileStat.size > MAX_PDF_BYTES) return { status: 'skipped', reason: 'file_too_large', units: [] };
  const pages = await adapter.readPages(path, MAX_PDF_BYTES);
  if (!pages.length || pages.every((page) => page.countChars === 0)) return { status: 'unsupported', reason: 'no_text_layer', units: [] };
  return {
    status: 'indexed',
    units: pages
      .map((page, pageIndex) => ({ text: page.text, spineIndex: null, charOffset: 0, pageIndex, preserveSourceOffsets: true }))
      .filter((page) => page.text.length > 0),
  };
}
