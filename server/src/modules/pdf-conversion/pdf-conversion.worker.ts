import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { rename, rm, stat } from 'fs/promises';

import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { ConversionError, ConverterClientService, ConverterUnavailableError } from '../converter/converter-client.service';
import { PdfCacheService } from './pdf-cache.service';
import { MAX_ATTEMPTS, PdfConversionRepository, type ClaimedConversion } from './pdf-conversion.repository';
import { pdfSourceKey } from './source-key';

const POLL_MS = 5_000;
const CLEANUP_MS = 24 * 60 * 60 * 1_000;
const CLEANUP_BATCH = 500;

@Injectable()
export class PdfConversionWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PdfConversionWorker.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly repository: PdfConversionRepository,
    private readonly cache: PdfCacheService,
    private readonly converter: ConverterClientService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.converter.isConfigured()) return;
    await this.repository.recoverInterrupted();
    this.timer = setInterval(() => this.wake(), POLL_MS);
    this.wake();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  wake(): void {
    void this.runOnce();
  }

  async runOnce(): Promise<void> {
    if (this.running || !this.converter.isConfigured()) return;
    this.running = true;
    try {
      const job = await this.repository.claimNext();
      if (job) await this.process(job);
    } catch (error) {
      this.logger.warn(`[book.convert_pdf_poll] [fail] durationMs=0 ${this.describeError(error)} - PDF conversion poll failed`);
    } finally {
      this.running = false;
    }
  }

  @Interval(CLEANUP_MS)
  async cleanupCache(): Promise<void> {
    const event = 'book.convert_pdf_cleanup';
    const startedAt = Date.now();
    // Pruning while a conversion is writing its partial file would delete it from under the worker.
    if (this.running) return;
    this.running = true;
    let removed = 0;
    try {
      for await (const fileIds of this.cache.cachedFileIds(CLEANUP_BATCH)) {
        const rows = new Map((await this.repository.findMany(fileIds)).map((row) => [row.fileId, row]));
        for (const fileId of fileIds) {
          const row = rows.get(fileId);
          removed += await this.cache.prune(fileId, row?.status === 'ready' ? row.sourceKey : null);
        }
      }
      if (removed > 0) this.logger.log(`[${event}] [end] durationMs=${Date.now() - startedAt} removed=${removed} - PDF cache cleanup completed`);
    } catch (error) {
      this.logger.warn(`[${event}] [fail] durationMs=${Date.now() - startedAt} ${this.describeError(error)} - PDF cache cleanup failed`);
    } finally {
      this.running = false;
    }
  }

  private async process(job: ClaimedConversion): Promise<void> {
    const event = 'book.convert_pdf';
    const startedAt = Date.now();
    this.logger.log(`[${event}] [start] fileId=${job.fileId} attempt=${job.attemptCount} - PDF conversion started`);
    let current = job;
    let partialPath: string | null = null;

    try {
      const source = await this.repository.findSource(job.fileId);
      if (!source) return;
      const sourceKey = pdfSourceKey(source);
      if (sourceKey !== job.sourceKey) {
        await this.repository.settle(job, { sourceKey });
        current = { ...job, sourceKey };
      }

      const sizeBytes = await this.sourceSize(source.absolutePath);
      if (sizeBytes > this.converter.maxSourceBytes) throw new ConversionError('too_large', false, 'Source file exceeds the conversion limit');

      await this.cache.prepare(job.fileId);
      const outputPath = this.cache.pathFor(job.fileId, sourceKey);
      partialPath = `${outputPath}.partial`;
      await this.converter.convertToPdf({
        sourcePath: source.absolutePath,
        sizeBytes,
        format: source.format!.toLowerCase(),
        outputPath: partialPath,
      });

      const outputBytes = (await stat(partialPath)).size;
      if (outputBytes === 0) throw new ConversionError('conversion_failed', true, 'Converter returned an empty PDF');
      await rename(partialPath, outputPath);
      partialPath = null;
      await this.cache.prune(job.fileId, sourceKey);
      await this.repository.settle(current, { status: 'ready', sizeBytes: outputBytes, errorCode: null, lastError: null });
      this.logger.log(
        `[${event}] [end] fileId=${job.fileId} durationMs=${Date.now() - startedAt} sizeBytes=${outputBytes} - PDF conversion completed`,
      );
    } catch (error) {
      await this.recordFailure(current, error);
      this.logger.warn(
        `[${event}] [fail] fileId=${job.fileId} durationMs=${Date.now() - startedAt} ${this.describeError(error)} - PDF conversion failed`,
      );
    } finally {
      if (partialPath) await rm(partialPath, { force: true });
    }
  }

  private async sourceSize(path: string): Promise<number> {
    try {
      return (await stat(path)).size;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new ConversionError('source_missing', false, 'Source file is missing');
      throw error;
    }
  }

  private async recordFailure(job: ClaimedConversion, error: unknown): Promise<void> {
    if (error instanceof ConverterUnavailableError) {
      await this.repository.settle(job, { status: 'pending', attemptCount: job.attemptCount - 1 });
      return;
    }
    const known = error instanceof ConversionError ? error : null;
    const retry = (known?.retryable ?? true) && job.attemptCount < MAX_ATTEMPTS;
    await this.repository.settle(job, {
      status: retry ? 'pending' : 'failed',
      errorCode: known?.code ?? 'conversion_failed',
      lastError: (error instanceof Error ? error.message : String(error)).slice(0, 2_000),
    });
  }

  private describeError(error: unknown): string {
    const errorClass = error instanceof Error ? error.name : 'Error';
    return `errorClass=${errorClass} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}"`;
  }
}
