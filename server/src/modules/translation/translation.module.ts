import { Module } from '@nestjs/common';
import { BookModule } from '../book/book.module';
import { AuthModule } from '../auth/auth.module';
import { TranslationAdminController } from './translation-admin.controller';
import { TranslationAdminService } from './translation-admin.service';
import { TranslationController } from './translation.controller';
import { TranslationService } from './translation.service';
import { OpenAiTranslationProvider } from './providers/openai-compatible-translation.provider';
import { TranslationJobController } from './translation-job.controller';
import { TranslationJobService } from './translation-job.service';
import { TranslationJobWorker } from './translation-job.worker';
import { EpubTranslatorService } from './epub-translator.service';
@Module({
  imports: [BookModule, AuthModule],
  controllers: [TranslationAdminController, TranslationController, TranslationJobController],
  providers: [
    TranslationAdminService,
    TranslationService,
    TranslationJobService,
    TranslationJobWorker,
    EpubTranslatorService,
    OpenAiTranslationProvider,
  ],
})
export class TranslationModule {}
