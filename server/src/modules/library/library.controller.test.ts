import { BadRequestException, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Permission } from '@bookorbit/types';
import type { Mock } from 'vitest';

import { LibraryAccessGuard } from '../../common/guards/library-access.guard';
import { PermissionGuard } from '../../common/guards/permission.guard';
import { PermissionService } from '../../common/services/permission.service';
import { LibraryController } from './library.controller';

describe('LibraryController', () => {
  const libraryService = {
    findAll: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    prescan: vi.fn(),
    reorder: vi.fn(),
    getStats: vi.fn(),
    getOverview: vi.fn(),
    getAccess: vi.fn(),
    grantAccess: vi.fn(),
    updateAccess: vi.fn(),
    revokeAccess: vi.fn(),
    writeMetadataToFiles: vi.fn(),
  };

  const bookService = { queryForLibrary: vi.fn(), queryJumpBucketsForLibrary: vi.fn() };

  const bulkRenameService = {
    getPreview: vi.fn(),
    isRunning: vi.fn(),
    execute: vi.fn(),
  };

  const addedAtService = { start: vi.fn(), get: vi.fn() };
  const controller = new LibraryController(libraryService as any, bookService as any, bulkRenameService as any, addedAtService as any);

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('create passes the library input and caller through to the service', async () => {
    const dto = { name: 'Main', icon: 'BookOpen', folders: ['/books'] } as any;
    const user = { id: 42, isSuperuser: false } as any;
    libraryService.create.mockResolvedValue({ id: 5 });

    await controller.create(dto, user);

    expect(libraryService.create).toHaveBeenCalledWith(dto, user);
  });

  type OwnerControlledMethod = 'update' | 'grantAccess' | 'updateAccess' | 'revokeAccess';
  const ownerControlledMethods: OwnerControlledMethod[] = ['update', 'grantAccess', 'updateAccess', 'revokeAccess'];

  function makeGuardContext(method: OwnerControlledMethod, user: unknown): ExecutionContext {
    const params = method === 'update' ? { id: '5' } : { libraryId: '5', userId: '42' };
    return {
      getHandler: () => LibraryController.prototype[method],
      getClass: () => LibraryController,
      switchToHttp: () => ({
        getRequest: () => ({ user, params }),
      }),
    } as unknown as ExecutionContext;
  }

  async function activateOwnerControlledMethod(
    method: OwnerControlledMethod,
    user: unknown,
    row?: { accessLevel: 'viewer' | 'editor' | 'owner' },
  ): Promise<boolean> {
    const context = makeGuardContext(method, user);
    const reflector = new Reflector();
    const permissionGuard = new PermissionGuard(reflector, new PermissionService());
    const db = {
      query: {
        userLibraryAccess: {
          findFirst: vi.fn().mockResolvedValue(row),
        },
      },
    };
    const libraryAccessGuard = new LibraryAccessGuard(reflector, db as never);

    permissionGuard.canActivate(context);
    return libraryAccessGuard.canActivate(context);
  }

  it.each(['viewer', 'editor'] as const)('denies library %s access with manage_libraries on owner-controlled mutations', async (accessLevel) => {
    const user = { id: 7, isSuperuser: false, permissions: [Permission.ManageLibraries] };

    for (const method of ownerControlledMethods) {
      await expect(activateOwnerControlledMethod(method, user, { accessLevel })).rejects.toThrow(ForbiddenException);
    }
  });

  it.each(ownerControlledMethods)('allows a library owner with manage_libraries for %s', async (method) => {
    const user = { id: 7, isSuperuser: false, permissions: [Permission.ManageLibraries] };

    await expect(activateOwnerControlledMethod(method, user, { accessLevel: 'owner' })).resolves.toBe(true);
  });

  it.each(ownerControlledMethods)('allows a superuser for %s without a library access row', async (method) => {
    const user = { id: 1, isSuperuser: true, permissions: [] };

    await expect(activateOwnerControlledMethod(method, user)).resolves.toBe(true);
  });

  it('getOverview passes the caller through so the service can scope the result', async () => {
    const user = { id: 7, isSuperuser: false } as any;
    libraryService.getOverview.mockResolvedValue([]);

    await controller.getOverview(user);

    expect(libraryService.getOverview).toHaveBeenCalledWith(user);
  });

  it('writeMetadataToFiles blocks non-dry-run when file write is disabled', async () => {
    libraryService.writeMetadataToFiles.mockRejectedValue(new BadRequestException('disabled'));
    const reply = {
      raw: {
        writeHead: vi.fn(),
        on: vi.fn(),
        off: vi.fn(),
        writableEnded: false,
        destroyed: false,
      },
    };

    await expect(controller.writeMetadataToFiles(1, undefined, { id: 1, isSuperuser: true } as any, reply as any)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('writeMetadataToFiles streams progress and final done event with counters', async () => {
    libraryService.writeMetadataToFiles.mockImplementation(
      (_libraryId: number, _userId: number, _dryRun: boolean, options: { onProgress?: (event: unknown) => void }) => {
        options.onProgress?.({ bookId: 1, status: 'success' });
        options.onProgress?.({ bookId: 2, status: 'failed', reason: 'write failed' });
        options.onProgress?.({ bookId: 3, status: 'skipped', reason: 'no changes' });
        return Promise.resolve({ processed: 3, succeeded: 1, failed: 1, skipped: 1 });
      },
    );

    const reply = {
      raw: {
        writeHead: vi.fn(),
        write: vi.fn(),
        end: vi.fn(),
        on: vi.fn(),
        off: vi.fn(),
        writableEnded: false,
        destroyed: false,
      },
    };

    await controller.writeMetadataToFiles(1, 'false', { id: 7, isSuperuser: false } as any, reply as any);

    expect(reply.raw.writeHead).toHaveBeenCalledWith(200, expect.objectContaining({ 'Content-Type': 'text/event-stream' }));
    expect(reply.raw.write).toHaveBeenCalledTimes(4);
    expect(reply.raw.off).toHaveBeenCalledWith('close', expect.any(Function));
    expect(reply.raw.off).toHaveBeenCalledWith('aborted', expect.any(Function));

    const doneLine = (reply.raw.write as Mock).mock.calls[3][0] as string;
    const donePayload = JSON.parse(doneLine.replace(/^data:\s*/, '').trim());
    expect(donePayload).toEqual(expect.objectContaining({ done: true, processed: 3, succeeded: 1, failed: 1, skipped: 1 }));
    expect(reply.raw.end).toHaveBeenCalled();
  });

  it('writeMetadataToFiles does not emit done event when disconnected mid-stream', async () => {
    let disconnect: (() => void) | undefined;
    libraryService.writeMetadataToFiles.mockImplementation(
      (_libraryId: number, _userId: number, _dryRun: boolean, options: { onProgress?: (event: unknown) => void }) => {
        options.onProgress?.({ bookId: 1, status: 'success' });
        disconnect?.();
        options.onProgress?.({ bookId: 2, status: 'success' });
        return Promise.resolve({ processed: 2, succeeded: 2, failed: 0, skipped: 0 });
      },
    );
    const reply = {
      raw: {
        writeHead: vi.fn(),
        write: vi.fn(),
        end: vi.fn(),
        on: vi.fn((event: string, handler: () => void) => {
          if (event === 'close') disconnect = handler;
        }),
        off: vi.fn(),
        writableEnded: false,
        destroyed: false,
      },
    };

    await controller.writeMetadataToFiles(1, 'true', { id: 1, isSuperuser: true } as any, reply as any);

    expect(reply.raw.write).toHaveBeenCalledTimes(1);
    expect(reply.raw.end).toHaveBeenCalled();
  });

  it('queryBooks and queryJumpBuckets delegate to the book service', async () => {
    const user = { id: 4, isSuperuser: false } as any;
    const query = { sort: [{ field: 'title', dir: 'asc' }], pagination: { page: 0, size: 50 } } as any;

    await controller.queryBooks(7, query, user);
    await controller.queryJumpBuckets(7, query, user);

    expect(bookService.queryForLibrary).toHaveBeenCalledWith(user, 7, query);
    expect(bookService.queryJumpBucketsForLibrary).toHaveBeenCalledWith(user, 7, query);
  });
});
