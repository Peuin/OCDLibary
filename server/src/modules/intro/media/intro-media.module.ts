import { Module } from '@nestjs/common';

import { IntroMediaController } from './intro-media.controller';
import { IntroMediaImageService } from './intro-media-image.service';
import { IntroMediaManifestService } from './intro-media-manifest.service';
import { IntroMediaRateLimitService } from './intro-media-rate-limit.service';
import { IntroMediaRepository } from './intro-media.repository';
import { IntroMediaService } from './intro-media.service';
import { IntroMediaStorageService } from './intro-media-storage.service';

@Module({
  controllers: [IntroMediaController],
  providers: [
    IntroMediaService,
    IntroMediaRepository,
    IntroMediaStorageService,
    IntroMediaImageService,
    IntroMediaManifestService,
    IntroMediaRateLimitService,
  ],
  exports: [IntroMediaService, IntroMediaManifestService],
})
export class IntroMediaModule {}
