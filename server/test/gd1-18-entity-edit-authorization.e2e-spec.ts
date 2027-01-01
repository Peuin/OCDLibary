import { randomUUID } from 'crypto';

import { Permission } from '@bookorbit/types';
import { eq } from 'drizzle-orm';

import * as schema from '../src/db/schema';
import {
  authHeader,
  closeAuthorizationMatrixE2EContext,
  createAuthorizationMatrixE2EContext,
  createLibraryWithFolder,
  createUserAndLogin,
  grantLibraryAccess,
  type AuthorizationMatrixE2EContext,
  type TestUserSession,
} from './e2e/authorization-matrix/authorization-matrix-harness';

type InjectResponse = Awaited<ReturnType<AuthorizationMatrixE2EContext['app']['inject']>>;
type CollectionRow = typeof schema.collections.$inferSelect;
type SmartScopeRow = typeof schema.smartScopes.$inferSelect;
type LibraryRow = typeof schema.libraries.$inferSelect;

function uniqueName(prefix: string): string {
  return `${prefix}-${randomUUID().replaceAll('-', '').slice(0, 12)}`;
}

async function collectionRow(ctx: AuthorizationMatrixE2EContext, id: number): Promise<CollectionRow> {
  const [row] = await ctx.db.select().from(schema.collections).where(eq(schema.collections.id, id)).limit(1);
  if (!row) throw new Error(`Collection ${id} not found`);
  return row;
}

async function smartScopeRow(ctx: AuthorizationMatrixE2EContext, id: number): Promise<SmartScopeRow> {
  const [row] = await ctx.db.select().from(schema.smartScopes).where(eq(schema.smartScopes.id, id)).limit(1);
  if (!row) throw new Error(`Smart scope ${id} not found`);
  return row;
}

async function libraryRow(ctx: AuthorizationMatrixE2EContext, id: number): Promise<LibraryRow> {
  const [row] = await ctx.db.select().from(schema.libraries).where(eq(schema.libraries.id, id)).limit(1);
  if (!row) throw new Error(`Library ${id} not found`);
  return row;
}

async function insertCollection(ctx: AuthorizationMatrixE2EContext, input: { userId: number; isPublic: boolean }): Promise<CollectionRow> {
  const [row] = await ctx.db
    .insert(schema.collections)
    .values({
      userId: input.userId,
      mediaType: 'books',
      name: uniqueName('gd1-18-collection'),
      icon: 'BookOpen',
      description: 'unchanged description',
      isPublic: input.isPublic,
      syncToKobo: false,
    })
    .returning();
  if (!row) throw new Error('Unable to insert collection fixture');
  return row;
}

async function insertSmartScope(ctx: AuthorizationMatrixE2EContext, input: { userId: number; isPublic: boolean }): Promise<SmartScopeRow> {
  const [row] = await ctx.db
    .insert(schema.smartScopes)
    .values({
      userId: input.userId,
      mediaType: 'books',
      libraryId: null,
      name: uniqueName('gd1-18-scope'),
      icon: 'Aperture',
      filter: null,
      defaultSort: [],
      isPublic: input.isPublic,
      syncToKobo: false,
    })
    .returning();
  if (!row) throw new Error('Unable to insert smart scope fixture');
  return row;
}

async function patchJson(
  ctx: AuthorizationMatrixE2EContext,
  input: { token?: string; url: string; payload: Record<string, unknown> },
): Promise<InjectResponse> {
  return ctx.app.inject({
    method: 'PATCH',
    url: input.url,
    ...(input.token ? { headers: authHeader(input.token) } : {}),
    payload: input.payload,
  });
}

