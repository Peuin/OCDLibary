import { BadRequestException, ForbiddenException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestUser } from '../../common/types/request-user';
import type { BookService } from '../book/book.service';
import type { ConverterClientService } from '../converter/converter-client.service';
import type { PdfCacheService } from './pdf-cache.service';
import type { PdfConversionRepository } from './pdf-conversion.repository';
import { PdfConversionService } from './pdf-conversion.service';
import type { PdfConversionWorker } from './pdf-conversion.worker';

describe('PdfConversionService', () => {
  const user = { id: 3 } as RequestUser;
  const books = { verifyFileAccess: vi.fn(), resolveDownloadFilename: vi.fn() };
  const repository = { find: vi.fn(), findSource: vi.fn(), enqueue: vi.fn() };
  const cache = { sizeOf: vi.fn(), pathFor: vi.fn(() => '/cache/7/hash.pdf') };
  const converter = { isConfigured: vi.fn() };
  const worker = { wake: vi.fn() };
  const row = { bookFileId: 7, status: 'ready', sourceKey: 'hash', errorCode: null, sizeBytes: 4, updatedAt: new Date() };
  let service: PdfConversionService;

  beforeEach(() => {
    vi.resetAllMocks();
    books.verifyFileAccess.mockResolvedValue({ id: 7, bookId: 2, role: 'content', format: 'epub', absolutePath: '/books/a.epub' });
    books.resolveDownloadFilename.mockResolvedValue('a.pdf');
    repository.findSource.mockResolvedValue({ fileHash: 'hash', sizeBytes: 10, mtime: null });
    repository.find.mockResolvedValue(null);
    cache.sizeOf.mockResolvedValue(4);
    cache.pathFor.mockReturnValue('/cache/7/hash.pdf');
    converter.isConfigured.mockReturnValue(true);
    service = new PdfConversionService(
      books as unknown as BookService,
      repository as unknown as PdfConversionRepository,
      cache as unknown as PdfCacheService,
      converter as unknown as ConverterClientService,
      worker as unknown as PdfConversionWorker,
    );
  });

  it('queues a supported file', async () => {
    await service.request(7, user);

    expect(repository.enqueue).toHaveBeenCalledWith(7, 'hash', 3);
    expect(worker.wake).toHaveBeenCalled();
  });

  it.each(['pending', 'processing', 'ready'])('does not queue again while %s', async (status) => {
    repository.find.mockResolvedValue({ ...row, status });

    await expect(service.request(7, user)).resolves.toMatchObject({ status });
    expect(repository.enqueue).not.toHaveBeenCalled();
  });

  it.each([
    ['failed', { ...row, status: 'failed' }, 4],
    ['made from older bytes', { ...row, sourceKey: 'old' }, 4],
    ['missing from the cache', row, null],
  ])('queues again when the last PDF is %s', async (_label, existing, size) => {
    repository.find.mockResolvedValue(existing);
    cache.sizeOf.mockResolvedValue(size);

    await service.request(7, user);

    expect(repository.enqueue).toHaveBeenCalled();
  });

  it.each([
    { role: 'content', format: 'pdf' },
    { role: 'content', format: 'm4b' },
    { role: 'supplement', format: 'epub' },
  ])('rejects $format with role $role', async (file) => {
    books.verifyFileAccess.mockResolvedValue(file);

    await expect(service.request(7, user)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects requests when no converter is configured', async () => {
    converter.isConfigured.mockReturnValue(false);

    await expect(service.request(7, user)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it.each(['getStatus', 'request', 'getDownload'] as const)('checks file access before %s', async (method) => {
    books.verifyFileAccess.mockRejectedValue(new ForbiddenException());

    await expect(service[method](7, user)).rejects.toBeInstanceOf(ForbiddenException);
    expect(repository.find).not.toHaveBeenCalled();
    expect(repository.enqueue).not.toHaveBeenCalled();
  });

  it('offers a current PDF for download under a .pdf name', async () => {
    repository.find.mockResolvedValue(row);

    await expect(service.getDownload(7, user)).resolves.toEqual({ path: '/cache/7/hash.pdf', size: 4, filename: 'a.pdf' });
    expect(books.resolveDownloadFilename).toHaveBeenCalledWith({ bookId: 2, absolutePath: '/books/a.pdf', format: 'pdf' });
  });

  it('refuses to serve a PDF made from older bytes', async () => {
    repository.find.mockResolvedValue({ ...row, sourceKey: 'old' });

    await expect(service.getDownload(7, user)).rejects.toBeInstanceOf(NotFoundException);
  });
});
