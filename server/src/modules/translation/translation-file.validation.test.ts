import { ZipArchive } from 'archiver';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import type { Worker } from 'node:worker_threads';
import { TranslationFileService } from './translation-file.service';

async function zipFile(root: string, entries: Array<{ name: string; data: string | Buffer; store?: boolean }>) {
  const archive = new ZipArchive();
  const path = join(root, `${Math.random().toString(16).slice(2)}.epub`);
  const closed = pipeline(archive, createWriteStream(path));
  for (const entry of entries) archive.append(entry.data, { name: entry.name, store: entry.store });
  await archive.finalize();
  await closed;
  return path;
}

function service() {
  return new TranslationFileService({} as never, {} as never, {} as never, {} as never, { appDataPath: '/unused' } as never);
}

const validEntries = [
  { name: 'mimetype', data: 'application/epub+zip', store: true },
  {
    name: 'META-INF/container.xml',
    data: '<container><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
  },
  {
    name: 'OEBPS/book.opf',
    data: '<package><manifest><item id="chapter1" href="chapter1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="chapter1"/></spine></package>',
  },
  { name: 'OEBPS/chapter1.xhtml', data: '<html><body>text</body></html>' },
];

describe('translation file document validation', () => {
  it('accepts an EPUB only after mimetype, container rootfile, OPF and spine all validate', async () => {
    const root = await mkdtemp(join(tmpdir(), 'translation-epub-'));
    try {
      const file = await zipFile(root, validEntries);
      await (service() as unknown as { validateEpub(path: string): Promise<void> }).validateEpub(file);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('measures expanded bytes while streaming and rejects a small compressed expansion over its limit', async () => {
    const root = await mkdtemp(join(tmpdir(), 'translation-zip-limit-'));
    try {
      const file = await zipFile(root, [...validEntries, { name: 'OEBPS/large.xhtml', data: 'x'.repeat(20_000) }]);
      await expect(
        (service() as unknown as { validateEpub(path: string, limits: object): Promise<void> }).validateEpub(file, { maxExpanded: 1024 }),
      ).rejects.toMatchObject({ status: 422, response: { errorCode: 'INVALID_DOCUMENT' } });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects a missing OPF rootfile target and does not accept an arbitrary OPF in the archive', async () => {
    const root = await mkdtemp(join(tmpdir(), 'translation-opf-'));
    try {
      const entries = validEntries.map((entry) =>
        entry.name === 'META-INF/container.xml'
          ? {
              ...entry,
              data: '<container><rootfiles><rootfile full-path="missing.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
            }
          : entry,
      );
      const file = await zipFile(root, entries);
      await expect((service() as unknown as { validateEpub(path: string): Promise<void> }).validateEpub(file)).rejects.toMatchObject({
        response: { errorCode: 'INVALID_DOCUMENT' },
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects EPUB DRM while allowing only standard font obfuscation algorithms', async () => {
    const root = await mkdtemp(join(tmpdir(), 'translation-drm-'));
    try {
      const encryption =
        '<encryption><encryptedData><encryptionMethod Algorithm="urn:example:drm"/><cipherData><cipherReference URI="OEBPS/chapter1.xhtml"/></cipherData></encryptedData></encryption>';
      const file = await zipFile(root, [...validEntries, { name: 'META-INF/encryption.xml', data: encryption }]);
      await expect((service() as unknown as { validateEpub(path: string): Promise<void> }).validateEpub(file)).rejects.toMatchObject({
        response: { errorCode: 'PROTECTED_DOCUMENT' },
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects malformed XML and namespaced XML Encryption while allowing standard font obfuscation', async () => {
    const root = await mkdtemp(join(tmpdir(), 'translation-drm-ns-'));
    try {
      const invalidXmlEntries = validEntries.map((entry) =>
        entry.name === 'META-INF/container.xml' ? { ...entry, data: '<container><broken></container>' } : entry,
      );
      const invalidXml = await zipFile(root, invalidXmlEntries);
      await expect((service() as unknown as { validateEpub(path: string): Promise<void> }).validateEpub(invalidXml)).rejects.toMatchObject({
        response: { errorCode: 'INVALID_DOCUMENT' },
      });

      const namespacedDrm = await zipFile(root, [
        ...validEntries,
        {
          name: 'META-INF/encryption.xml',
          data: '<enc:encryption xmlns:enc="urn:example:enc"><enc:EncryptedData><enc:EncryptionMethod Algorithm="urn:example:drm"/><enc:CipherData><enc:CipherReference URI="OEBPS/chapter1.xhtml"/></enc:CipherData></enc:EncryptedData></enc:encryption>',
        },
      ]);
      await expect((service() as unknown as { validateEpub(path: string): Promise<void> }).validateEpub(namespacedDrm)).rejects.toMatchObject({
        response: { errorCode: 'PROTECTED_DOCUMENT' },
      });

      const fontObfuscation = await zipFile(root, [
        ...validEntries,
        {
          name: 'META-INF/encryption.xml',
          data: '<encryption><EncryptedData><EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/><CipherData><CipherReference URI="OEBPS/font.otf"/></CipherData></EncryptedData></encryption>',
        },
        { name: 'OEBPS/font.otf', data: Buffer.from([0, 1, 2, 3]) },
      ]);
      await (service() as unknown as { validateEpub(path: string): Promise<void> }).validateEpub(fontObfuscation);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('accepts declared, indented XML and obfuscated fonts that exist in the EPUB, rejecting missing font targets', async () => {
    const root = await mkdtemp(join(tmpdir(), 'translation-font-real-'));
    try {
      const entries = validEntries.map((entry) => {
        if (entry.name === 'META-INF/container.xml') {
          return {
            ...entry,
            data: `<?xml version="1.0" encoding="UTF-8"?>\n<container>\n  <rootfiles>\n    <rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/>\n  </rootfiles>\n</container>`,
          };
        }
        if (entry.name === 'OEBPS/book.opf') {
          return {
            ...entry,
            data: `<?xml version="1.0" encoding="UTF-8"?>\n<package>\n  <manifest>\n    <item id="chapter1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>\n  </manifest>\n  <spine>\n    <itemref idref="chapter1"/>\n  </spine>\n</package>`,
          };
        }
        return entry;
      });
      const encryption = `<?xml version="1.0" encoding="UTF-8"?>\n<encryption>\n  <EncryptedData>\n    <EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/>\n    <CipherData>\n      <CipherReference URI="OEBPS/font.otf"/>\n    </CipherData>\n  </EncryptedData>\n</encryption>`;
      const withFont = await zipFile(root, [
        ...entries,
        { name: 'META-INF/encryption.xml', data: encryption },
        { name: 'OEBPS/font.otf', data: Buffer.from([0, 1, 2, 3]) },
      ]);
      await (service() as unknown as { validateEpub(path: string): Promise<void> }).validateEpub(withFont);

      const withoutFont = await zipFile(root, [...entries, { name: 'META-INF/encryption.xml', data: encryption }]);
      await expect((service() as unknown as { validateEpub(path: string): Promise<void> }).validateEpub(withoutFont)).rejects.toMatchObject({
        response: { errorCode: 'PROTECTED_DOCUMENT' },
      });

      const directoryNamedFont = await zipFile(root, [
        ...entries,
        { name: 'META-INF/encryption.xml', data: encryption },
        { name: 'OEBPS/font.otf/', data: '' },
      ]);
      await expect((service() as unknown as { validateEpub(path: string): Promise<void> }).validateEpub(directoryNamedFont)).rejects.toMatchObject({
        response: { errorCode: 'PROTECTED_DOCUMENT' },
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects an archive nested in EPUB content by its magic bytes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'translation-nested-'));
    try {
      const nested = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('opaque archive payload')]);
      const file = await zipFile(root, [...validEntries, { name: 'OEBPS/asset.bin', data: nested }]);
      await expect((service() as unknown as { validateEpub(path: string): Promise<void> }).validateEpub(file)).rejects.toMatchObject({
        response: { errorCode: 'INVALID_DOCUMENT' },
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects malformed and wrong-magic PDF as invalid and format mismatch respectively', async () => {
    const root = await mkdtemp(join(tmpdir(), 'translation-pdf-'));
    try {
      const validatePdf = (service() as unknown as { validatePdf(path: string): Promise<void> }).validatePdf;
      const malformed = join(root, 'bad.pdf');
      await writeFile(malformed, '%PDF-1.7\nnot a PDF document');
      await expect(validatePdf.call(service(), malformed)).rejects.toMatchObject({ response: { errorCode: 'INVALID_DOCUMENT' } });
      const wrongMagic = join(root, 'wrong.pdf');
      await writeFile(wrongMagic, 'not pdf');
      await expect(validatePdf.call(service(), wrongMagic)).rejects.toMatchObject({ status: 415, response: { errorCode: 'FORMAT_MISMATCH' } });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('maps PDF parser timeout to INVALID_DOCUMENT and preserves PROTECTED_DOCUMENT', async () => {
    const root = await mkdtemp(join(tmpdir(), 'translation-pdf-worker-'));
    try {
      const pdf = join(root, 'worker.pdf');
      await writeFile(pdf, '%PDF-1.7\nworker fixture');
      const createWorker = (onStart: (worker: EventEmitter) => void) => () => {
        const worker = new EventEmitter() as EventEmitter & { terminate: () => Promise<number> };
        worker.terminate = vi.fn().mockResolvedValue(1);
        onStart(worker);
        return worker as Worker;
      };
      const validatePdf = (
        service() as unknown as {
          validatePdf(path: string, options: { timeoutMs?: number; workerFactory?: (data: Buffer) => Worker }): Promise<void>;
        }
      ).validatePdf;
      await expect(validatePdf.call(service(), pdf, { timeoutMs: 5, workerFactory: createWorker(() => undefined) })).rejects.toMatchObject({
        status: 422,
        response: { errorCode: 'INVALID_DOCUMENT' },
      });

      await expect(
        validatePdf.call(service(), pdf, {
          workerFactory: createWorker((worker) => queueMicrotask(() => worker.emit('message', { protected: true }))),
        }),
      ).rejects.toMatchObject({ status: 422, response: { errorCode: 'PROTECTED_DOCUMENT' } });

      await expect(
        validatePdf.call(service(), pdf, {
          workerFactory: createWorker((worker) =>
            queueMicrotask(() => worker.emit('error', Object.assign(new Error('Worker exhausted memory'), { code: 'ERR_WORKER_OUT_OF_MEMORY' }))),
          ),
        }),
      ).rejects.toMatchObject({ status: 422, response: { errorCode: 'INVALID_DOCUMENT' } });

      await expect(
        validatePdf.call(service(), pdf, {
          workerFactory: createWorker((worker) => queueMicrotask(() => worker.emit('exit', 1))),
        }),
      ).rejects.toMatchObject({ status: 500 });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
