import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash } from 'crypto';
import sharp from 'sharp';
import {
  DEFAULT_HOA_THIEN_LIEN_DISPLAY,
  HOA_THIEN_LIEN_EFFECTS,
  HOA_THIEN_LIEN_INTERVALS,
  HOA_THIEN_LIEN_MIME_TYPES,
  type HoaThienLienDetails,
  type HoaThienLienDisplay,
  type HoaThienLienFolder,
  type HoaThienLienImage,
  type HoaThienLienImageFormat,
  type HoaThienLienImagePage,
  type HoaThienLienRandomResponse,
} from '@bookorbit/types';

import { APP_SETTING_KEYS } from '../../common/constants/app-settings.constants';
import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import type { HoaThienLienImageRow } from '../../db/schema';
import { AppSettingsService } from '../app-settings/app-settings.service';
import type { ListHoaThienLienDto } from './dto/list-hoa-thien-lien.dto';
import type { RandomHoaThienLienDto } from './dto/random-hoa-thien-lien.dto';
import { HoaThienLienStorageService } from './hoa-thien-lien-storage.service';
import { HoaThienLienRepository } from './hoa-thien-lien.repository';

const THUMBNAIL_SIZE_PX = 960;
const MAX_INPUT_PIXELS = 100_000_000;
const MAX_FILE_NAME_LENGTH = 500;

interface InspectedImage {
  format: HoaThienLienImageFormat;
  width: number;
  height: number;
  thumbnail: Buffer;
}

export interface HoaThienLienFile {
  path: string;
  mimeType: string;
  etag: string;
}

/** Galleries shared by every account. The controller limits changes to users who manage app settings. */
@Injectable()
export class HoaThienLienService {
  private readonly logger = new Logger(HoaThienLienService.name);

  constructor(
    private readonly repo: HoaThienLienRepository,
    private readonly storage: HoaThienLienStorageService,
    private readonly settings: AppSettingsService,
  ) {}

  async list(query: ListHoaThienLienDto): Promise<HoaThienLienImagePage> {
    const [rows, total] = await Promise.all([this.repo.findPage(query.folder, query.page, query.size), this.repo.countInFolder(query.folder)]);
    return { items: rows.map(toResponse), total, page: query.page, size: query.size };
  }

  async pickRandom({ excludeId, excludePictureId }: RandomHoaThienLienDto): Promise<HoaThienLienRandomResponse> {
    const image = await this.pickFrom('hoa-thien-lien', excludeId);
    const matching = image?.name ? await this.pickFrom('hinh-anh', excludePictureId, image.name) : undefined;
    const picture = matching ?? (await this.pickFrom('hinh-anh', excludePictureId));
    return { image: image ? toResponse(image) : null, picture: picture ? toResponse(picture) : null };
  }

  async getDisplay(): Promise<HoaThienLienDisplay> {
    const raw = await this.settings.getValue(APP_SETTING_KEYS.HOA_THIEN_LIEN_DISPLAY);
    return parseDisplay(raw) ?? DEFAULT_HOA_THIEN_LIEN_DISPLAY;
  }

  async saveDisplay({ effect, intervalSeconds }: HoaThienLienDisplay): Promise<HoaThienLienDisplay> {
    const display = { effect, intervalSeconds };
    await this.settings.setValue(APP_SETTING_KEYS.HOA_THIEN_LIEN_DISPLAY, JSON.stringify(display));
    return display;
  }

