import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { extname } from 'path';
import { PDF_CONVERTIBLE_FORMATS, type PdfConversionErrorCode, type PdfConversionState, type PdfConversionStatus } from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import type { PdfConversionRow } from '../../db/schema';
import { BookService } from '../book/book.service';
import { ConverterClientService } from '../converter/converter-client.service';
import { PdfCacheService } from './pdf-cache.service';
import { PdfConversionWorker } from './pdf-conversion.worker';
import { PdfConversionRepository } from './pdf-conversion.repository';
import { pdfSourceKey } from './source-key';

const CONVERTIBLE = new Set<string>(PDF_CONVERTIBLE_FORMATS);

type AccessibleFile = Awaited<ReturnType<BookService['verifyFileAccess']>>;

@Injectable()
export class PdfConversionService {
  private readonly logger = new Logger(PdfConversionService.name);

  constructor(
    private readonly bookService: BookService,
    private readonly repository: PdfConversionRepository,
    private readonly cache: PdfCacheService,
    private readonly converter: ConverterClientService,
    private readonly worker: PdfConversionWorker,
  ) {}

  async getStatus(fileId: number, user: RequestUser): Promise<PdfConversionStatus> {
    const file = await this.bookService.verifyFileAccess(fileId, user);
    return this.describe(fileId, file);
  }

  async request(fileId: number, user: RequestUser): Promise<PdfConversionStatus> {
    const file = await this.bookService.verifyFileAccess(fileId, user);
    if (!this.converter.isConfigured()) throw new ServiceUnavailableException('PDF conversion is not enabled on this server');
    if (!this.isSupported(file)) throw new BadRequestException('This file format cannot be converted to PDF');

    const current = await this.describe(fileId, file);
    if (current.status === 'pending' || current.status === 'processing' || current.status === 'ready') return current;

    await this.repository.enqueue(fileId, await this.sourceKey(fileId), user.id);
    this.logger.log(`[book.convert_pdf_request] [end] fileId=${fileId} userId=${user.id} durationMs=0 - PDF conversion queued`);
    this.worker.wake();
    return this.describe(fileId, file);
  }

  async getDownload(fileId: number, user: RequestUser): Promise<{ path: string; size: number; filename: string }> {
    const file = await this.bookService.verifyFileAccess(fileId, user);
    const sourceKey = await this.sourceKey(fileId);
    const row = await this.repository.find(fileId);
    const size = row?.status === 'ready' && row.sourceKey === sourceKey ? await this.cache.sizeOf(fileId, sourceKey) : null;
    if (size === null) throw new NotFoundException('No PDF is available for this file');

    const pdfNamedSource = `${file.absolutePath.slice(0, file.absolutePath.length - extname(file.absolutePath).length)}.pdf`;
    const filename = await this.bookService.resolveDownloadFilename({ bookId: file.bookId, absolutePath: pdfNamedSource, format: 'pdf' });
    return { path: this.cache.pathFor(fileId, sourceKey), size, filename };
  }

  private async describe(fileId: number, file: AccessibleFile): Promise<PdfConversionStatus> {
    const supported = this.isSupported(file);
    const base = { fileId, available: this.converter.isConfigured(), supported };
    const none: PdfConversionStatus = { ...base, status: 'none', errorCode: null, sizeBytes: null, updatedAt: null };
    if (!supported) return none;

    const row = await this.repository.find(fileId);
    if (!row || !(await this.isCurrent(row))) return none;
    return {
      ...base,
      status: row.status as PdfConversionState,
      errorCode: (row.errorCode as PdfConversionErrorCode | null) ?? null,
      sizeBytes: row.sizeBytes,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async isCurrent(row: PdfConversionRow): Promise<boolean> {
    if (row.sourceKey !== (await this.sourceKey(row.bookFileId))) return false;
    return row.status !== 'ready' || (await this.cache.sizeOf(row.bookFileId, row.sourceKey)) !== null;
  }

  private async sourceKey(fileId: number): Promise<string> {
    const source = await this.repository.findSource(fileId);
    if (!source) throw new NotFoundException(`No file with id ${fileId}`);
    return pdfSourceKey(source);
  }

  private isSupported(file: AccessibleFile): boolean {
    return file.role === 'content' && CONVERTIBLE.has(file.format?.toLowerCase() ?? '');
  }
}
