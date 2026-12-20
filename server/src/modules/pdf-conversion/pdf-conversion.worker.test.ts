import { mkdtemp, readFile, rm, stat, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ConversionError, ConverterUnavailableError, type ConverterClientService } from '../converter/converter-client.service';
import { PdfCacheService } from './pdf-cache.service';
import type { PdfConversionRepository } from './pdf-conversion.repository';
import { PdfConversionWorker } from './pdf-conversion.worker';

describe('PdfConversionWorker', () => {
  let directory: string;
  let cache: PdfCacheService;
  const repository = { claimNext: vi.fn(), findSource: vi.fn(), settle: vi.fn(), findMany: vi.fn() };
  const converter = { isConfigured: vi.fn(() => true), maxSourceBytes: 1_000, convertToPdf: vi.fn() };
  const job = { fileId: 7, sourceKey: 'hash', attemptCount: 1 };
  let worker: PdfConversionWorker;

  beforeEach(async () => {
    vi.clearAllMocks();
    directory = await mkdtemp(join(tmpdir(), 'pdf-worker-'));
    const sourcePath = join(directory, 'book.epub');
    await writeFile(sourcePath, 'epub-bytes');
    cache = new PdfCacheService({ appDataPath: directory, bookDockPath: directory, libraryBrowseRoot: directory });
    repository.claimNext.mockResolvedValue(job);
    repository.findSource.mockResolvedValue({ absolutePath: sourcePath, format: 'epub', fileHash: 'hash', sizeBytes: 10, mtime: null });
    converter.convertToPdf.mockImplementation(({ outputPath }: { outputPath: string }) => writeFile(outputPath, '%PDF'));
    worker = new PdfConversionWorker(repository as unknown as PdfConversionRepository, cache, converter as unknown as ConverterClientService);
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('caches the PDF and leaves the source untouched', async () => {
    await worker.runOnce();

    await expect(readFile(cache.pathFor(7, 'hash'), 'utf8')).resolves.toBe('%PDF');
    await expect(readFile(join(directory, 'book.epub'), 'utf8')).resolves.toBe('epub-bytes');
    expect(repository.settle).toHaveBeenCalledWith(job, { status: 'ready', sizeBytes: 4, errorCode: null, lastError: null });
  });

  it('does not spend an attempt when the converter is unavailable', async () => {
    converter.convertToPdf.mockRejectedValue(new ConverterUnavailableError('down'));

    await worker.runOnce();

    expect(repository.settle).toHaveBeenCalledWith(job, { status: 'pending', attemptCount: 0 });
  });

  it.each([
    [new ConversionError('drm', false, 'drm'), 1, 'failed'],
    [new ConversionError('timeout', true, 'slow'), 1, 'pending'],
    [new ConversionError('timeout', true, 'slow'), 3, 'failed'],
  ])('settles a failed conversion', async (error, attemptCount, status) => {
    repository.claimNext.mockResolvedValue({ ...job, attemptCount });
    converter.convertToPdf.mockRejectedValue(error);

    await worker.runOnce();

    expect(repository.settle).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status, errorCode: error.code }));
    await expect(stat(`${cache.pathFor(7, 'hash')}.partial`)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('fails a missing source without calling the converter', async () => {
    repository.findSource.mockResolvedValue({ absolutePath: join(directory, 'gone.epub'), format: 'epub', fileHash: 'hash' });

    await worker.runOnce();

    expect(converter.convertToPdf).not.toHaveBeenCalled();
    expect(repository.settle).toHaveBeenCalledWith(job, expect.objectContaining({ status: 'failed', errorCode: 'source_missing' }));
  });

  it('removes cached folders that no longer have a ready row', async () => {
    await cache.prepare(7);
    await cache.prepare(8);
    await writeFile(cache.pathFor(7, 'hash'), 'keep');
    await writeFile(cache.pathFor(7, 'old'), 'stale');
    repository.findMany.mockResolvedValue([{ fileId: 7, status: 'ready', sourceKey: 'hash' }]);

    await worker.cleanupCache();

    await expect(stat(cache.pathFor(7, 'hash'))).resolves.toBeDefined();
    await expect(stat(cache.pathFor(7, 'old'))).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(stat(join(directory, '.pdf-cache', '8'))).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
