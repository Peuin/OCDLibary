import {
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';

import type { RequestUser } from '../../../common/types/request-user';
import { sanitizeLogValue } from '../../../common/utils/log-sanitize.utils';
import { INTRO_MEDIA_MAX_BYTES, INTRO_MEDIA_UUID_PATTERN } from './intro-media.constants';
import { IntroMediaImageService } from './intro-media-image.service';
import { IntroMediaManifestService } from './intro-media-manifest.service';
import { IntroMediaRateLimitService } from './intro-media-rate-limit.service';
import { IntroMediaRepository } from './intro-media.repository';
import { IntroMediaStorageService } from './intro-media-storage.service';
import type { IntroMediaFileBody, IntroMediaPage, IntroMediaSummary, IntroMediaTransaction, ProcessedIntroImage } from './intro-media.types';
import type { IntroDefaultMediaRef } from './intro-media-manifest';

@Injectable()
export class IntroMediaService {
  private readonly logger = new Logger(IntroMediaService.name);

  constructor(
    private readonly repository: IntroMediaRepository,
    private readonly storage: IntroMediaStorageService,
    private readonly images: IntroMediaImageService,
    private readonly manifest: IntroMediaManifestService,
    private readonly rateLimit: IntroMediaRateLimitService,
  ) {}

  async listMedia(actor: RequestUser, page: number, size: number): Promise<IntroMediaPage> {
    const manifestIds = this.manifest.ids();
    const [items, total] = await this.database('intro_media.list', () =>
      Promise.all([this.repository.listForActor(actor.id, manifestIds, page, size), this.repository.countForActor(actor.id, manifestIds)]),
    );
    return { items, total };
  }

  async upload(actor: RequestUser, bytes: Buffer, mimeType: string | undefined): Promise<IntroMediaSummary> {
    const event = 'intro_media.upload';
    const startedAt = Date.now();
    this.logger.log(`[${event}] [start] userId=${actor.id} sizeBytes=${bytes.length} - intro media upload started`);
    this.rateLimit.consume(actor.id);
    const format = this.images.formatForMimeType(mimeType);
    if (!format) throw new UnsupportedMediaTypeException('Only JPEG, PNG and static WebP images are supported');
    const processed = await this.images.process(bytes, format);
    const created = await this.createMedia(actor.id, processed, event);
    this.logger.log(
      `[${event}] [end] userId=${actor.id} mediaId=${created.id} durationMs=${Date.now() - startedAt} width=${created.width} height=${created.height} bytes=${created.bytes} - intro media upload completed`,
    );
    return created;
  }

  async importFromHoaThienLien(actor: RequestUser, sourceId: number): Promise<IntroMediaSummary> {
    const event = 'intro_media.import';
    const startedAt = Date.now();
    this.logger.log(`[${event}] [start] userId=${actor.id} sourceId=${sourceId} - intro media import started`);
    this.rateLimit.consume(actor.id);
    const source = await this.database('intro_media.import_lookup', () => this.repository.findHoaThienLienSource(sourceId));
    if (!source || source.folder !== 'hinh-anh') throw new NotFoundException('Source image not found');
    if (source.format === 'gif') throw new UnsupportedMediaTypeException('GIF images are not supported');
    if (source.format !== 'jpeg' && source.format !== 'png' && source.format !== 'webp') {
      throw new UnsupportedMediaTypeException('Only JPEG, PNG and static WebP images are supported');
    }
    if (source.fileSize > INTRO_MEDIA_MAX_BYTES) throw new PayloadTooLargeException('Image exceeds 20 MB limit');

    let file;
    try {
      file = await this.storage.readHoaThienLienSource(source.userId, source.storedFileName);
    } catch (error) {
      this.logStorageFailure('intro_media.import_source', String(sourceId), startedAt, error);
      throw new ServiceUnavailableException('Intro media storage is temporarily unavailable');
    }
    if (file.kind === 'missing') throw new NotFoundException('Source image not found');
    if (file.kind === 'too-large') throw new PayloadTooLargeException('Image exceeds 20 MB limit');
    const processed = await this.images.process(file.bytes, source.format);
    const created = await this.createMedia(actor.id, processed, event);
    this.logger.log(
      `[${event}] [end] userId=${actor.id} mediaId=${created.id} sourceId=${sourceId} durationMs=${Date.now() - startedAt} width=${created.width} height=${created.height} bytes=${created.bytes} - intro media import completed`,
    );
    return created;
  }

  async getReaderFile(id: string): Promise<IntroMediaFileBody> {
    if (!(await this.isVisibleToReader(id))) throw new NotFoundException('Intro media not found');
    return this.readFile(id);
  }

  async getAdminFile(actor: RequestUser, id: string): Promise<IntroMediaFileBody> {
    const row = await this.database('intro_media.admin_lookup', () => this.repository.findById(id));
    if (!row) throw new NotFoundException('Intro media not found');
    const attached = await this.database('intro_media.admin_ref_lookup', () => this.repository.hasRef(id));
    if (!this.manifest.has(id) && !attached && row.createdBy !== actor.id) throw new NotFoundException('Intro media not found');
    return this.readFile(id);
  }

  async isVisibleToReader(id: string): Promise<boolean> {
    const row = await this.database('intro_media.reader_lookup', () => this.repository.findById(id));
    if (!row) return false;
    const refs = await this.database('intro_media.reader_refs', () => this.repository.findRefsWithPage(id));
    if (refs.some((ref) => isVisibleSectionRef(ref.section, ref.sections))) return true;
    const page = await this.database('intro_media.reader_page', () => this.repository.getPageState());
    return (page?.revision ?? 0) === 0 && this.manifest.has(id);
  }

  async assertAttachable(tx: IntroMediaTransaction, actorId: number, ids: string[]): Promise<void> {
    const uniqueIds = [...new Set(ids)];
    if (uniqueIds.length === 0) return;
    if (uniqueIds.some((id) => !INTRO_MEDIA_UUID_PATTERN.test(id))) {
      throw new UnprocessableEntityException({ code: 'INTRO_MEDIA_INVALID_ID' });
    }

    const rows = await this.database('intro_media.assert_attachable', () => this.repository.findAttachableRows(uniqueIds, tx, true));
    const byId = new Map(rows.map((row) => [row.id, row]));
    const rejected = uniqueIds.filter((id) => {
      if (this.manifest.has(id)) return false;
      const row = byId.get(id);
      return !row || (!row.attached && row.createdBy !== actorId);
    });
    if (rejected.length > 0) throw new UnprocessableEntityException({ code: 'INTRO_MEDIA_UNATTACHABLE', mediaIds: rejected });
  }

  getDefaultMediaRef(section: string, slot: string): Promise<{ id: string; alt: string } | null> {
    const ref = this.manifest.getDefaultMediaRef(section, slot);
    return Promise.resolve(ref ? { id: ref.mediaId, alt: ref.alt } : null);
  }

  getDefaultMediaRefs(): readonly IntroDefaultMediaRef[] {
    return this.manifest.getDefaultMediaRefs();
  }

  private async createMedia(actorId: number, processed: ProcessedIntroImage, event: string): Promise<IntroMediaSummary> {
    const id = randomUUID();
    const startedAt = Date.now();
    try {
      await this.storage.save(id, processed.bytes);
    } catch (error) {
      this.logStorageFailure(event, id, startedAt, error);
      throw new ServiceUnavailableException('Intro media storage is temporarily unavailable');
    }

    let created: boolean;
    try {
      created = await this.repository.createIfMissing({
        id,
        width: processed.width,
        height: processed.height,
        bytes: processed.bytes.length,
        sha256: processed.sha256,
        createdBy: actorId,
      });
    } catch (error) {
      this.logOrphanedMedia(event, id, startedAt, error);
      throw new ServiceUnavailableException('Intro media database is temporarily unavailable');
    }
    if (!created) {
      this.logOrphanedMedia(event, id, startedAt, new ServiceUnavailableException('Intro media id conflict'));
      throw new ServiceUnavailableException('Intro media database is temporarily unavailable');
    }

    return { id, width: processed.width, height: processed.height, bytes: processed.bytes.length };
  }

  private async readFile(id: string): Promise<IntroMediaFileBody> {
    const startedAt = Date.now();
    try {
      const bytes = await this.storage.read(id);
      if (!bytes) throw new NotFoundException('Intro media not found');
      return { bytes };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      this.logStorageFailure('intro_media.read', id, startedAt, error);
      throw new ServiceUnavailableException('Intro media storage is temporarily unavailable');
    }
  }

  private logOrphanedMedia(event: string, id: string, startedAt: number, error: unknown): void {
    this.logger.warn(
      `[${event}] [fail] mediaId=${id} durationMs=${Date.now() - startedAt} orphaned=true errorClass=${errorName(error)} error="${sanitizeLogValue(errorMessage(error))}" - media database write failed`,
    );
  }

  private async database<T>(event: string, work: () => Promise<T>): Promise<T> {
    const startedAt = Date.now();
    try {
      return await work();
    } catch (error) {
      this.logger.warn(
        `[${event}] [fail] durationMs=${Date.now() - startedAt} errorClass=${errorName(error)} error="${sanitizeLogValue(errorMessage(error))}" - media database operation failed`,
      );
      throw new ServiceUnavailableException('Intro media database is temporarily unavailable');
    }
  }

  private logStorageFailure(event: string, mediaId: string, startedAt: number, error: unknown): void {
    this.logger.warn(
      `[${event}] [fail] mediaId=${mediaId} durationMs=${Date.now() - startedAt} errorClass=${errorName(error)} error="${sanitizeLogValue(errorMessage(error))}" - media storage operation failed`,
    );
  }
}

function isVisibleSectionRef(section: string, sections: unknown): boolean {
  if (!sections || typeof sections !== 'object' || Array.isArray(sections)) return false;
  if (!['banner', 'vietnam', 'saints', 'media'].includes(section)) return false;
  const value = (sections as Record<string, unknown>)[section];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (record.visible !== true) return false;
  if (section === 'media') return record.galleryEnabled === true;
  return true;
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'Error';
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
