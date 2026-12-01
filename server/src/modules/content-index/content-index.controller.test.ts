import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { PermissionGuard } from '../../common/guards/permission.guard';
import { ContentIndexController } from './content-index.controller';

describe('ContentIndexController authorization', () => {
  it('rejects a regular user from admin endpoints with 403', () => {
    const reflector = new Reflector();
    const permissionService = { userHas: vi.fn().mockReturnValue(false) };
    const guard = new PermissionGuard(reflector, permissionService as any);
    const context = {
      getHandler: () => ContentIndexController.prototype.status,
      getClass: () => ContentIndexController,
      switchToHttp: () => ({ getRequest: () => ({ user: { id: 1, isSuperuser: false, permissions: [] } }) }),
    } as any;
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    expect(permissionService.userHas).toHaveBeenCalledOnce();
  });
});
