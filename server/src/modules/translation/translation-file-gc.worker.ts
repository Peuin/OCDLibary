import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { TranslationFileService } from './translation-file.service';

@Injectable()
export class TranslationFileGcWorker {
  private readonly logger = new Logger(TranslationFileGcWorker.name);
  private running = false;
  constructor(private readonly files: TranslationFileService) {}

  @Interval(60_000)
  async collect() {
    if (this.running) return;
    this.running = true;
    try {
      await this.files.collectGarbage();
      await this.files.collectOrphans();
    } catch (error) {
      this.logger.error(`[translation_file.gc] [fail] errorClass=${error instanceof Error ? error.name : 'unknown'} - cleanup batch failed`);
    } finally {
      this.running = false;
    }
  }
}
