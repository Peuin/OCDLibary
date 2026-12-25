import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { constants as fsConstants } from 'fs';
import { access, mkdir, unlink, writeFile } from 'fs/promises';
import { join } from 'path';
import type { HoaThienLienFolder, HoaThienLienImageFormat } from '@bookorbit/types';

import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';

const EXTENSIONS: Record<HoaThienLienImageFormat, string> = { jpeg: 'jpg', png: 'png', webp: 'webp', gif: 'gif' };

@Injectable()
export class HoaThienLienStorageService {
  private readonly logger = new Logger(HoaThienLienStorageService.name);
  private readonly appDataPath: string;

  constructor(private readonly config: ConfigService) {
    this.appDataPath = this.config.get<string>('storage.appDataPath')!;
  }

  async save(userId: number, folder: HoaThienLienFolder, format: HoaThienLienImageFormat, original: Buffer, thumbnail: Buffer): Promise<string> {
    await mkdir(this.dir(userId, folder), { recursive: true });
    const storedFileName = `${randomUUID()}.${EXTENSIONS[format]}`;
    try {
      await writeFile(this.originalPath(userId, folder, storedFileName), original);
      await writeFile(this.thumbnailPath(userId, folder, storedFileName), thumbnail);
    } catch (error) {
      await this.delete(userId, folder, storedFileName);
      throw error;
    }
    return storedFileName;
  }

  async delete(userId: number, folder: HoaThienLienFolder, storedFileName: string): Promise<void> {
    await Promise.all([
      this.unlinkIfPresent(this.originalPath(userId, folder, storedFileName)),
      this.unlinkIfPresent(this.thumbnailPath(userId, folder, storedFileName)),
    ]);
  }

  async findOriginal(userId: number, folder: HoaThienLienFolder, storedFileName: string): Promise<string | null> {
    return this.readablePath(this.originalPath(userId, folder, storedFileName));
  }

  async findThumbnail(userId: number, folder: HoaThienLienFolder, storedFileName: string): Promise<string | null> {
    return this.readablePath(this.thumbnailPath(userId, folder, storedFileName));
  }

  private async readablePath(path: string): Promise<string | null> {
    try {
      await access(path, fsConstants.R_OK);
      return path;
    } catch {
      return null;
    }
  }

  private async unlinkIfPresent(path: string): Promise<void> {
    await unlink(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return;
      this.logger.warn(
        `[hoa_thien_lien.delete_file] [fail] path="${sanitizeLogValue(path)}" errorClass=${error.name} error="${sanitizeLogValue(error.message)}" - image file removal failed`,
      );
    });
  }

  private originalPath(userId: number, folder: HoaThienLienFolder, storedFileName: string): string {
    return join(this.dir(userId, folder), storedFileName);
  }

  private thumbnailPath(userId: number, folder: HoaThienLienFolder, storedFileName: string): string {
    return join(this.dir(userId, folder), `${storedFileName}.thumb.webp`);
  }

  private dir(userId: number, folder: HoaThienLienFolder): string {
    return join(this.appDataPath, 'users', String(userId), folder);
  }
}
