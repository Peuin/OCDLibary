import { Module } from '@nestjs/common';

import { BookModule } from '../book/book.module';
import { ConverterModule } from '../converter/converter.module';
import { PdfCacheService } from './pdf-cache.service';
import { PdfConversionController } from './pdf-conversion.controller';
import { PdfConversionRepository } from './pdf-conversion.repository';
import { PdfConversionService } from './pdf-conversion.service';
import { PdfConversionWorker } from './pdf-conversion.worker';

@Module({
  imports: [BookModule, ConverterModule],
  controllers: [PdfConversionController],
  providers: [PdfConversionService, PdfConversionWorker, PdfConversionRepository, PdfCacheService],
  exports: [PdfConversionService],
})
export class PdfConversionModule {}
