import { mkdir, opendir, readdir, rm, stat } from 'fs/promises';
import { join } from 'path';

import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';

import { storageConfig } from '../../config/config';

@Injectable()
export class PdfCacheService {
  private readonly rootPath: string;

  constructor(@Inject(storageConfig.KEY) storage: ConfigType<typeof storageConfig>) {
    this.rootPath = join(storage.appDataPath, '.pdf-cache');
  }

  pathFor(fileId: number, sourceKey: string): string {
    return join(this.rootPath, String(fileId), `${sourceKey}.pdf`);
  }

  async prepare(fileId: number): Promise<void> {
    await mkdir(join(this.rootPath, String(fileId)), { recursive: true });
  }

  async sizeOf(fileId: number, sourceKey: string): Promise<number | null> {
    try {
      const stats = await stat(this.pathFor(fileId, sourceKey));
      return stats.isFile() ? stats.size : null;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async *cachedFileIds(batchSize: number): AsyncGenerator<number[]> {
    let batch: number[] = [];
    try {
      for await (const entry of await opendir(this.rootPath)) {
        if (!entry.isDirectory() || !/^\d+$/.test(entry.name)) continue;
        batch.push(Number(entry.name));
        if (batch.length === batchSize) {
          yield batch;
          batch = [];
        }
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    if (batch.length > 0) yield batch;
  }

  /** Removes everything cached for a file except the current PDF, or the whole folder when there is none to keep. */
  async prune(fileId: number, keepSourceKey: string | null): Promise<number> {
    const directory = join(this.rootPath, String(fileId));
    if (keepSourceKey === null) {
      await rm(directory, { recursive: true, force: true });
      return 1;
    }
    const keep = `${keepSourceKey}.pdf`;
    const stale = (await readdir(directory)).filter((name) => name !== keep);
    for (const name of stale) await rm(join(directory, name), { force: true });
    return stale.length;
  }
}
