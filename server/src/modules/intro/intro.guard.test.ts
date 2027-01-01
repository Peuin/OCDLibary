import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Permission } from '@bookorbit/types';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionGuard } from '../../common/guards/permission.guard';
import { PermissionService } from '../../common/services/permission.service';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { makeUser } from '../../common/test-utils/make-user';
import type { RequestUser } from '../../common/types/request-user';
import { IntroController } from './intro.controller';
import { IntroMediaController } from './media/intro-media.controller';

const adminMethods = ['write', 'writeSection', 'addCommunity', 'patchCommunity', 'deleteCommunity', 'admin'] as const;
const readerMethods = ['read', 'community'] as const;

function makeContext(handler: unknown, controller: unknown, user: RequestUser | undefined): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

function realPermissionGuard() {
  return new PermissionGuard(new Reflector(), new PermissionService());
}

describe('Intro admin authorization through the real guard chain', () => {
  it.each(adminMethods)('rejects a plain reader with 403 on %s', (method) => {
    const guard = realPermissionGuard();
    const context = makeContext(IntroController.prototype[method], IntroController, makeUser());
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it.each(adminMethods)('rejects demo-restricted admins on %s even with ManageAppSettings', (method) => {
    const guard = realPermissionGuard();
    const user = makeUser({ permissions: [Permission.ManageAppSettings, Permission.DemoRestricted] });
    const context = makeContext(IntroController.prototype[method], IntroController, user);
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it.each(adminMethods)('rejects a superuser carrying DemoRestricted on %s', (method) => {
    const guard = realPermissionGuard();
    const user = makeUser({ isSuperuser: true, permissions: [Permission.DemoRestricted] });
    const context = makeContext(IntroController.prototype[method], IntroController, user);
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it.each(adminMethods)('allows an admin with ManageAppSettings and no demo restriction on %s', (method) => {
    const guard = realPermissionGuard();
    const user = makeUser({ permissions: [Permission.ManageAppSettings] });
    const context = makeContext(IntroController.prototype[method], IntroController, user);
    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows a superuser without explicit demo restriction', () => {
    const guard = realPermissionGuard();
    const user = makeUser({ isSuperuser: true });
    const context = makeContext(IntroController.prototype.write, IntroController, user);
    expect(guard.canActivate(context)).toBe(true);
  });

  it.each(readerMethods)('opens %s to every signed-in user', (method) => {
    const guard = realPermissionGuard();
    const context = makeContext(IntroController.prototype[method], IntroController, makeUser());
    expect(guard.canActivate(context)).toBe(true);
  });

  it('marks the intro media admin endpoints with the same restriction metadata', () => {
    const guard = realPermissionGuard();
    for (const method of ['listMedia', 'previewMedia', 'upload', 'importMedia'] as const) {
      const context = makeContext(IntroMediaController.prototype[method], IntroMediaController, makeUser());
      expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
      const admin = makeContext(
        IntroMediaController.prototype[method],
        IntroMediaController,
        makeUser({ permissions: [Permission.ManageAppSettings] }),
      );
      expect(guard.canActivate(admin)).toBe(true);
      const demo = makeContext(
        IntroMediaController.prototype[method],
        IntroMediaController,
        makeUser({ permissions: [Permission.ManageAppSettings, Permission.DemoRestricted] }),
      );
      expect(() => guard.canActivate(demo)).toThrow(ForbiddenException);
    }
  });

  it('keeps every intro route behind authentication', () => {
    for (const method of [...adminMethods, ...readerMethods]) {
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, IntroController.prototype[method])).toBeUndefined();
    }
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, IntroController)).toBeUndefined();
  });

  it('rejects unauthenticated requests with 401 through the real JwtAuthGuard', () => {
    const guard = new JwtAuthGuard(new Reflector());
    const context = makeContext(IntroController.prototype.read, IntroController, undefined);
    expect(() => guard.handleRequest(null, undefined as never, undefined, context)).toThrow(UnauthorizedException);
    expect(() => guard.handleRequest(new Error('bad token'), undefined as never, undefined, context)).toThrow(UnauthorizedException);
  });

  it('passes authenticated users through the real JwtAuthGuard', () => {
    const guard = new JwtAuthGuard(new Reflector());
    const user = makeUser();
    const context = makeContext(IntroController.prototype.read, IntroController, user);
    expect(guard.handleRequest(null, user, undefined, context)).toBe(user);
  });
});
