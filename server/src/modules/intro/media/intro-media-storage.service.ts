import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { constants as fsConstants } from 'fs';
import { chmod, mkdir, open, realpath, rename, unlink } from 'fs/promises';
import type { FileHandle } from 'fs/promises';
import { basename, isAbsolute, join, relative, resolve, sep } from 'path';

import { INTRO_MEDIA_MAX_BYTES, INTRO_MEDIA_STORED_FILE_PATTERN, INTRO_MEDIA_UUID_PATTERN } from './intro-media.constants';

export class IntroMediaStorageError extends Error {}

export type HoaThienLienSourceRead = { kind: 'ok'; bytes: Buffer } | { kind: 'missing' } | { kind: 'too-large'; size: number };

@Injectable()
export class IntroMediaStorageService {
  private readonly appDataPath: string;

  constructor(private readonly config: ConfigService) {
    this.appDataPath = this.config.get<string>('storage.appDataPath')!;
  }

  async save(id: string, bytes: Buffer): Promise<void> {
    this.assertMediaId(id);
    const root = await this.introRoot(true);
    if (!root) throw new IntroMediaStorageError('intro media root is unavailable');
    const finalPath = join(root, `${id}.webp`);
    this.assertInside(root, finalPath);
    const stagingPath = join(root, `.${id}.${randomUUID()}.tmp`);
    this.assertInside(root, stagingPath);

    let published = false;
    try {
      await this.writeFileNoFollow(stagingPath, bytes);
      await rename(stagingPath, finalPath);
      published = true;
    } finally {
      if (!published) await unlink(stagingPath).catch(() => undefined);
    }
  }

  async read(id: string): Promise<Buffer | null> {
    this.assertMediaId(id);
    const root = await this.introRoot(false);
    if (!root) return null;
    const path = join(root, `${id}.webp`);
    this.assertInside(root, path);
    const handle = await this.openReadNoFollow(path);
    if (!handle) return null;
    try {
      const stat = await handle.stat();
      if (!stat.isFile()) return null;
      return await handle.readFile();
    } finally {
      await handle.close().catch(() => undefined);
    }
  }

  async readHoaThienLienSource(userId: number, storedFileName: string): Promise<HoaThienLienSourceRead> {
    if (!Number.isSafeInteger(userId) || userId < 1 || !INTRO_MEDIA_STORED_FILE_PATTERN.test(storedFileName)) return { kind: 'missing' };
    let folderReal: string;
    try {
      const appDataReal = await realpath(this.appDataPath);
      const expectedFolder = join(appDataReal, 'users', String(userId), 'hinh-anh');
      folderReal = await realpath(expectedFolder);
      if (folderReal !== expectedFolder) return { kind: 'missing' };
    } catch (error) {
      if (isMissingFileError(error)) return { kind: 'missing' };
      throw error;
    }

    const path = join(folderReal, storedFileName);
    if (basename(path) !== storedFileName) return { kind: 'missing' };
    this.assertInside(folderReal, path);
    const handle = await this.openReadNoFollow(path);
    if (!handle) return { kind: 'missing' };
    try {
      const stat = await handle.stat();
      if (!stat.isFile()) return { kind: 'missing' };
      if (stat.size > INTRO_MEDIA_MAX_BYTES) return { kind: 'too-large', size: stat.size };
      return { kind: 'ok', bytes: await handle.readFile() };
    } finally {
      await handle.close().catch(() => undefined);
    }
  }

  async readBundledAsset(directory: string, fileName: string): Promise<Buffer | null> {
    if (!/^[a-z0-9][a-z0-9._-]*\.webp$/i.test(fileName)) return null;
    let directoryReal: string;
    try {
      directoryReal = await realpath(resolve(directory));
    } catch {
      return null;
    }
    const path = join(directoryReal, fileName);
    if (basename(path) !== fileName) return null;
    this.assertInside(directoryReal, path);
    const handle = await this.openReadNoFollow(path);
    if (!handle) return null;
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size === 0 || stat.size > INTRO_MEDIA_MAX_BYTES) return null;
      return await handle.readFile();
    } finally {
      await handle.close().catch(() => undefined);
    }
  }

  private async writeFileNoFollow(path: string, bytes: Buffer): Promise<void> {
    const flags = fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | fsConstants.O_NOFOLLOW;
    const handle = await open(path, flags, 0o600);
    try {
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close().catch(() => undefined);
    }
  }

  private async openReadNoFollow(path: string): Promise<FileHandle | null> {
    try {
      return await open(path, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW);
    } catch (error) {
      if (isMissingFileError(error)) return null;
      throw error;
    }
  }

  private async introRoot(create: boolean): Promise<string | null> {
    try {
      if (create) await mkdir(this.appDataPath, { recursive: true });
      const appDataReal = await realpath(this.appDataPath);
      const expectedRoot = join(appDataReal, 'intro');
      if (create) await mkdir(expectedRoot, { recursive: true, mode: 0o700 });
      const rootReal = await realpath(expectedRoot);
      if (rootReal !== expectedRoot) throw new IntroMediaStorageError('intro media root must not be a symlink');
      if (create) await chmod(expectedRoot, 0o700);
      return expectedRoot;
    } catch (error) {
      if (!create && isMissingFileError(error)) return null;
      throw error;
    }
  }

  private assertMediaId(id: string): void {
    if (!INTRO_MEDIA_UUID_PATTERN.test(id)) throw new IntroMediaStorageError('invalid intro media id');
  }

  private assertInside(root: string, path: string): void {
    const rel = relative(root, path);
    if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel))
      throw new IntroMediaStorageError('intro media path escapes its root');
  }
}

function isMissingFileError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return code === 'ENOENT' || code === 'ENOTDIR' || code === 'ELOOP';
}
