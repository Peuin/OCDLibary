import { mkdtemp, readdir, readFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { BadRequestException, ConflictException, Logger, NotFoundException } from '@nestjs/common';
import sharp from 'sharp';
import { DEFAULT_HOA_THIEN_LIEN_DISPLAY } from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import type { HoaThienLienImageRow, NewHoaThienLienImage } from '../../db/schema';
import { HoaThienLienStorageService } from './hoa-thien-lien-storage.service';
import { HoaThienLienService } from './hoa-thien-lien.service';

const user = { id: 7 } as RequestUser;

describe('HoaThienLienService', () => {
  let root: string;
  let png: Buffer;
  const repo = {
    findPage: vi.fn(),
    countInFolder: vi.fn(),
    findById: vi.fn(),
    findRandom: vi.fn(),
    createIfNew: vi.fn(),
    delete: vi.fn(),
    updateDetails: vi.fn(),
  };
  const settings = { getValue: vi.fn(), setValue: vi.fn() };
  let service: HoaThienLienService;

  const storedFiles = () => readdir(join(root, 'users/7/hoa-thien-lien'));

  beforeEach(async () => {
    vi.resetAllMocks();
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    root = await mkdtemp(join(tmpdir(), 'hoa-thien-lien-'));
    png = await sharp({ create: { width: 1800, height: 1200, channels: 3, background: 'red' } })
      .png()
      .toBuffer();
    repo.createIfNew.mockImplementation((data: NewHoaThienLienImage) => Promise.resolve({ ...data, id: 1, createdAt: new Date(0) }));
    service = new HoaThienLienService(repo as never, new HoaThienLienStorageService({ get: () => root } as never), settings as never);
  });

  afterEach(() => rm(root, { recursive: true, force: true }));

  it('stores the original bytes with a bounded thumbnail and records them for the user', async () => {
    const image = await service.upload(user, 'hoa-thien-lien', png, 'sen.png');

    expect(image).toMatchObject({
      id: 1,
      fileUrl: '/api/v1/hoa-thien-lien/1/file',
      thumbnailUrl: '/api/v1/hoa-thien-lien/1/thumbnail',
      originalFileName: 'sen.png',
      format: 'png',
      width: 1800,
      height: 1200,
      fileSize: png.length,
    });
    const row = repo.createIfNew.mock.calls[0]![0] as HoaThienLienImageRow;
    expect(row.userId).toBe(7);

    repo.findById.mockResolvedValue({ ...row, id: 1 });
    const original = await service.getOriginal(1);
    const thumbnail = await service.getThumbnail(1);
    expect(await readFile(original.path)).toEqual(png);
    expect(original.mimeType).toBe('image/png');
    expect(await sharp(thumbnail.path).metadata()).toMatchObject({ format: 'webp', width: 960, height: 640 });
  });

  it('keeps the files of each folder apart', async () => {
    await service.upload(user, 'hinh-anh', png, 'sen.png');
    expect(await readdir(join(root, 'users/7'))).toEqual(['hinh-anh']);
    const row = repo.createIfNew.mock.calls[0]![0] as HoaThienLienImageRow;
    expect(row.folder).toBe('hinh-anh');
    repo.findById.mockResolvedValue({ ...row, id: 1 });
    expect(await readFile((await service.getOriginal(1)).path)).toEqual(png);
    await service.remove(user, 1);
    expect(await readdir(join(root, 'users/7/hinh-anh'))).toEqual([]);
  });

  it('reports the displayed dimensions of a rotated photo', async () => {
    const rotated = await sharp(png).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    expect(await service.upload(user, 'hoa-thien-lien', rotated, 'photo.jpg')).toMatchObject({ width: 1200, height: 1800 });
  });

  it.each([
    ['empty data', Buffer.alloc(0)],
    ['non-image data', Buffer.from('not an image')],
    ['svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="5" height="5"/>')],
  ])('rejects %s', async (_, bytes) => {
    await expect(service.upload(user, 'hoa-thien-lien', bytes, 'x.png')).rejects.toThrow(BadRequestException);
    expect(repo.createIfNew).not.toHaveBeenCalled();
  });

  it('leaves no files behind for a duplicate', async () => {
    repo.createIfNew.mockResolvedValue(undefined);
    await expect(service.upload(user, 'hoa-thien-lien', png, 'sen.png')).rejects.toThrow(ConflictException);
    expect(await storedFiles()).toEqual([]);
  });

  it('leaves no files behind when the database write fails', async () => {
    repo.createIfNew.mockRejectedValue(new Error('db down'));
    await expect(service.upload(user, 'hoa-thien-lien', png, 'sen.png')).rejects.toThrow('db down');
    expect(await storedFiles()).toEqual([]);
  });

  it('removes the record and both files', async () => {
    await service.upload(user, 'hoa-thien-lien', png, 'sen.png');
    repo.findById.mockResolvedValue({ ...(repo.createIfNew.mock.calls[0]![0] as HoaThienLienImageRow), id: 1 });
    await service.remove(user, 1);
    expect(repo.delete).toHaveBeenCalledWith(1);
    expect(await storedFiles()).toEqual([]);
  });

  it('lets another manager remove an image, including its files', async () => {
    await service.upload(user, 'hoa-thien-lien', png, 'sen.png');
    repo.findById.mockResolvedValue({ ...(repo.createIfNew.mock.calls[0]![0] as HoaThienLienImageRow), id: 1 });
    await service.remove({ id: 8 } as RequestUser, 1);
    expect(repo.delete).toHaveBeenCalledWith(1);
    expect(await storedFiles()).toEqual([]);
  });

  it('reports a missing image', async () => {
    repo.findById.mockResolvedValue(undefined);
    await expect(service.getOriginal(1)).rejects.toThrow(NotFoundException);
  });

  it('lists one page of the shared gallery with file URLs and metadata', async () => {
    const row = {
      id: 3,
      userId: 7,
      folder: 'hinh-anh',
      originalFileName: 'sen.png',
      storedFileName: 'stored.png',
      format: 'png',
      width: 10,
      height: 10,
      fileSize: 5,
      fileHash: 'hash',
      title: 'Tên ảnh',
      description: 'Mô tả ảnh',
      date: '13/12',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    } as HoaThienLienImageRow;
    repo.findPage.mockResolvedValue([row]);
    repo.countInFolder.mockResolvedValue(30);

    expect(await service.list({ folder: 'hinh-anh', page: 1, size: 24 })).toEqual({
      items: [
        {
          id: 3,
          fileUrl: '/api/v1/hoa-thien-lien/3/file',
          thumbnailUrl: '/api/v1/hoa-thien-lien/3/thumbnail',
          originalFileName: 'sen.png',
          format: 'png',
          width: 10,
          height: 10,
          fileSize: 5,
          createdAt: '2026-01-01T00:00:00.000Z',
          title: 'Tên ảnh',
          description: 'Mô tả ảnh',
          date: '13/12',
        },
      ],
      total: 30,
      page: 1,
      size: 24,
    });
    expect(repo.findPage).toHaveBeenCalledWith('hinh-anh', 1, 24);
  });

  describe('pickRandom', () => {
    const row = (id: number, folder: string, title = '') => ({ id, folder, title, createdAt: new Date(0) });
    const useGallery = (rows: ReturnType<typeof row>[]) =>
      repo.findRandom.mockImplementation((folder: string, { excludeId, title }: { excludeId?: number; title?: string }) =>
        Promise.resolve(rows.find((r) => r.folder === folder && r.id !== excludeId && (title === undefined || r.title === title))),
      );
    const pick = async (query: object) => {
      const { image, picture } = await service.pickRandom(query);
      return [image?.id, picture?.id];
    };

    it('takes one image from each folder and changes both', async () => {
      useGallery([row(1, 'hoa-thien-lien'), row(2, 'hoa-thien-lien'), row(3, 'hinh-anh'), row(4, 'hinh-anh')]);
      expect(await pick({})).toEqual([1, 3]);
      expect(await pick({ excludeId: 1, excludePictureId: 3 })).toEqual([2, 4]);
    });

    it('prefers a picture with the same title, even when it is already shown', async () => {
      useGallery([row(1, 'hoa-thien-lien', 'A'), row(3, 'hinh-anh', 'B'), row(4, 'hinh-anh', 'A')]);
      expect(await pick({})).toEqual([1, 4]);
      expect(await pick({ excludePictureId: 4 })).toEqual([1, 4]);
    });

    it('falls back to any picture when no name matches', async () => {
      useGallery([row(1, 'hoa-thien-lien', 'A'), row(3, 'hinh-anh', 'B')]);
      expect(await pick({ excludeId: 1, excludePictureId: 3 })).toEqual([1, 3]);
    });

    it('leaves an empty folder out', async () => {
      useGallery([row(3, 'hinh-anh')]);
      expect(await service.pickRandom({})).toMatchObject({ image: null, picture: { id: 3 } });
    });
  });

  it.each([null, '{broken', '{"effect":"spin","intervalSeconds":5}'])('uses the default display for %s', async (raw) => {
    settings.getValue.mockResolvedValue(raw);
    expect(await service.getDisplay()).toEqual(DEFAULT_HOA_THIEN_LIEN_DISPLAY);
  });

  it('round-trips the saved display', async () => {
    const display = { effect: 'zoom', intervalSeconds: 30 } as const;
    await service.saveDisplay(display);
    settings.getValue.mockResolvedValue(settings.setValue.mock.calls[0]![1]);
    expect(await service.getDisplay()).toEqual(display);
  });

  it('saves the texts shown beside an image', async () => {
    repo.updateDetails.mockImplementation((id: number, details: object) => Promise.resolve({ id, createdAt: new Date(0), ...details }));
    const details = { title: 'A', description: 'B', date: '1542-1591' };
    expect(await service.updateDetails(3, details)).toMatchObject({ id: 3, ...details });
    expect(repo.updateDetails).toHaveBeenCalledWith(3, details);
  });

  it('reports a missing image when saving its texts', async () => {
    repo.updateDetails.mockResolvedValue(undefined);
    await expect(service.updateDetails(3, {} as never)).rejects.toThrow(NotFoundException);
  });
});
