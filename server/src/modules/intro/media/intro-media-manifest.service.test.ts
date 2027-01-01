import type { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import sharp from 'sharp';

import { INTRO_MEDIA_MANIFEST, type IntroMediaManifestEntry } from './intro-media-manifest';
import { IntroMediaImageService } from './intro-media-image.service';
import { IntroMediaManifestService } from './intro-media-manifest.service';
import type { IntroMediaRepository } from './intro-media.repository';
import { IntroMediaStorageService } from './intro-media-storage.service';
import type { IntroMediaRow } from './intro-media.types';

function repositoryMock() {
  const rows = new Map<string, IntroMediaRow>();
  return {
    rows,
    findById: vi.fn((id: string) => Promise.resolve(rows.get(id))),
    createIfMissing: vi.fn((row: Omit<IntroMediaRow, 'createdAt'>) => {
      if (rows.has(row.id)) return Promise.resolve(false);
      rows.set(row.id, { ...row, createdAt: new Date() });
      return Promise.resolve(true);
    }),
  };
}

function pinnedEntries(webp: Buffer): IntroMediaManifestEntry[] {
  const sha256 = createHash('sha256').update(webp).digest('hex');
  return INTRO_MEDIA_MANIFEST.map((entry) => ({ ...entry, sha256 }));
}

describe('IntroMediaManifestService', () => {
  let root: string;
  let assetRoot: string;
  let webp: Buffer;
  let entries: IntroMediaManifestEntry[];

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'intro-media-manifest-'));
    assetRoot = join(root, 'assets');
    await mkdir(assetRoot, { recursive: true });
    webp = await sharp({ create: { width: 8, height: 6, channels: 3, background: '#704820' } })
      .webp()
      .toBuffer();
    entries = pinnedEntries(webp);
    for (const entry of entries) await writeFile(join(assetRoot, entry.assetFileName), webp);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  function makeServices(repository: ReturnType<typeof repositoryMock>) {
    const storage = new IntroMediaStorageService({ get: () => root } as unknown as ConfigService);
    const images = new IntroMediaImageService();
    const manifest = new IntroMediaManifestService(repository as unknown as IntroMediaRepository, storage, images);
    return { storage, manifest };
  }

  it('registers fixed manifest ids idempotently without touching intro_page', async () => {
    const repository = repositoryMock();
    const { storage, manifest } = makeServices(repository);
    const sha256 = createHash('sha256').update(webp).digest('hex');

    const first = await manifest.ensureDefaultAssets(assetRoot, entries);
    expect(first).toMatchObject({ registered: entries.length, alreadyPresent: 0, missing: [], invalid: [] });
    expect(repository.rows.size).toBe(entries.length);
    for (const entry of entries) {
      expect(repository.rows.get(entry.id)).toMatchObject({ width: 8, height: 6, bytes: webp.length, sha256, createdBy: null });
      await expect(storage.read(entry.id)).resolves.toEqual(webp);
    }

    repository.createIfMissing.mockClear();
    const second = await manifest.ensureDefaultAssets(assetRoot, entries);
    expect(second).toMatchObject({ registered: 0, alreadyPresent: entries.length, missing: [], invalid: [] });
    expect(repository.createIfMissing).not.toHaveBeenCalled();
  });

  it('bundled default assets match the pinned manifest entries with missing=0 invalid=0', async () => {
    const repository = repositoryMock();
    const { manifest } = makeServices(repository);
    const bundledRoot = join(__dirname, 'assets');
    const report = await manifest.ensureDefaultAssets(bundledRoot, INTRO_MEDIA_MANIFEST);
    expect(report.missing).toEqual([]);
    expect(report.invalid).toEqual([]);
    expect(report.registered).toBe(INTRO_MEDIA_MANIFEST.length);
    for (const entry of INTRO_MEDIA_MANIFEST) {
      const row = repository.rows.get(entry.id);
      expect(row?.sha256).toBe(entry.sha256);
      expect(row?.width).toBeGreaterThan(0);
      expect(row?.height).toBeGreaterThan(0);
    }
  });

  it('reports missing package assets without creating intro_page or partial database rows for them', async () => {
    const emptyRoot = join(root, 'empty-assets');
    await mkdir(emptyRoot, { recursive: true });
    const repository = repositoryMock();
    const { manifest } = makeServices(repository);

    const report = await manifest.ensureDefaultAssets(emptyRoot, entries);

    expect(report.registered).toBe(0);
    expect(report.missing).toHaveLength(entries.length);
    expect(repository.rows.size).toBe(0);
  });

  it('reports corrupt packaged assets instead of registering them', async () => {
    const first = entries[0]!;
    await writeFile(join(assetRoot, first.assetFileName), 'not webp');
    const repository = repositoryMock();
    const { manifest } = makeServices(repository);

    const report = await manifest.ensureDefaultAssets(assetRoot, entries);

    expect(report.invalid).toEqual([first.assetFileName]);
    expect(report.registered).toBe(entries.length - 1);
    expect(repository.rows.has(first.id)).toBe(false);
  });

  it('rejects a packaged asset whose bytes do not match the fixed manifest checksum', async () => {
    entries[0] = { ...entries[0]!, sha256: '0'.repeat(64) };
    const repository = repositoryMock();
    const { manifest } = makeServices(repository);

    const report = await manifest.ensureDefaultAssets(assetRoot, entries);

    expect(report.invalid).toEqual([entries[0]!.assetFileName]);
    expect(report.registered).toBe(entries.length - 1);
    expect(repository.rows.size).toBe(entries.length - 1);
  });

  it('rejects a packaged asset when the manifest has no fixed checksum', async () => {
    entries[0] = { ...entries[0]!, sha256: undefined };
    const repository = repositoryMock();
    const { manifest } = makeServices(repository);

    const report = await manifest.ensureDefaultAssets(assetRoot, entries);

    expect(report.invalid).toEqual([entries[0]!.assetFileName]);
    expect(repository.rows.has(entries[0]!.id)).toBe(false);
  });

  it('restores a missing file for an already registered matching manifest row', async () => {
    const repository = repositoryMock();
    const { storage, manifest } = makeServices(repository);
    await manifest.ensureDefaultAssets(assetRoot, entries);
    for (const entry of entries) await rm(join(root, 'intro', `${entry.id}.webp`), { force: true });

    const report = await manifest.ensureDefaultAssets(assetRoot, entries);

    expect(report.alreadyPresent).toBe(entries.length);
    for (const entry of entries) await expect(storage.read(entry.id)).resolves.toEqual(webp);
  });
});
