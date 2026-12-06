import { Module } from '@nestjs/common';

import { BookModule } from '../book/book.module';
import { ConverterClientService } from './converter-client.service';
import { PdfCacheService } from './pdf-cache.service';
import { PdfConversionController } from './pdf-conversion.controller';
import { PdfConversionRepository } from './pdf-conversion.repository';
import { PdfConversionService } from './pdf-conversion.service';
import { PdfConversionWorker } from './pdf-conversion.worker';

@Module({
  imports: [BookModule],
  controllers: [PdfConversionController],
  providers: [PdfConversionService, PdfConversionWorker, PdfConversionRepository, PdfCacheService, ConverterClientService],
  exports: [PdfConversionService],
})
export class PdfConversionModule {}
