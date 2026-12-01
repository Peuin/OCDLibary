import { forwardRef, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type { StringValue } from 'ms';
import { AuthModule } from '../auth/auth.module';
import { ContentIndexController } from './content-index.controller';
import { ContentIndexGateway } from './content-index.gateway';
import { ContentIndexOrchestrator } from './content-index-orchestrator.service';
import { EmbedWorker } from './embed-worker.service';
import { EmbeddingClient } from './embedding-client.service';
import { ContentSearchController } from './content-search.controller';
import { ContentSearchService } from './content-search.service';
import { LibraryModule } from '../library/library.module';

@Module({
  imports: [
    AuthModule,
    forwardRef(() => LibraryModule),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('auth.jwtSecret'),
        signOptions: { expiresIn: config.getOrThrow<StringValue | number>('auth.jwtExpiresIn') },
      }),
    }),
  ],
  controllers: [ContentIndexController, ContentSearchController],
  providers: [ContentIndexOrchestrator, ContentIndexGateway, EmbeddingClient, EmbedWorker, ContentSearchService],
  exports: [ContentIndexOrchestrator, EmbeddingClient, ContentSearchService],
})
export class ContentIndexModule {}