describe('GD1-18 entity edit authorization (e2e)', { timeout: 120_000 }, () => {
  let ctx: AuthorizationMatrixE2EContext;
  let owner: TestUserSession;
  let sharedUser: TestUserSession;
  let adminNonOwner: TestUserSession;
  let ownerMissingManageLibraries: TestUserSession;
  let libraryOwnerManager: TestUserSession;
  let libraryManagerNonOwner: TestUserSession;
  let libraryOwnerMissingManageLibraries: TestUserSession;

  beforeAll(async () => {
    ctx = await createAuthorizationMatrixE2EContext();
    owner = await createUserAndLogin(ctx);
    sharedUser = await createUserAndLogin(ctx);
    adminNonOwner = await createUserAndLogin(ctx, { isSuperuser: true });
    ownerMissingManageLibraries = await createUserAndLogin(ctx);
    libraryOwnerManager = await createUserAndLogin(ctx, { permissions: [Permission.ManageLibraries] });
    libraryManagerNonOwner = await createUserAndLogin(ctx, { permissions: [Permission.ManageLibraries] });
    libraryOwnerMissingManageLibraries = await createUserAndLogin(ctx);
  });

  afterAll(async () => {
    await closeAuthorizationMatrixE2EContext(ctx);
  });

  describe('PATCH /collections/:id', () => {
    const cases = [
      {
        role: 'owner',
        expectedStatus: 200,
        shouldChange: true,
        isPublic: false,
        actingUser: () => owner,
        owningUser: () => owner,
      },
      {
        role: 'shared user',
        expectedStatus: 403,
        shouldChange: false,
        isPublic: true,
        actingUser: () => sharedUser,
        owningUser: () => owner,
      },
      {
        role: 'superuser non-owner',
        expectedStatus: 403,
        shouldChange: false,
        isPublic: true,
        actingUser: () => adminNonOwner,
        owningUser: () => owner,
      },
      {
        role: 'owner missing ManageLibraries',
        expectedStatus: 200,
        shouldChange: true,
        isPublic: false,
        actingUser: () => ownerMissingManageLibraries,
        owningUser: () => ownerMissingManageLibraries,
      },
    ];

    for (const testCase of cases) {
      it(`${testCase.role} receives ${testCase.expectedStatus} and data changes only when allowed`, async () => {
        const collection = await insertCollection(ctx, { userId: testCase.owningUser().userId, isPublic: testCase.isPublic });
        const before = await collectionRow(ctx, collection.id);
        const attemptedName = uniqueName('gd1-18-collection-attempt');

        const response = await patchJson(ctx, {
          token: testCase.actingUser().accessToken,
          url: `/api/v1/collections/${collection.id}`,
          payload: { name: attemptedName },
        });

        expect(response.statusCode, response.body).toBe(testCase.expectedStatus);
        const after = await collectionRow(ctx, collection.id);
        if (testCase.shouldChange) {
          expect(after.name).toBe(attemptedName);
          expect(after.userId).toBe(before.userId);
        } else {
          expect(after).toEqual(before);
        }
      });
    }

    it('unauthenticated requests receive 401 before any ownership decision', async () => {
      const collection = await insertCollection(ctx, { userId: owner.userId, isPublic: false });
      const before = await collectionRow(ctx, collection.id);

      const response = await patchJson(ctx, {
        url: `/api/v1/collections/${collection.id}`,
        payload: { name: uniqueName('gd1-18-unauthenticated') },
      });

      expect(response.statusCode).toBe(401);
      expect(await collectionRow(ctx, collection.id)).toEqual(before);
    });
  });

  describe('PATCH /smart-scopes/:id', () => {
    const cases = [
      {
        role: 'owner',
        expectedStatus: 200,
        shouldChange: true,
        isPublic: false,
        actingUser: () => owner,
        owningUser: () => owner,
      },
      {
        role: 'shared user',
        expectedStatus: 403,
        shouldChange: false,
        isPublic: true,
        actingUser: () => sharedUser,
        owningUser: () => owner,
      },
      {
        role: 'superuser non-owner',
        expectedStatus: 403,
        shouldChange: false,
        isPublic: true,
        actingUser: () => adminNonOwner,
        owningUser: () => owner,
      },
      {
        role: 'owner missing ManageLibraries',
        expectedStatus: 200,
        shouldChange: true,
        isPublic: false,
        actingUser: () => ownerMissingManageLibraries,
        owningUser: () => ownerMissingManageLibraries,
      },
    ];

    for (const testCase of cases) {
      it(`${testCase.role} receives ${testCase.expectedStatus} and data changes only when allowed`, async () => {
        const smartScope = await insertSmartScope(ctx, { userId: testCase.owningUser().userId, isPublic: testCase.isPublic });
        const before = await smartScopeRow(ctx, smartScope.id);
        const attemptedName = uniqueName('gd1-18-scope-attempt');

        const response = await patchJson(ctx, {
          token: testCase.actingUser().accessToken,
          url: `/api/v1/smart-scopes/${smartScope.id}`,
          payload: { name: attemptedName },
        });

        expect(response.statusCode, response.body).toBe(testCase.expectedStatus);
        const after = await smartScopeRow(ctx, smartScope.id);
        if (testCase.shouldChange) {
          expect(after.name).toBe(attemptedName);
          expect(after.userId).toBe(before.userId);
        } else {
          expect(after).toEqual(before);
        }
      });
    }

    it('unauthenticated requests receive 401 before any ownership decision', async () => {
      const smartScope = await insertSmartScope(ctx, { userId: owner.userId, isPublic: false });
      const before = await smartScopeRow(ctx, smartScope.id);

      const response = await patchJson(ctx, {
        url: `/api/v1/smart-scopes/${smartScope.id}`,
        payload: { name: uniqueName('gd1-18-unauthenticated') },
      });

      expect(response.statusCode).toBe(401);
      expect(await smartScopeRow(ctx, smartScope.id)).toEqual(before);
    });
  });

  describe('PATCH /libraries/:id', () => {
    const cases = [
      {
        role: 'library owner with ManageLibraries',
        expectedStatus: 200,
        shouldChange: true,
        actingUser: () => libraryOwnerManager,
        accessUser: () => libraryOwnerManager,
        accessLevel: 'owner' as const,
      },
      {
        role: 'shared user',
        expectedStatus: 403,
        shouldChange: false,
        actingUser: () => sharedUser,
        accessUser: () => sharedUser,
        accessLevel: 'editor' as const,
      },
      {
        role: 'ManageLibraries admin non-owner',
        expectedStatus: 403,
        shouldChange: false,
        actingUser: () => libraryManagerNonOwner,
        accessUser: () => null,
        accessLevel: null,
      },
      {
        role: 'superuser non-owner',
        expectedStatus: 200,
        shouldChange: true,
        actingUser: () => adminNonOwner,
        accessUser: () => null,
        accessLevel: null,
      },
      {
        role: 'library owner missing ManageLibraries',
        expectedStatus: 403,
        shouldChange: false,
        actingUser: () => libraryOwnerMissingManageLibraries,
        accessUser: () => libraryOwnerMissingManageLibraries,
        accessLevel: 'owner' as const,
      },
    ];

    for (const testCase of cases) {
      it(`${testCase.role} receives ${testCase.expectedStatus} and data changes only when allowed`, async () => {
        const library = await createLibraryWithFolder(ctx);
        const accessUser = testCase.accessUser();
        if (accessUser && testCase.accessLevel) {
          await grantLibraryAccess(ctx, accessUser.userId, library.libraryId, testCase.accessLevel);
        }
        const before = await libraryRow(ctx, library.libraryId);
        const attemptedName = uniqueName('gd1-18-library-attempt');

        const response = await patchJson(ctx, {
          token: testCase.actingUser().accessToken,
          url: `/api/v1/libraries/${library.libraryId}`,
          payload: { name: attemptedName, icon: 'BookOpen' },
        });

        expect(response.statusCode, response.body).toBe(testCase.expectedStatus);
        const after = await libraryRow(ctx, library.libraryId);
        if (testCase.shouldChange) {
          expect(after.name).toBe(attemptedName);
        } else {
          expect(after).toEqual(before);
        }
      });
    }

    it('unauthenticated requests receive 401 before any permission decision', async () => {
      const library = await createLibraryWithFolder(ctx);
      const before = await libraryRow(ctx, library.libraryId);

      const response = await patchJson(ctx, {
        url: `/api/v1/libraries/${library.libraryId}`,
        payload: { name: uniqueName('gd1-18-unauthenticated') },
      });

      expect(response.statusCode).toBe(401);
      expect(await libraryRow(ctx, library.libraryId)).toEqual(before);
    });
  });
});
