import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { stat } from 'fs/promises';
import { join } from 'path';

import { sanitizeLogValue } from '../../../common/utils/log-sanitize.utils';
import {
  INTRO_MEDIA_MANIFEST,
  findIntroDefaultMediaRef,
  INTRO_DEFAULT_MEDIA_REFS,
  type IntroDefaultMediaRef,
  type IntroMediaManifestEntry,
} from './intro-media-manifest';
import { IntroMediaImageService } from './intro-media-image.service';
import { IntroMediaRepository } from './intro-media.repository';
import { IntroMediaStorageService } from './intro-media-storage.service';
import type { IntroMediaRow } from './intro-media.types';

export interface IntroMediaManifestBootstrapReport {
  registered: number;
  alreadyPresent: number;
  missing: string[];
  invalid: string[];
}

@Injectable()
export class IntroMediaManifestService implements OnApplicationBootstrap {
  private readonly logger = new Logger(IntroMediaManifestService.name);

  constructor(
    private readonly repository: IntroMediaRepository,
    private readonly storage: IntroMediaStorageService,
    private readonly images: IntroMediaImageService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      const report = await this.ensureDefaultAssets();
      if (report.missing.length > 0 || report.invalid.length > 0) {
        this.logger.warn(
          `[intro_media.manifest] [fail] registered=${report.registered} alreadyPresent=${report.alreadyPresent} missing=${report.missing.length} invalid=${report.invalid.length} missingAssets="${sanitizeLogValue(report.missing.join(','))}" invalidAssets="${sanitizeLogValue(report.invalid.join(','))}" error="default intro media assets are incomplete" - manifest bootstrap incomplete`,
        );
      } else {
        this.logger.log(
          `[intro_media.manifest] [end] registered=${report.registered} alreadyPresent=${report.alreadyPresent} missing=0 invalid=0 - manifest bootstrap completed`,
        );
      }
    } catch (error) {
      const errorClass = error instanceof Error ? error.name : 'Error';
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`[intro_media.manifest] [fail] errorClass=${errorClass} error="${sanitizeLogValue(message)}" - manifest bootstrap failed`);
    }
  }

  ids(): string[] {
    return INTRO_MEDIA_MANIFEST.map((entry) => entry.id);
  }

  has(id: string): boolean {
    return INTRO_MEDIA_MANIFEST.some((entry) => entry.id === id);
  }

  getDefaultMediaRef(section: string, slot: string): IntroDefaultMediaRef | undefined {
    return findIntroDefaultMediaRef(section, slot);
  }

  getDefaultMediaRefs(): readonly IntroDefaultMediaRef[] {
    return INTRO_DEFAULT_MEDIA_REFS;
  }

  async ensureDefaultAssets(
    assetRoot?: string,
    entries: readonly IntroMediaManifestEntry[] = INTRO_MEDIA_MANIFEST,
  ): Promise<IntroMediaManifestBootstrapReport> {
    const root = assetRoot ?? (await this.findAssetRoot());
    const report: IntroMediaManifestBootstrapReport = { registered: 0, alreadyPresent: 0, missing: [], invalid: [] };

    for (const entry of entries) {
      const bytes = await this.storage.readBundledAsset(root, entry.assetFileName);
      if (!bytes) {
        report.missing.push(entry.assetFileName);
        continue;
      }

      let inspected: { width: number; height: number; sha256: string };
      try {
        inspected = await this.images.inspectPackagedWebp(bytes);
      } catch {
        report.invalid.push(entry.assetFileName);
        continue;
      }
      if (!entry.sha256 || inspected.sha256 !== entry.sha256) {
        report.invalid.push(entry.assetFileName);
        continue;
      }

      const existing = await this.repository.findById(entry.id);
      if (existing && this.matchesAsset(existing, inspected, bytes.length)) {
        const stored = await this.storage.read(entry.id);
        if (stored?.equals(bytes)) {
          report.alreadyPresent += 1;
          continue;
        }
        await this.storage.save(entry.id, bytes);
        report.alreadyPresent += 1;
        continue;
      }
      if (existing) {
        report.invalid.push(entry.assetFileName);
        continue;
      }

      await this.storage.save(entry.id, bytes);
      let created: boolean;
      try {
        created = await this.repository.createIfMissing({
          id: entry.id,
          width: inspected.width,
          height: inspected.height,
          bytes: bytes.length,
          sha256: inspected.sha256,
          createdBy: null,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(
          `[intro_media.manifest] [fail] mediaId=${entry.id} orphaned=true errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(message)}" - manifest media database write failed`,
        );
        throw error;
      }
      if (created) {
        report.registered += 1;
        continue;
      }

      const raced = await this.repository.findById(entry.id);
      if (raced && this.matchesAsset(raced, inspected, bytes.length)) report.alreadyPresent += 1;
      else report.invalid.push(entry.assetFileName);
    }
    return report;
  }

  private matchesAsset(row: IntroMediaRow, inspected: { width: number; height: number; sha256: string }, bytes: number): boolean {
    return row.width === inspected.width && row.height === inspected.height && row.bytes === bytes && row.sha256 === inspected.sha256;
  }

  private async findAssetRoot(): Promise<string> {
    const candidates = [join(__dirname, 'assets'), join(process.cwd(), 'src/modules/intro/media/assets')];
    for (const candidate of candidates) {
      if ((await stat(candidate).catch(() => null))?.isDirectory()) return candidate;
    }
    return candidates[0]!;
  }
}
