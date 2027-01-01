import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { Permission } from '@bookorbit/types';

import { FORBIDDEN_PERMISSION_KEY } from '../../../common/decorators/forbid-permission.decorator';
import { PERMISSION_KEY } from '../../../common/decorators/require-permission.decorator';
import type { MultipartRequest } from '../../../common/types/multipart-request';
import { makeUser } from '../../../common/test-utils/make-user';
import { INTRO_MEDIA_MAX_BYTES } from './intro-media.constants';
import { IntroMediaController } from './intro-media.controller';
import type { IntroMediaService } from './intro-media.service';

const requiredPermission = (method: keyof IntroMediaController) =>
  Reflect.getMetadata(PERMISSION_KEY, IntroMediaController.prototype[method]) as Permission | undefined;

const forbiddenRule = (method: keyof IntroMediaController) =>
  Reflect.getMetadata(FORBIDDEN_PERMISSION_KEY, IntroMediaController.prototype[method]) as { permission: Permission } | undefined;

function serviceMock() {
  return {
    listMedia: vi.fn(),
    upload: vi.fn(),
    importFromHoaThienLien: vi.fn(),
    getReaderFile: vi.fn(),
    getAdminFile: vi.fn(),
  };
}

function replyMock() {
  const reply = {
    header: vi.fn(),
    type: vi.fn(),
    send: vi.fn(),
  };
  reply.header.mockReturnValue(reply);
  reply.type.mockReturnValue(reply);
  return reply;
}

function multipartRequest(parts: unknown[]): MultipartRequest {
  return {
    parts: vi.fn(() =>
      (async function* () {
        await Promise.resolve();
        for (const part of parts) yield part;
      })(),
    ),
  } as unknown as MultipartRequest;
}

describe('IntroMediaController', () => {
  it.each(['listMedia', 'upload', 'importMedia', 'previewMedia'] as const)('limits %s to users who manage app settings', (method) => {
    expect(requiredPermission(method)).toBe(Permission.ManageAppSettings);
    expect(forbiddenRule(method)).toEqual({ permission: Permission.DemoRestricted, message: 'Demo-restricted account cannot manage intro' });
  });

  it('opens the reader media route to every signed-in user', () => {
    expect(requiredPermission('serveMedia')).toBeUndefined();
    expect(Reflect.getMetadata(PERMISSION_KEY, IntroMediaController)).toBeUndefined();
  });

  it('passes exactly one bounded multipart file to the service', async () => {
    const service = serviceMock();
    const controller = new IntroMediaController(service as unknown as IntroMediaService);
    const bytes = Buffer.from('image');
    const req = multipartRequest([
      {
        type: 'file',
        toBuffer: vi.fn().mockResolvedValue(bytes),
        file: { truncated: false },
        mimetype: 'image/png',
      },
    ]);
    const reply = replyMock();
    service.upload.mockResolvedValue({ id: 'id', width: 1, height: 1, bytes: 1 });

    await expect(controller.upload(makeUser(), req, reply as never)).resolves.toEqual({ id: 'id', width: 1, height: 1, bytes: 1 });
    expect(req.parts).toHaveBeenCalledWith({
      limits: { fileSize: INTRO_MEDIA_MAX_BYTES, files: 1, fields: 0, parts: 1 },
    });
    expect(service.upload).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), bytes, 'image/png');
    expect(reply.header).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
  });

  it('rejects a truncated multipart file as 413 before calling the service', async () => {
    const service = serviceMock();
    const controller = new IntroMediaController(service as unknown as IntroMediaService);
    const req = multipartRequest([
      {
        type: 'file',
        toBuffer: vi.fn().mockResolvedValue(Buffer.alloc(10)),
        file: { truncated: true },
        mimetype: 'image/png',
      },
    ]);

    await expect(controller.upload(makeUser(), req, replyMock() as never)).rejects.toBeInstanceOf(PayloadTooLargeException);
    expect(service.upload).not.toHaveBeenCalled();
  });

  it('maps multipart part and field limit failures to 400', async () => {
    const service = serviceMock();
    const controller = new IntroMediaController(service as unknown as IntroMediaService);
    const error = Object.assign(new Error('too many parts'), { code: 'FST_PARTS_LIMIT' });
    const iterator = {
      next: vi.fn().mockRejectedValue(error),
      [Symbol.asyncIterator]() {
        return this;
      },
    };
    const req = { parts: vi.fn(() => iterator) } as unknown as MultipartRequest;

    await expect(controller.upload(makeUser(), req, replyMock() as never)).rejects.toBeInstanceOf(BadRequestException);
    expect(service.upload).not.toHaveBeenCalled();
  });

  it.each([
    [
      [
        { type: 'field', value: 'x' },
        { type: 'file', toBuffer: vi.fn().mockResolvedValue(Buffer.alloc(1)), file: { truncated: false }, mimetype: 'image/png' },
      ],
    ],
    [
      [
        { type: 'file', toBuffer: vi.fn().mockResolvedValue(Buffer.alloc(1)), file: { truncated: false }, mimetype: 'image/png' },
        { type: 'file', toBuffer: vi.fn().mockResolvedValue(Buffer.alloc(1)), file: { truncated: false }, mimetype: 'image/png' },
      ],
    ],
  ])('rejects multipart input unless it contains exactly one file part', async (parts) => {
    const service = serviceMock();
    const controller = new IntroMediaController(service as unknown as IntroMediaService);

    await expect(controller.upload(makeUser(), multipartRequest(parts), replyMock() as never)).rejects.toBeInstanceOf(BadRequestException);
    expect(service.upload).not.toHaveBeenCalled();
  });

  it('serves reader media as private webp without exposing storage details', async () => {
    const service = serviceMock();
    const controller = new IntroMediaController(service as unknown as IntroMediaService);
    const bytes = Buffer.from('webp');
    service.getReaderFile.mockResolvedValue({ bytes });
    const reply = replyMock();
    const id = '00000000-0000-4000-8000-000000000001';

    await controller.serveMedia(id, reply as never);

    expect(service.getReaderFile).toHaveBeenCalledWith(id);
    expect(reply.type).toHaveBeenCalledWith('image/webp');
    expect(reply.header).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
    expect(reply.header).toHaveBeenCalledWith('X-Content-Type-Options', 'nosniff');
    expect(reply.send).toHaveBeenCalledWith(bytes);
  });
});