  async upload(user: RequestUser, folder: HoaThienLienFolder, bytes: Buffer, originalFileName: string): Promise<HoaThienLienImage> {
    const event = 'hoa_thien_lien.upload';
    const startedAt = Date.now();
    this.logger.log(`[${event}] [start] userId=${user.id} folder=${folder} sizeBytes=${bytes.length} - image upload started`);

    try {
      const { format, width, height, thumbnail } = await this.inspect(bytes);
      const storedFileName = await this.storage.save(user.id, folder, format, bytes, thumbnail);

      let row: HoaThienLienImageRow | undefined;
      try {
        row = await this.repo.createIfNew({
          userId: user.id,
          folder,
          originalFileName: originalFileName.slice(0, MAX_FILE_NAME_LENGTH),
          storedFileName,
          format,
          width,
          height,
          fileSize: bytes.length,
          fileHash: createHash('sha256').update(bytes).digest('hex'),
        });
        if (!row) throw new ConflictException('This image has already been uploaded');
      } catch (error) {
        await this.storage.delete(user.id, folder, storedFileName);
        throw error;
      }

      this.logger.log(
        `[${event}] [end] userId=${user.id} imageId=${row.id} durationMs=${Date.now() - startedAt} format=${format} - image upload completed`,
      );
      return toResponse(row);
    } catch (error) {
      const errorClass = error instanceof Error ? error.name : 'Error';
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `[${event}] [fail] userId=${user.id} durationMs=${Date.now() - startedAt} errorClass=${errorClass} error="${sanitizeLogValue(message)}" - image upload failed`,
      );
      throw error;
    }
  }

  async updateDetails(id: number, details: HoaThienLienDetails): Promise<HoaThienLienImage> {
    const row = await this.repo.updateDetails(id, pickDetails(details));
    if (!row) throw new NotFoundException('Image not found');
    return toResponse(row);
  }

  async remove(user: RequestUser, id: number): Promise<void> {
    const image = await this.findExisting(id);
    await this.repo.delete(id);
    await this.storage.delete(image.userId, image.folder, image.storedFileName);
    this.logger.log(`[hoa_thien_lien.delete] [end] userId=${user.id} imageId=${id} - image deleted`);
  }

  async getOriginal(id: number): Promise<HoaThienLienFile> {
    const image = await this.findExisting(id);
    const path = await this.storage.findOriginal(image.userId, image.folder, image.storedFileName);
    if (!path) throw new NotFoundException('Image file not found on disk');
    return { path, mimeType: HOA_THIEN_LIEN_MIME_TYPES[image.format], etag: `"${image.fileHash}"` };
  }

  async getThumbnail(id: number): Promise<HoaThienLienFile> {
    const image = await this.findExisting(id);
    const path = await this.storage.findThumbnail(image.userId, image.folder, image.storedFileName);
    if (!path) throw new NotFoundException('Image thumbnail not found on disk');
    return { path, mimeType: 'image/webp', etag: `"${image.fileHash}-thumb${THUMBNAIL_SIZE_PX}"` };
  }

  /** A different image from `excludeId` whenever there are at least two to choose from. */
  private async pickFrom(folder: HoaThienLienFolder, excludeId?: number, name?: string): Promise<HoaThienLienImageRow | undefined> {
    const other = await this.repo.findRandom(folder, { excludeId, name });
    return other ?? (excludeId === undefined ? undefined : this.repo.findRandom(folder, { name }));
  }

  private async findExisting(id: number): Promise<HoaThienLienImageRow> {
    const image = await this.repo.findById(id);
    if (!image) throw new NotFoundException('Image not found');
    return image;
  }

  private async inspect(bytes: Buffer): Promise<InspectedImage> {
    if (bytes.length === 0) throw new BadRequestException('File is empty');
    try {
      const source = sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS });
      const { format, autoOrient } = await source.metadata();
      if (!isSupportedFormat(format)) throw new BadRequestException('Only JPEG, PNG, WebP and GIF images are supported');
      const thumbnail = await source
        .rotate()
        .resize(THUMBNAIL_SIZE_PX, THUMBNAIL_SIZE_PX, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
      return { format, width: autoOrient.width, height: autoOrient.height, thumbnail };
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException('Invalid image file');
    }
  }
}

function parseDisplay(raw: string | null | undefined): HoaThienLienDisplay | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as HoaThienLienDisplay;
    const valid = HOA_THIEN_LIEN_EFFECTS.includes(value?.effect) && HOA_THIEN_LIEN_INTERVALS.includes(value.intervalSeconds);
    return valid ? { effect: value.effect, intervalSeconds: value.intervalSeconds } : null;
  } catch {
    return null;
  }
}

function isSupportedFormat(format: string | undefined): format is HoaThienLienImageFormat {
  return format !== undefined && Object.hasOwn(HOA_THIEN_LIEN_MIME_TYPES, format);
}

function pickDetails(source: HoaThienLienDetails): HoaThienLienDetails {
  return {
    name: source.name,
    years: source.years,
    feastDay: source.feastDay,
    biography: source.biography,
    quoteTitle: source.quoteTitle,
    quote: source.quote,
    quoteSource: source.quoteSource,
  };
}

function toResponse(row: HoaThienLienImageRow): HoaThienLienImage {
  return {
    id: row.id,
    originalFileName: row.originalFileName,
    format: row.format,
    width: row.width,
    height: row.height,
    fileSize: row.fileSize,
    createdAt: row.createdAt.toISOString(),
    ...pickDetails(row),
  };
}
