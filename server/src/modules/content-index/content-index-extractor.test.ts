import { describe, expect, it } from 'vitest';
import { createWriteStream } from 'node:fs';
import { mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { ZipArchive } from 'archiver';
import {
  chunkExtractedUnits,
  extractEpubText,
  extractPdfText,
  extractTextFile,
  MAX_PDF_BYTES,
  normalizeContentText,
} from './content-index-extractor';
import { PdfiumWorkerAdapterImpl } from './pdfium-worker';

describe('content index text processing', () => {
  it('normalizes NFC, soft hyphen, zero-width and whitespace', () => {
    expect(normalizeContentText('Ba\u0300\u00ad  ngoa\u200bi\n')).toBe('Bà ngoai');
  });

  it('chunks on paragraph boundaries and preserves page/spine positions', () => {
    const chunks = chunkExtractedUnits([{ text: 'one\ntwo\nthree', spineIndex: 4, charOffset: 12, pageIndex: 2 }], 8);
    expect(chunks.map(({ text, charOffset, pageIndex, spineIndex }) => ({ text, charOffset, pageIndex, spineIndex }))).toEqual([
      { text: 'one two', charOffset: 12, pageIndex: 2, spineIndex: 4 },
      { text: 'three', charOffset: 19, pageIndex: 2, spineIndex: 4 },
    ]);
  });

  it('keeps PDF chunk ranges aligned to original glyphs across normalization', () => {
    const source = 'A  B\nC\u00ad D';
    const chunks = chunkExtractedUnits([{ text: source, spineIndex: null, charOffset: 0, pageIndex: 0, preserveSourceOffsets: true }], 3);
    expect(
      chunks.map(({ text, charOffset, charCount }) => ({ text, charOffset, charCount, source: source.slice(charOffset, charOffset + charCount) })),
    ).toEqual([
      { text: 'A B', charOffset: 0, charCount: 4, source: 'A  B' },
      { text: 'C D', charOffset: 5, charCount: 4, source: 'C\u00ad D' },
    ]);
  });

  it('extracts EPUB text by OPF spine order and detects invalid TXT UTF-8', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'content-index-epub-'));
    const epubPath = join(dir, 'fixture.epub');
    const output = createWriteStream(epubPath);
    const archive = new ZipArchive({ zlib: { level: 0 } });
    archive.pipe(output);
    archive.append('<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>', { name: 'META-INF/container.xml' });
    archive.append('<package><manifest><item id="chapter" href="chapter.xhtml"/></manifest><spine><itemref idref="chapter"/></spine></package>', {
      name: 'OPS/book.opf',
    });
    archive.append('<html><body><h1>Chương Một</h1><p>Bà ngoại</p></body></html>', { name: 'OPS/chapter.xhtml' });
    const closed = new Promise<void>((resolve, reject) => {
      output.once('close', resolve);
      output.once('error', reject);
    });
    await archive.finalize();
    await closed;
    const invalidTxt = join(dir, 'bad.txt');
    await writeFile(invalidTxt, Buffer.from([0xc3, 0x28]));
    try {
      const epub = await extractEpubText(epubPath);
      expect(epub.status).toBe('indexed');
      expect(epub.units[0]).toMatchObject({ spineIndex: 0, charOffset: 0 });
      expect(epub.units[0]?.text).toContain('Bà ngoại');
      expect((await extractTextFile(invalidTxt)).status).toBe('unsupported');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('marks a scanned PDF with no text chars as unsupported', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'content-index-pdf-'));
    const path = join(dir, 'scan.pdf');
    const blank = await PDFDocument.create();
    blank.addPage();
    await writeFile(path, await blank.save());
    try {
      const result = await extractPdfText(path, new PdfiumWorkerAdapterImpl());
      expect(result).toEqual({ status: 'unsupported', reason: 'no_text_layer', units: [] });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('extracts text from a PDF page with PDFium and preserves the page index', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'content-index-pdf-'));
    const path = join(dir, 'text.pdf');
    const document = await PDFDocument.create();
    document.addPage().drawText('Hello PDFium');
    await writeFile(path, await document.save());
    try {
      const result = await extractPdfText(path, new PdfiumWorkerAdapterImpl());
      expect(result.status).toBe('indexed');
      expect(result.units).toHaveLength(1);
      expect(result.units[0]?.text).toContain('Hello PDFium');
      expect(result.units[0]?.pageIndex).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('skips PDFs above 200 MiB without invoking the worker', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'content-index-pdf-'));
    const path = join(dir, 'large.pdf');
    const file = await open(path, 'w');
    await file.truncate(MAX_PDF_BYTES + 1);
    await file.close();
    try {
      const readPages = () => Promise.reject(new Error('worker must not start for oversized files'));
      const result = await extractPdfText(path, { readPages });
      expect(result).toEqual({ status: 'skipped', reason: 'file_too_large', units: [] });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
