import {
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import sharp from 'sharp';

import { makeUser } from '../../../common/test-utils/make-user';
import { INTRO_MEDIA_ID_CLOISTER } from './intro-media-manifest';
import { IntroMediaImageService } from './intro-media-image.service';
import { IntroMediaManifestService } from './intro-media-manifest.service';
import { IntroMediaRateLimitService } from './intro-media-rate-limit.service';
import type { IntroMediaRepository } from './intro-media.repository';
import { IntroMediaService } from './intro-media.service';
import { IntroMediaStorageService } from './intro-media-storage.service';
import type { IntroMediaRow, ProcessedIntroImage } from './intro-media.types';

function mediaRow(overrides: Partial<IntroMediaRow> = {}): IntroMediaRow {
  return {
    id: randomUUID(),
    width: 100,
    height: 80,
    bytes: 1000,
    sha256: 'a'.repeat(64),
    createdBy: 1,
    createdAt: new Date(),
    ...overrides,
  };
}

function repositoryMock() {
  return {
    createIfMissing: vi.fn(),
    findById: vi.fn(),
    listForActor: vi.fn(),
    countForActor: vi.fn(),
    findRefsWithPage: vi.fn(),
    getPageState: vi.fn(),
    hasRef: vi.fn(),
    findAttachableRows: vi.fn(),
    findHoaThienLienSource: vi.fn(),
  };
}

function storageMock() {
  return {
    save: vi.fn(),
    read: vi.fn(),
    readHoaThienLienSource: vi.fn(),
    readBundledAsset: vi.fn(),
  };
}

function makeService(repository: ReturnType<typeof repositoryMock>, storage: ReturnType<typeof storageMock>) {
  const images = new IntroMediaImageService();
  const manifest = new IntroMediaManifestService(
    repository as unknown as IntroMediaRepository,
    storage as unknown as IntroMediaStorageService,
    images,
  );
  const service = new IntroMediaService(
    repository as unknown as IntroMediaRepository,
    storage as unknown as IntroMediaStorageService,
    images,
    manifest,
    new IntroMediaRateLimitService(),
  );
  (service as unknown as { logger: unknown }).logger = { log: vi.fn(), warn: vi.fn() };
  return { service, images, manifest };
}

async function png(width = 80, height = 60): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: '#704820' } })
    .png()
    .toBuffer();
}

