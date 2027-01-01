import { Module } from '@nestjs/common';
import { IntroController } from './intro.controller';
import { IntroRepository } from './intro.repository';
import { IntroService } from './intro.service';
import { INTRO_MEDIA_PORT } from './intro-media.port';
import { IntroMediaModule } from './media/intro-media.module';
import { IntroMediaService } from './media/intro-media.service';

@Module({
  controllers: [IntroController],
  imports: [IntroMediaModule],
  providers: [IntroRepository, IntroService, { provide: INTRO_MEDIA_PORT, useExisting: IntroMediaService }],
  exports: [IntroService],
})
export class IntroModule {}
