import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { Permission } from '@bookorbit/types';
import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { PermissionGuard } from '../../common/guards/permission.guard';
import { TranslationFileController } from './translation-file.controller';

describe('translation file HTTP access and range contract', () => {
  it('requires upload/download/delete permissions while allowing book readers to list and serve', () => {
    const user = { id: 8 };
    const has = new Set<Permission>();
    const guard = new PermissionGuard(new Reflector(), { userHas: (_user, permission) => has.has(permission) } as never);
    const context = (method: unknown) =>
      ({
        getHandler: () => method,
        getClass: () => TranslationFileController,
        switchToHttp: () => ({ getRequest: () => ({ user }) }),
      }) as never;
    const controller = TranslationFileController.prototype;
    expect(guard.canActivate(context(controller.list))).toBe(true);
    expect(guard.canActivate(context(controller.serve))).toBe(true);
    expect(() => guard.canActivate(context(controller.upload))).toThrow(/library_upload/);
    expect(() => guard.canActivate(context(controller.download))).toThrow(/library_download/);
    expect(() => guard.canActivate(context(controller.remove))).toThrow(/library_delete_books/);
    has.add(Permission.LibraryUpload);
    has.add(Permission.LibraryDownload);
    has.add(Permission.LibraryDeleteBooks);
    expect(guard.canActivate(context(controller.upload))).toBe(true);
    expect(guard.canActivate(context(controller.download))).toBe(true);
    expect(guard.canActivate(context(controller.remove))).toBe(true);
    expect(Reflect.getMetadata(PERMISSION_KEY, controller.upload)).toBe(Permission.LibraryUpload);
    expect(Reflect.getMetadata(PERMISSION_KEY, controller.download)).toBe(Permission.LibraryDownload);
    expect(Reflect.getMetadata(PERMISSION_KEY, controller.remove)).toBe(Permission.LibraryDeleteBooks);
  });

  it('serves a valid byte range as 206 and rejects an unsatisfiable range with 416', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'translation-range-'));
    const filePath = join(parent, 'source.pdf');
    await writeFile(filePath, '0123456789');
    const service = { resolve: vi.fn().mockResolvedValue({ path: filePath, size: 10, mime: 'application/pdf' }) };
    const controller = new TranslationFileController(service as never);
    const makeReply = () => {
      const state = { status: 200, headers: {} as Record<string, unknown>, payload: undefined as unknown };
      const reply = {
        code: vi.fn((status: number) => {
          state.status = status;
          return reply;
        }),
        type: vi.fn((type: string) => {
          state.headers['content-type'] = type;
          return reply;
        }),
        header: vi.fn((name: string, value: unknown) => {
          state.headers[name.toLowerCase()] = value;
          return reply;
        }),
        send: vi.fn((payload?: unknown) => {
          state.payload = payload;
          return reply;
        }),
      };
      return { reply, state };
    };
    try {
      const partial = makeReply();
      await controller.serve(1, '59f3c8e1-60bd-4ef9-8ff9-237ea6033c99', { id: 2 } as never, 'bytes=2-5', partial.reply as never);
      expect(partial.state.status).toBe(206);
      expect(partial.state.headers).toMatchObject({ 'content-range': 'bytes 2-5/10', 'content-length': 4, 'accept-ranges': 'bytes' });
      const invalid = makeReply();
      await controller.serve(1, '59f3c8e1-60bd-4ef9-8ff9-237ea6033c99', { id: 2 } as never, 'bytes=20-30', invalid.reply as never);
      expect(invalid.state.status).toBe(416);
      expect(invalid.state.headers['content-range']).toBe('bytes */10');
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  });
});
