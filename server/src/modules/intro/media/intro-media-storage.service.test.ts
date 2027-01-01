import type { ConfigService } from '@nestjs/config';
import { mkdtemp, mkdir, readFile, rm, stat, symlink, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { randomUUID } from 'crypto';

import { INTRO_MEDIA_STORED_FILE_PATTERN } from './intro-media.constants';
import { IntroMediaStorageError, IntroMediaStorageService } from './intro-media-storage.service';

function storageFor(root: string): IntroMediaStorageService {
  return new IntroMediaStorageService({ get: () => root } as unknown as ConfigService);
}

describe('IntroMediaStorageService', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'intro-media-storage-'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('writes a private staging file and atomically publishes a regular webp file', async () => {
    const service = storageFor(root);
    const id = randomUUID();
    const bytes = Buffer.from('RIFF....WEBP');
    await service.save(id, bytes);

    const path = join(root, 'intro', `${id}.webp`);
    expect(await readFile(path)).toEqual(bytes);
    expect((await stat(join(root, 'intro'))).mode & 0o777).toBe(0o700);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(await service.read(id)).toEqual(bytes);
  });

  it('rejects a symlinked intro root', async () => {
    const service = storageFor(root);
    const id = randomUUID();
    const outside = join(root, 'outside');
    await mkdir(outside, { recursive: true });
    await rm(join(root, 'intro'), { recursive: true, force: true });
    await symlink(outside, join(root, 'intro'), 'dir');

    await expect(service.save(id, Buffer.from('x'))).rejects.toBeInstanceOf(IntroMediaStorageError);
  });

  it('does not follow a symlinked media file', async () => {
    const service = storageFor(root);
    const id = randomUUID();
    await service.save(id, Buffer.from('safe'));
    const target = join(root, 'outside-target');
    await writeFile(target, 'unsafe');
    await rm(join(root, 'intro', `${id}.webp`), { force: true });
    await symlink(target, join(root, 'intro', `${id}.webp`));

    expect(await service.read(id)).toBeNull();
  });

  it('reads an existing hinh-anh source under the canonical user folder', async () => {
    const service = storageFor(root);
    const fileName = `${randomUUID()}.png`;
    expect(INTRO_MEDIA_STORED_FILE_PATTERN.test(fileName)).toBe(true);
    const folder = join(root, 'users', '7', 'hinh-anh');
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, fileName), 'source');

    expect(await service.readHoaThienLienSource(7, fileName)).toEqual({ kind: 'ok', bytes: Buffer.from('source') });
  });

  it('refuses traversal and symlinked hinh-anh folders', async () => {
    const service = storageFor(root);
    const fileName = `${randomUUID()}.png`;
    const realFolder = join(root, 'real-hinh-anh');
    await mkdir(realFolder, { recursive: true });
    await mkdir(join(root, 'users', '7'), { recursive: true });
    await symlink(realFolder, join(root, 'users', '7', 'hinh-anh'), 'dir');

    expect((await service.readHoaThienLienSource(7, fileName)).kind).toBe('missing');
    expect((await service.readHoaThienLienSource(7, `../${fileName}`)).kind).toBe('missing');
  });

  it('does not follow symlinked bundled assets', async () => {
    const service = storageFor(root);
    const assets = join(root, 'assets');
    await mkdir(assets, { recursive: true });
    await writeFile(join(root, 'outside.webp'), 'unsafe');
    await symlink(join(root, 'outside.webp'), join(assets, 'default.webp'));

    expect(await service.readBundledAsset(assets, 'default.webp')).toBeNull();
  });
});