describe('IntroMediaService', () => {
  it('lists manifest, attached and own staging media through the picker repository query', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    const items = [{ id: randomUUID(), width: 10, height: 10, bytes: 100 }];
    repository.listForActor.mockResolvedValue(items);
    repository.countForActor.mockResolvedValue(1);
    const { service } = makeService(repository, storage);

    await expect(service.listMedia(makeUser({ id: 9 }), 2, 24)).resolves.toEqual({ items, total: 1 });
    expect(repository.listForActor).toHaveBeenCalledWith(9, expect.arrayContaining([INTRO_MEDIA_ID_CLOISTER]), 2, 24);
    expect(repository.countForActor).toHaveBeenCalledWith(9, expect.arrayContaining([INTRO_MEDIA_ID_CLOISTER]));
  });

  it('uploads one validated image as webp and records dimensions, bytes and checksum', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    repository.createIfMissing.mockResolvedValue(true);
    const { service } = makeService(repository, storage);

    const result = await service.upload(makeUser({ id: 4 }), await png(), 'image/png');

    expect(result.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(storage.save).toHaveBeenCalledWith(result.id, expect.any(Buffer));
    const encoded = storage.save.mock.calls[0]![1] as Buffer;
    await expect(sharp(encoded).metadata()).resolves.toMatchObject({ format: 'webp', width: 80, height: 60 });
    expect(repository.createIfMissing).toHaveBeenCalledWith(
      expect.objectContaining({ id: result.id, width: 80, height: 60, bytes: encoded.length, createdBy: 4 }),
    );
  });

  it('rejects a mime and binary signature mismatch with 415', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    const { service } = makeService(repository, storage);
    await expect(service.upload(makeUser(), await png(), 'image/jpeg')).rejects.toBeInstanceOf(UnsupportedMediaTypeException);
    expect(storage.save).not.toHaveBeenCalled();
  });

  it('rate limits the eleventh upload or import attempt in a window', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    repository.createIfMissing.mockResolvedValue(true);
    const { service, images } = makeService(repository, storage);
    const processed: ProcessedIntroImage = { bytes: Buffer.from('x'), width: 1, height: 1, sha256: 'a'.repeat(64), format: 'png' };
    vi.spyOn(images, 'process').mockResolvedValue(processed);

    for (let index = 0; index < 10; index += 1) await service.upload(makeUser(), Buffer.from('x'), 'image/png');
    await expect(service.upload(makeUser(), Buffer.from('x'), 'image/png')).rejects.toMatchObject({ status: 429 });
  });

  it('maps a database insert failure to 503 and records orphan evidence', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    repository.createIfMissing.mockRejectedValue(new Error('database down'));
    const { service } = makeService(repository, storage);
    const warn = vi.fn();
    (service as unknown as { logger: { warn: (message: string) => void } }).logger.warn = warn;

    await expect(service.upload(makeUser(), await png(), 'image/png')).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('orphaned=true'));
    expect(storage.save).toHaveBeenCalled();
  });

  it('imports an independent copy from hinh-anh without modifying the original', async () => {
    const root = await mkdtemp(join(tmpdir(), 'intro-media-import-'));
    try {
      const repository = repositoryMock();
      const images = new IntroMediaImageService();
      const storage = new IntroMediaStorageService({ get: () => root } as unknown as ConfigService);
      const manifest = new IntroMediaManifestService(repository as unknown as IntroMediaRepository, storage, images);
      const service = new IntroMediaService(
        repository as unknown as IntroMediaRepository,
        storage,
        images,
        manifest,
        new IntroMediaRateLimitService(),
      );
      const original = await png(120, 70);
      const storedFileName = `${randomUUID()}.png`;
      const sourcePath = join(root, 'users', '7', 'hinh-anh', storedFileName);
      await mkdir(join(root, 'users', '7', 'hinh-anh'), { recursive: true });
      await writeFile(sourcePath, original);
      repository.findHoaThienLienSource.mockResolvedValue({
        id: 33,
        userId: 7,
        folder: 'hinh-anh',
        storedFileName,
        format: 'png',
        fileSize: original.length,
      });
      repository.createIfMissing.mockResolvedValue(true);

      const result = await service.importFromHoaThienLien(makeUser({ id: 4 }), 33);

      expect(await readFile(sourcePath)).toEqual(original);
      const copied = await readFile(join(root, 'intro', `${result.id}.webp`));
      expect(copied).not.toEqual(original);
      await expect(sharp(copied).metadata()).resolves.toMatchObject({ format: 'webp', width: 120, height: 70 });
      await rm(sourcePath);
      await expect(storage.read(result.id)).resolves.toEqual(copied);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects import when the source is missing or outside hinh-anh with 404', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    repository.findHoaThienLienSource.mockResolvedValue(undefined);
    const { service } = makeService(repository, storage);
    await expect(service.importFromHoaThienLien(makeUser(), 3)).rejects.toBeInstanceOf(NotFoundException);

    repository.findHoaThienLienSource.mockResolvedValue({
      id: 3,
      userId: 7,
      folder: 'hoa-thien-lien',
      storedFileName: `${randomUUID()}.png`,
      format: 'png',
      fileSize: 10,
    });
    await expect(service.importFromHoaThienLien(makeUser(), 3)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects direct gif import with 415', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    repository.findHoaThienLienSource.mockResolvedValue({
      id: 3,
      userId: 7,
      folder: 'hinh-anh',
      storedFileName: `${randomUUID()}.gif`,
      format: 'gif',
      fileSize: 10,
    });
    const { service } = makeService(repository, storage);
    await expect(service.importFromHoaThienLien(makeUser(), 3)).rejects.toBeInstanceOf(UnsupportedMediaTypeException);
    expect(storage.readHoaThienLienSource).not.toHaveBeenCalled();
  });

  it('rejects oversized import source rows with 413', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    repository.findHoaThienLienSource.mockResolvedValue({
      id: 3,
      userId: 7,
      folder: 'hinh-anh',
      storedFileName: `${randomUUID()}.png`,
      format: 'png',
      fileSize: 20 * 1024 * 1024 + 1,
    });
    const { service } = makeService(repository, storage);
    await expect(service.importFromHoaThienLien(makeUser(), 3)).rejects.toBeInstanceOf(PayloadTooLargeException);
  });

  it('maps picker database failures to 503 without exposing details', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    repository.listForActor.mockRejectedValue(new Error('relation missing'));
    const { service } = makeService(repository, storage);

    await expect(service.listMedia(makeUser(), 0, 24)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('rejects import when the database mime metadata does not match the file signature', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    const source = await png();
    repository.findHoaThienLienSource.mockResolvedValue({
      id: 3,
      userId: 7,
      folder: 'hinh-anh',
      storedFileName: `${randomUUID()}.png`,
      format: 'jpeg',
      fileSize: source.length,
    });
    storage.readHoaThienLienSource.mockResolvedValue({ kind: 'ok', bytes: source });
    const { service } = makeService(repository, storage);

    await expect(service.importFromHoaThienLien(makeUser(), 3)).rejects.toBeInstanceOf(UnsupportedMediaTypeException);
    expect(storage.save).not.toHaveBeenCalled();
  });

  it('returns 404 when the source row exists but the canonical source file is missing', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    repository.findHoaThienLienSource.mockResolvedValue({
      id: 3,
      userId: 7,
      folder: 'hinh-anh',
      storedFileName: `${randomUUID()}.png`,
      format: 'png',
      fileSize: 10,
    });
    storage.readHoaThienLienSource.mockResolvedValue({ kind: 'missing' });
    const { service } = makeService(repository, storage);

    await expect(service.importFromHoaThienLien(makeUser(), 3)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('allows manifest, attached and own staging ids in assertAttachable', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    const ownId = randomUUID();
    const attachedId = randomUUID();
    repository.findAttachableRows.mockResolvedValue([
      { id: ownId, createdBy: 7, attached: false },
      { id: attachedId, createdBy: 2, attached: true },
    ]);
    const { service } = makeService(repository, storage);

    await expect(service.assertAttachable({} as never, 7, [INTRO_MEDIA_ID_CLOISTER, ownId, attachedId])).resolves.toBeUndefined();
    expect(repository.findAttachableRows).toHaveBeenCalledWith([INTRO_MEDIA_ID_CLOISTER, ownId, attachedId], {}, true);
  });

  it('rejects another user unattached staging id and malformed ids in assertAttachable', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    const foreignId = randomUUID();
    repository.findAttachableRows.mockResolvedValue([{ id: foreignId, createdBy: 8, attached: false }]);
    const { service } = makeService(repository, storage);

    await expect(service.assertAttachable({} as never, 7, [foreignId])).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(service.assertAttachable({} as never, 7, ['not-a-uuid'])).rejects.toMatchObject({ status: 422 });
  });

  it('shows reader media only when the current section is visible', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    const id = randomUUID();
    repository.findById.mockResolvedValue(mediaRow({ id }));
    repository.findRefsWithPage.mockResolvedValue([
      { section: 'media', slot: 'figure-1', revision: 2, sections: { media: { visible: true, galleryEnabled: true } } },
    ]);
    storage.read.mockResolvedValue(Buffer.from('webp'));
    const { service } = makeService(repository, storage);

    await expect(service.getReaderFile(id)).resolves.toEqual({ bytes: Buffer.from('webp') });

    repository.findRefsWithPage.mockResolvedValue([
      { section: 'media', slot: 'figure-1', revision: 2, sections: { media: { visible: true, galleryEnabled: false } } },
    ]);
    repository.getPageState.mockResolvedValue({ revision: 2, sections: {} });
    await expect(service.getReaderFile(id)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('treats manifest media as visible when the intro page is still at revision zero', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    repository.findById.mockResolvedValue(mediaRow({ id: INTRO_MEDIA_ID_CLOISTER, createdBy: null }));
    repository.findRefsWithPage.mockResolvedValue([]);
    repository.getPageState.mockResolvedValue(undefined);
    storage.read.mockResolvedValue(Buffer.from('webp'));
    const { service } = makeService(repository, storage);

    await expect(service.getReaderFile(INTRO_MEDIA_ID_CLOISTER)).resolves.toEqual({ bytes: Buffer.from('webp') });
  });

  it('isolates other users staging media from admin preview', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    const id = randomUUID();
    repository.findById.mockResolvedValue(mediaRow({ id, createdBy: 8 }));
    repository.hasRef.mockResolvedValue(false);
    const { service } = makeService(repository, storage);

    await expect(service.getAdminFile(makeUser({ id: 7 }), id)).rejects.toBeInstanceOf(NotFoundException);
    expect(storage.read).not.toHaveBeenCalled();

    storage.read.mockResolvedValue(Buffer.from('webp'));
    await expect(service.getAdminFile(makeUser({ id: 8 }), id)).resolves.toEqual({ bytes: Buffer.from('webp') });
  });

  it('does not treat a ref inside a hidden vietnam section as reader visible', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    const id = randomUUID();
    repository.findById.mockResolvedValue(mediaRow({ id }));
    repository.findRefsWithPage.mockResolvedValue([{ section: 'vietnam', slot: 'sai-gon', revision: 3, sections: { vietnam: { visible: false } } }]);
    repository.getPageState.mockResolvedValue({ revision: 3, sections: { vietnam: { visible: false } } });
    const { service } = makeService(repository, storage);

    await expect(service.getReaderFile(id)).rejects.toBeInstanceOf(NotFoundException);
    expect(storage.read).not.toHaveBeenCalled();
  });

  it('allows admin preview for attached and manifest media regardless of uploader', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    const attachedId = randomUUID();
    repository.findById.mockImplementation((id: string) => Promise.resolve(mediaRow({ id, createdBy: 99 })));
    repository.hasRef.mockImplementation((id: string) => Promise.resolve(id === attachedId));
    storage.read.mockResolvedValue(Buffer.from('webp'));
    const { service } = makeService(repository, storage);

    await expect(service.getAdminFile(makeUser({ id: 7 }), attachedId)).resolves.toEqual({ bytes: Buffer.from('webp') });
    await expect(service.getAdminFile(makeUser({ id: 7 }), INTRO_MEDIA_ID_CLOISTER)).resolves.toEqual({ bytes: Buffer.from('webp') });
  });

  it('exposes the default media reference contract expected by the intro core port', async () => {
    const repository = repositoryMock();
    const storage = storageMock();
    const { service } = makeService(repository, storage);

    await expect(service.getDefaultMediaRef('media', 'figure-1')).resolves.toEqual({
      id: INTRO_MEDIA_ID_CLOISTER,
      alt: 'Nguyện đường tĩnh lặng Cát Minh',
    });
    await expect(service.getDefaultMediaRef('media', 'missing')).resolves.toBeNull();
  });
});
