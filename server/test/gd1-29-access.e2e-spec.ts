import { CanActivate, ExecutionContext, Injectable, Module, UnauthorizedException } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Permission } from '@bookorbit/types';

import { PermissionGuard } from '../src/common/guards/permission.guard';
import { PermissionService } from '../src/common/services/permission.service';
import type { RequestUser } from '../src/common/types/request-user';
import { AccountActivityController } from '../src/modules/account-activity/account-activity.controller';
import { AccountActivityService } from '../src/modules/account-activity/account-activity.service';
import { AuditController } from '../src/modules/audit/audit.controller';
import { AuditService } from '../src/modules/audit/audit.service';
import { DashboardController } from '../src/modules/dashboard/dashboard.controller';
import { DashboardService } from '../src/modules/dashboard/dashboard.service';
import { DashboardWidgetService } from '../src/modules/dashboard/dashboard-widget.service';

const profiles: Record<string, RequestUser> = {
  admin: makeUser(1, true, [Permission.ViewUserActivity, Permission.ViewAuditLog]),
  a: makeUser(2, false, []),
  b: makeUser(3, false, []),
  activity: makeUser(4, false, [Permission.ViewUserActivity]),
  audit: makeUser(5, false, [Permission.ViewAuditLog]),
};

function makeUser(id: number, isSuperuser: boolean, permissions: Permission[]): RequestUser {
  return {
    id,
    username: `user-${id}`,
    name: `User ${id}`,
    email: null,
    active: true,
    isSuperuser,
    isDefaultPassword: false,
    tokenVersion: 1,
    settings: {},
    avatarUrl: null,
    provisioningMethod: 'local',
    permissions,
    contentFilters: { excludedTags: [], excludedGenres: [], excludedAuthors: [], excludedNarrators: [], excludedSeries: [] },
  };
}

@Injectable()
class TestAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined>; user?: RequestUser }>();
    const token = request.headers.authorization?.replace(/^Bearer /, '');
    if (!token || !profiles[token]) throw new UnauthorizedException();
    request.user = profiles[token];
    return true;
  }
}

@Module({
  controllers: [DashboardController, AccountActivityController, AuditController],
  providers: [
    PermissionService,
    { provide: APP_GUARD, useClass: TestAuthGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
    {
      provide: DashboardService,
      useValue: { getScrollers: vi.fn((_dto: unknown, user: RequestUser) => ({ items: [{ ownerId: user.id, data: `private-${user.id}` }] })) },
    },
    {
      provide: DashboardWidgetService,
      useValue: { getWidgets: vi.fn((_widgets: unknown, user: RequestUser) => ({ items: [{ ownerId: user.id, data: `private-${user.id}` }] })) },
    },
    {
      provide: AccountActivityService,
      useValue: {
        list: vi.fn(),
        getSummary: vi.fn().mockResolvedValue({ recent: 2, dormant: 1, never: 0, disabled: 0 }),
        getDetail: vi.fn().mockResolvedValue({ name: 'Target user', email: 'target@example.test' }),
      },
    },
    {
      provide: AuditService,
      useValue: {
        getAuditLogs: vi.fn().mockResolvedValue({ data: [{ actorUsername: 'user-2', ip: '192.0.2.1' }], total: 1 }),
        getActors: vi.fn().mockResolvedValue([{ username: 'user-2' }]),
      },
    },
  ],
})
class Gd1RoutesModule {}

describe('GD1-29 access and response isolation', () => {
  let app: NestFastifyApplication;
  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [Gd1RoutesModule] }).compile();
    app = moduleFixture.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.setGlobalPrefix('api/v1');
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(async () => {
    await app.close();
  });

  it.each(['widgets/batch', 'scrollers/batch'])('dashboard %s binds response to session identity and ignores body userId', async (endpoint) => {
    for (const [token, sessionId, forgedId] of [
      ['a', 2, 3],
      ['b', 3, 2],
      ['admin', 1, 3],
    ] as const) {
      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/dashboard/${endpoint}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { userId: forgedId, widgets: [], items: [] },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ items: [{ ownerId: sessionId, data: `private-${sessionId}` }] });
      for (const otherId of [1, 2, 3].filter((id) => id !== sessionId)) {
        expect(JSON.stringify(response.json())).not.toContain(`private-${otherId}`);
      }
    }
  });

  it('requires authentication for dashboard routes and dedicated permission for account activity', async () => {
    const anonymous = await app.inject({ method: 'POST', url: '/api/v1/dashboard/widgets/batch', payload: {} });
    expect(anonymous.statusCode).toBe(401);
    for (const token of ['a', 'b', 'audit']) {
      const denied = await app.inject({ method: 'GET', url: '/api/v1/account-activity/summary', headers: { authorization: `Bearer ${token}` } });
      expect(denied.statusCode).toBe(403);
    }
    for (const token of ['admin', 'activity']) {
      const summary = await app.inject({ method: 'GET', url: '/api/v1/account-activity/summary', headers: { authorization: `Bearer ${token}` } });
      const detail = await app.inject({ method: 'GET', url: '/api/v1/account-activity/3', headers: { authorization: `Bearer ${token}` } });
      expect(summary.statusCode).toBe(200);
      expect(detail.statusCode).toBe(200);
      expect(detail.json()).toHaveProperty('email');
    }
  });

  it('requires ViewAuditLog independently and exposes audit IP only to that permission', async () => {
    const missing = await app.inject({ method: 'GET', url: '/api/v1/audit-log', headers: { authorization: 'Bearer activity' } });
    expect(missing.statusCode).toBe(403);
    const ordinary = await app.inject({ method: 'GET', url: '/api/v1/audit-log', headers: { authorization: 'Bearer a' } });
    expect(ordinary.statusCode).toBe(403);
    for (const token of ['admin', 'audit']) {
      for (const path of ['audit-log', 'audit-log/actors']) {
        const response = await app.inject({ method: 'GET', url: `/api/v1/${path}`, headers: { authorization: `Bearer ${token}` } });
        expect(response.statusCode).toBe(200);
        if (path === 'audit-log') expect(JSON.stringify(response.json())).toContain('192.0.2.1');
      }
    }
  });
});
