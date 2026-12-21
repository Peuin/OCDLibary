import { Module } from '@nestjs/common';
import { BookModule } from '../book/book.module';
import { AuthModule } from '../auth/auth.module';
import { TranslationAdminController } from './translation-admin.controller';
import { TranslationAdminService } from './translation-admin.service';
import { TranslationController } from './translation.controller';
import { TranslationService } from './translation.service';
import { OpenAiTranslationProvider } from './providers/openai-compatible-translation.provider';
import { LibreTranslateProvider } from './providers/libretranslate.provider';
import { ProviderGate } from './providers/provider-gate';
import { TranslationEngineRegistry } from './providers/translation-engine.registry';
import { TranslationJobController } from './translation-job.controller';
import { TranslationJobService } from './translation-job.service';
import { TranslationJobWorker } from './translation-job.worker';
import { EpubTranslatorService } from './epub-translator.service';
import { TranslationAutoController } from './translation-auto.controller';
import { TranslationAutoRepository } from './translation-auto.repository';
import { TranslationAutoService } from './translation-auto.service';
@Module({
  imports: [BookModule, AuthModule],
  controllers: [TranslationAdminController, TranslationAutoController, TranslationController, TranslationJobController],
  providers: [
    TranslationAdminService,
    TranslationService,
    TranslationJobService,
    TranslationJobWorker,
    TranslationAutoService,
    TranslationAutoRepository,
    EpubTranslatorService,
    OpenAiTranslationProvider,
    LibreTranslateProvider,
    ProviderGate,
    TranslationEngineRegistry,
  ],
})
export class TranslationModule {}
