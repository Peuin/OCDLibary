import { Worker } from 'node:worker_threads';
import type { PdfiumPageText, PdfiumWorkerAdapter } from './content-index-extractor';

const PDFIUM_WORKER_SOURCE = `
const { parentPort, workerData } = require('node:worker_threads');
const { readFile } = require('node:fs/promises');
const { createPdfiumEngine } = require('@embedpdf/engines/pdfium-direct-engine');

async function run() {
  let engine;
  let document;
  let pages;
  let failure;
  try {
    const bytes = await readFile(workerData.path);
    if (bytes.byteLength > workerData.maxBytes) throw new Error('file_too_large');
    const wasmPath = require.resolve('@embedpdf/pdfium/pdfium.wasm');
    const wasm = await readFile(wasmPath);
    const wasmUrl = 'data:application/wasm;base64,' + wasm.toString('base64');
    engine = await createPdfiumEngine(wasmUrl, { fontFallback: null });
    const content = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    document = await engine.openDocumentBuffer({ id: 'content-index', content }).toPromise();
    pages = [];
    for (const page of document.pages) {
      // extractText/getPageTextRuns open and close the native text page within each operation.
      // Only one page's text is retained at a time; the worker owns all WASM memory.
      const text = await engine.extractText(document, [page.index]).toPromise();
      const runs = await engine.getPageTextRuns(document, page).toPromise();
      const countChars = runs.runs.reduce((max, run) => Math.max(max, run.charIndex + run.charCount), 0);
      pages.push({ text, countChars });
    }
  } catch (error) {
    failure = error instanceof Error ? error.message : 'pdfium_error';
  } finally {
    if (engine && document) {
      try { await engine.closeDocument(document).toPromise(); } catch {}
    }
    if (engine) {
      try { await engine.destroy().toPromise(); } catch {}
    }
  }
  parentPort.postMessage(failure ? { error: failure } : { pages: pages || [] });
}
void run();
`;

export class PdfiumWorkerAdapterImpl implements PdfiumWorkerAdapter {
  readPages(path: string, maxBytes: number): Promise<PdfiumPageText[]> {
    return new Promise((resolve, reject) => {
      const worker = new Worker(PDFIUM_WORKER_SOURCE, { eval: true, workerData: { path, maxBytes } });
      let settled = false;
      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        void worker.terminate();
        fn();
      };
      worker.once('message', (message: { pages?: PdfiumPageText[]; error?: string }) => {
        if (message.error) finish(() => reject(new Error(message.error)));
        else finish(() => resolve(message.pages ?? []));
      });
      worker.once('error', () => finish(() => reject(new Error('pdfium_worker_failed'))));
      worker.once('exit', (code) => {
        if (code !== 0) finish(() => reject(new Error('pdfium_worker_failed')));
      });
    });
  }
}
