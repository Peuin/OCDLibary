import { randomUUID } from 'crypto';
import { access, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

import { Permission } from '@bookorbit/types';
import { eq } from 'drizzle-orm';

import * as schema from '../src/db/schema';
import { seedLibrary } from './e2e/app-harness';
import {
  authHeader,
  closeAuthorizationMatrixE2EContext,
  createAuthorizationMatrixE2EContext,
  createUserAndLogin,
  grantLibraryAccess,
  type AuthorizationMatrixE2EContext,
  type TestUserSession,
} from './e2e/authorization-matrix/authorization-matrix-harness';

type InjectResponse = Awaited<ReturnType<AuthorizationMatrixE2EContext['app']['inject']>>;

interface BrowseRootContext {
  ctx: AuthorizationMatrixE2EContext;
  previousBrowseRoot: string | undefined;
}

function uniqueName(prefix: string): string {
  return `${prefix}-${randomUUID().replaceAll('-', '').slice(0, 12)}`;
}

function restoreBrowseRoot(value: string | undefined): void {
  if (value === undefined) delete process.env.LIBRARY_BROWSE_ROOT;
  else process.env.LIBRARY_BROWSE_ROOT = value;
}

async function createContextWithBrowseRoot(root: string | null): Promise<BrowseRootContext> {
  const previousBrowseRoot = process.env.LIBRARY_BROWSE_ROOT;

  try {
    const ctx = await createAuthorizationMatrixE2EContext({ libraryBrowseRoot: root });
    return { ctx, previousBrowseRoot };
  } catch (error) {
    restoreBrowseRoot(previousBrowseRoot);
    throw error;
  }
}

async function closeContextWithBrowseRoot(context: BrowseRootContext | undefined): Promise<void> {
  if (!context) return;
  try {
    await closeAuthorizationMatrixE2EContext(context.ctx);
  } finally {
    restoreBrowseRoot(context.previousBrowseRoot);
  }
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function libraryCountByName(ctx: AuthorizationMatrixE2EContext, name: string): Promise<number> {
  const rows = await ctx.db.select({ id: schema.libraries.id }).from(schema.libraries).where(eq(schema.libraries.name, name));
  return rows.length;
}

async function libraryFolderPaths(ctx: AuthorizationMatrixE2EContext, libraryId: number): Promise<string[]> {
  const rows = await ctx.db
    .select({ path: schema.libraryFolders.path })
    .from(schema.libraryFolders)
    .where(eq(schema.libraryFolders.libraryId, libraryId));
  return rows.map((row) => row.path).sort();
}

async function seedBookLibrary(ctx: AuthorizationMatrixE2EContext, rootPath: string): Promise<{ libraryId: number; libraryFolderId: number }> {
  await mkdir(rootPath, { recursive: true });
  const seeded = await seedLibrary(ctx.db, {
    rootPath,
    mode: 'book_per_file',
    watch: false,
    name: uniqueName('gd1-20-library'),
  });
  await ctx.db.update(schema.libraries).set({ icon: 'BookOpen' }).where(eq(schema.libraries.id, seeded.libraryId));
  return seeded;
}

async function postJson(
  ctx: AuthorizationMatrixE2EContext,
  input: { token?: string; url: string; payload: Record<string, unknown> },
): Promise<InjectResponse> {
  return ctx.app.inject({
    method: 'POST',
    url: input.url,
    ...(input.token ? { headers: authHeader(input.token) } : {}),
    payload: input.payload,
  });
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

async function createLibraryThroughApi(
  ctx: AuthorizationMatrixE2EContext,
  input: { token: string; name: string; folders: string[]; localFolders?: string[] },
): Promise<InjectResponse> {
  return postJson(ctx, {
    token: input.token,
    url: '/api/v1/libraries',
    payload: {
      name: input.name,
      icon: 'BookOpen',
      folders: input.folders,
      ...(input.localFolders ? { localFolders: input.localFolders } : {}),
      watch: false,
    },
  });
}

describe('GD1-20 path security with configured browse root (e2e)', { timeout: 120_000 }, () => {
  let context: BrowseRootContext;
  let manager: TestUserSession;
  let noPermissionUser: TestUserSession;
  let testRoot: string;
  let browseRoot: string;
  let outsideRoot: string;
  let prefixSibling: string;

  beforeAll(async () => {
    testRoot = await mkdtemp(join(tmpdir(), 'gd1-20-configured-root-'));
    browseRoot = join(testRoot, 'books');
    outsideRoot = join(testRoot, 'outside');
    prefixSibling = join(testRoot, 'bookshelf');
    await mkdir(browseRoot, { recursive: true });
    await mkdir(outsideRoot, { recursive: true });
    await mkdir(prefixSibling, { recursive: true });

    context = await createContextWithBrowseRoot(browseRoot);
    manager = await createUserAndLogin(context.ctx, { permissions: [Permission.ManageLibraries] });
    noPermissionUser = await createUserAndLogin(context.ctx);
  });

  afterAll(async () => {
    try {
      await closeContextWithBrowseRoot(context);
    } finally {
      await rm(testRoot, { recursive: true, force: true });
    }
  });

  it('GET /path/config returns the configured root only to users with ManageLibraries', async () => {
    const allowed = await context.ctx.app.inject({
      method: 'GET',
      url: '/api/v1/path/config',
      headers: authHeader(manager.accessToken),
    });
    expect(allowed.statusCode, allowed.body).toBe(200);
    expect(allowed.json()).toEqual({ root: browseRoot });

    const forbidden = await context.ctx.app.inject({
      method: 'GET',
      url: '/api/v1/path/config',
      headers: authHeader(noPermissionUser.accessToken),
    });
    expect(forbidden.statusCode).toBe(403);

    const unauthenticated = await context.ctx.app.inject({ method: 'GET', url: '/api/v1/path/config' });
    expect(unauthenticated.statusCode).toBe(401);
  });

  it('GET /path lists real child directories and rejects paths outside the configured root', async () => {
    const listParent = join(browseRoot, 'list-parent');
    await mkdir(join(listParent, 'zeta'), { recursive: true });
    await mkdir(join(listParent, 'alpha'), { recursive: true });
    await mkdir(join(listParent, '.hidden'), { recursive: true });
    await writeFile(join(listParent, 'notes.txt'), 'not a directory');
    await symlink(join(listParent, 'alpha'), join(listParent, 'alpha-link'), 'dir');

    const listed = await context.ctx.app.inject({
      method: 'GET',
      url: `/api/v1/path?path=${encodeURIComponent(listParent)}`,
      headers: authHeader(manager.accessToken),
    });
    expect(listed.statusCode, listed.body).toBe(200);
    expect(listed.json()).toEqual([
      { name: 'alpha', path: join(listParent, 'alpha') },
      { name: 'zeta', path: join(listParent, 'zeta') },
    ]);

    const escapeLink = join(browseRoot, 'list-escape-link');
    await symlink(outsideRoot, escapeLink, 'dir');
    const outsideCases = [
      { label: 'absolute outside root', path: outsideRoot },
      { label: 'normalized traversal', path: join(browseRoot, '..', 'outside') },
      { label: 'raw internal traversal', path: `${browseRoot}/missing/..` },
      { label: 'same-prefix sibling', path: prefixSibling },
      { label: 'symlink escaping root', path: escapeLink },
      { label: 'protected system path', path: '/etc' },
    ];

    for (const testCase of outsideCases) {
      const forbidden = await context.ctx.app.inject({
        method: 'GET',
        url: `/api/v1/path?path=${encodeURIComponent(testCase.path)}`,
        headers: authHeader(manager.accessToken),
      });
      expect(forbidden.statusCode, testCase.label).toBe(403);
    }

    const missingPermission = await context.ctx.app.inject({
      method: 'GET',
      url: `/api/v1/path?path=${encodeURIComponent(listParent)}`,
      headers: authHeader(noPermissionUser.accessToken),
    });
    expect(missingPermission.statusCode).toBe(403);
  });

  it('POST /path creates a direct child folder of the configured book root', async () => {
    const target = join(browseRoot, 'direct-child-library');

    const created = await postJson(context.ctx, {
      token: manager.accessToken,
      url: '/api/v1/path',
      payload: { parentPath: browseRoot, name: 'direct-child-library' },
    });

    expect(created.statusCode, created.body).toBe(201);
    expect(created.json()).toEqual({ name: 'direct-child-library', path: target });
    expect(await pathExists(target)).toBe(true);
  });

  it('POST /path creates a valid folder inside the root and returns 409 for a duplicate', async () => {
    const parent = join(browseRoot, 'create-valid');
    await mkdir(parent, { recursive: true });
    const target = join(parent, 'science-fiction');

    const created = await postJson(context.ctx, {
      token: manager.accessToken,
      url: '/api/v1/path',
      payload: { parentPath: parent, name: 'science-fiction' },
    });
    expect(created.statusCode, created.body).toBe(201);
    expect(created.json()).toEqual({ name: 'science-fiction', path: target });
    expect(await pathExists(target)).toBe(true);

    const duplicate = await postJson(context.ctx, {
      token: manager.accessToken,
      url: '/api/v1/path',
      payload: { parentPath: parent, name: 'science-fiction' },
    });
    expect(duplicate.statusCode).toBe(409);
  });

  it('POST /path handles concurrent duplicate creates with exactly one success', async () => {
    const parent = join(browseRoot, 'create-concurrent');
    await mkdir(parent, { recursive: true });
    const target = join(parent, 'simultaneous');

    const [first, second] = await Promise.all([
      postJson(context.ctx, {
        token: manager.accessToken,
        url: '/api/v1/path',
        payload: { parentPath: parent, name: 'simultaneous' },
      }),
      postJson(context.ctx, {
        token: manager.accessToken,
        url: '/api/v1/path',
        payload: { parentPath: parent, name: 'simultaneous' },
      }),
    ]);

    expect([first.statusCode, second.statusCode].sort()).toEqual([201, 409]);
    expect(await pathExists(target)).toBe(true);
  });

  it.each([
    ['forward slash', 'a/b'],
    ['backslash', 'a\\b'],
    ['dot dot', '..'],
    ['hidden dot name', '.hidden'],
    ['blank after trimming', '   '],
  ])('POST /path rejects a folder name with %s before writing', async (_label, name) => {
    const parent = join(browseRoot, uniqueName('unsafe-name-parent'));
    await mkdir(parent, { recursive: true });
    const before = await readdir(parent);

    const response = await postJson(context.ctx, {
      token: manager.accessToken,
      url: '/api/v1/path',
      payload: { parentPath: parent, name },
    });

    expect(response.statusCode).toBe(400);
    expect(await readdir(parent)).toEqual(before);
  });

  it('POST /path rejects absolute, traversal, and same-prefix parents outside the root without creating anything', async () => {
    const cases = [
      { label: 'absolute outside root', parentPath: outsideRoot, target: join(outsideRoot, 'created-outside') },
      { label: 'normalized traversal', parentPath: join(browseRoot, '..', 'outside'), target: join(outsideRoot, 'created-outside') },
      { label: 'raw internal traversal', parentPath: `${browseRoot}/missing/..`, target: join(browseRoot, 'created-outside') },
      { label: 'same-prefix sibling', parentPath: prefixSibling, target: join(prefixSibling, 'created-outside') },
      { label: 'protected system path', parentPath: '/etc', target: '/etc/created-outside' },
    ];

    for (const testCase of cases) {
      const response = await postJson(context.ctx, {
        token: manager.accessToken,
        url: '/api/v1/path',
        payload: { parentPath: testCase.parentPath, name: 'created-outside' },
      });

      expect(response.statusCode, `${testCase.label}: ${response.body}`).toBe(403);
      expect(await pathExists(testCase.target), testCase.label).toBe(false);
    }
  });

  it('POST /path rejects immediate parent and ancestor symlinks escaping the root without creating anything', async () => {
    const parentLink = join(browseRoot, 'parent-link');
    await symlink(outsideRoot, parentLink, 'dir');

    const cases = [
      { label: 'immediate parent symlink', parentPath: parentLink, target: join(outsideRoot, 'escape-child') },
      { label: 'ancestor symlink', parentPath: join(parentLink, 'missing-child'), target: join(outsideRoot, 'missing-child', 'escape-child') },
    ];

    for (const testCase of cases) {
      const response = await postJson(context.ctx, {
        token: manager.accessToken,
        url: '/api/v1/path',
        payload: { parentPath: testCase.parentPath, name: 'escape-child' },
      });

      expect(response.statusCode, `${testCase.label}: ${response.body}`).toBe(403);
      expect(await pathExists(testCase.target), testCase.label).toBe(false);
    }
  });

  it('POST /path requires ManageLibraries and does not create the requested folder when denied', async () => {
    const parent = join(browseRoot, 'permission-parent');
    await mkdir(parent, { recursive: true });
    const target = join(parent, 'not-created');

    const forbidden = await postJson(context.ctx, {
      token: noPermissionUser.accessToken,
      url: '/api/v1/path',
      payload: { parentPath: parent, name: 'not-created' },
    });
    expect(forbidden.statusCode).toBe(403);
    expect(await pathExists(target)).toBe(false);

    const unauthenticated = await postJson(context.ctx, {
      url: '/api/v1/path',
      payload: { parentPath: parent, name: 'not-created' },
    });
    expect(unauthenticated.statusCode).toBe(401);
    expect(await pathExists(target)).toBe(false);
  });

  it('POST /libraries accepts folders inside the configured root and persists only those folders', async () => {
    const folder = join(browseRoot, 'valid-library-create');
    await mkdir(folder, { recursive: true });
    const name = uniqueName('gd1-20-valid-create');

    const response = await createLibraryThroughApi(context.ctx, {
      token: manager.accessToken,
      name,
      folders: [folder],
    });

    expect(response.statusCode, response.body).toBe(201);
    const body = response.json() as { id: number; folders: Array<{ path: string }> };
    expect(body.folders.map((item) => item.path)).toEqual([folder]);
    expect(await libraryFolderPaths(context.ctx, body.id)).toEqual([folder]);
  });

  it('POST /libraries accepts the book root itself as a library folder', async () => {
    const response = await createLibraryThroughApi(context.ctx, {
      token: manager.accessToken,
      name: uniqueName('gd1-20-root-create'),
      folders: [browseRoot],
    });

    expect(response.statusCode, response.body).toBe(201);
    const body = response.json() as { id: number; folders: Array<{ path: string }> };
    expect(body.folders.map((item) => item.path)).toEqual([browseRoot]);
    expect(await libraryFolderPaths(context.ctx, body.id)).toEqual([browseRoot]);
  });

  it('POST /libraries rejects folder paths outside the root before inserting a library', async () => {
    const symlinkEscape = join(browseRoot, 'library-create-link');
    await symlink(outsideRoot, symlinkEscape, 'dir');
    const cases = [
      { label: 'absolute outside root', folder: join(outsideRoot, 'library-target') },
      { label: 'normalized traversal', folder: join(browseRoot, '..', 'outside', 'library-target') },
      { label: 'raw internal traversal', folder: `${browseRoot}/missing/../library-target` },
      { label: 'same-prefix sibling', folder: join(prefixSibling, 'library-target') },
      { label: 'ancestor symlink', folder: join(symlinkEscape, 'library-target') },
      { label: 'protected system path', folder: '/etc/library-target' },
    ];

    for (const testCase of cases) {
      const name = uniqueName('gd1-20-invalid-create');
      const response = await createLibraryThroughApi(context.ctx, {
        token: manager.accessToken,
        name,
        folders: [testCase.folder],
      });

      expect(response.statusCode, `${testCase.label}: ${response.body}`).toBe(403);
      expect(await libraryCountByName(context.ctx, name), testCase.label).toBe(0);
      expect(await pathExists(testCase.folder), testCase.label).toBe(false);
    }
  });

  it('PATCH /libraries/:id accepts folders inside the configured root and persists the replacement', async () => {
    const initialFolder = join(browseRoot, 'initial-update-library');
    const replacementFolder = join(browseRoot, 'replacement-update-library');
    const library = await seedBookLibrary(context.ctx, initialFolder);
    await mkdir(replacementFolder, { recursive: true });
    await grantLibraryAccess(context.ctx, manager.userId, library.libraryId, 'owner');

    const response = await patchJson(context.ctx, {
      token: manager.accessToken,
      url: `/api/v1/libraries/${library.libraryId}`,
      payload: { folders: [replacementFolder] },
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(await libraryFolderPaths(context.ctx, library.libraryId)).toEqual([replacementFolder]);
  });

  it('PATCH /libraries/:id rejects folder paths outside the root before changing stored folders', async () => {
    const symlinkEscape = join(browseRoot, 'library-update-link');
    await symlink(outsideRoot, symlinkEscape, 'dir');
    const cases = [
      { label: 'absolute outside root', folder: join(outsideRoot, 'library-update-target') },
      { label: 'normalized traversal', folder: join(browseRoot, '..', 'outside', 'library-update-target') },
      { label: 'raw internal traversal', folder: `${browseRoot}/missing/../library-update-target` },
      { label: 'same-prefix sibling', folder: join(prefixSibling, 'library-update-target') },
      { label: 'ancestor symlink', folder: join(symlinkEscape, 'library-update-target') },
      { label: 'protected system path', folder: '/etc/library-update-target' },
    ];

    for (const testCase of cases) {
      const initialFolder = join(browseRoot, uniqueName('initial-invalid-update'));
      const library = await seedBookLibrary(context.ctx, initialFolder);
      const before = await libraryFolderPaths(context.ctx, library.libraryId);
      await grantLibraryAccess(context.ctx, manager.userId, library.libraryId, 'owner');

      const response = await patchJson(context.ctx, {
        token: manager.accessToken,
        url: `/api/v1/libraries/${library.libraryId}`,
        payload: { folders: [testCase.folder] },
      });

      expect(response.statusCode, `${testCase.label}: ${response.body}`).toBe(403);
      expect(await libraryFolderPaths(context.ctx, library.libraryId), testCase.label).toEqual(before);
      expect(await pathExists(testCase.folder), testCase.label).toBe(false);
    }
  });

  it('POST and PATCH /libraries reject localFolders for book libraries before writing in the current feature configuration', async () => {
    const localFolder = join(browseRoot, 'local-folder-valid');
    await mkdir(localFolder, { recursive: true });
    const createName = uniqueName('gd1-20-local-create');

    const createResponse = await createLibraryThroughApi(context.ctx, {
      token: manager.accessToken,
      name: createName,
      folders: [join(browseRoot, 'book-library-for-local-create')],
      localFolders: [localFolder],
    });
    expect(createResponse.statusCode, createResponse.body).toBe(400);
    expect(await libraryCountByName(context.ctx, createName)).toBe(0);

    const initialFolder = join(browseRoot, 'book-library-for-local-update');
    const library = await seedBookLibrary(context.ctx, initialFolder);
    const before = await libraryFolderPaths(context.ctx, library.libraryId);
    await grantLibraryAccess(context.ctx, manager.userId, library.libraryId, 'owner');
    const updateResponse = await patchJson(context.ctx, {
      token: manager.accessToken,
      url: `/api/v1/libraries/${library.libraryId}`,
      payload: { localFolders: [localFolder] },
    });

    expect(updateResponse.statusCode, updateResponse.body).toBe(400);
    expect(await libraryFolderPaths(context.ctx, library.libraryId)).toEqual(before);
  });
});

describe('GD1-20 missing browse root fallback (e2e)', { timeout: 120_000 }, () => {
  let context: BrowseRootContext;
  let manager: TestUserSession;
  let fallbackTestRoot: string;

  beforeAll(async () => {
    fallbackTestRoot = await mkdtemp(join(tmpdir(), 'gd1-20-fallback-root-'));
    context = await createContextWithBrowseRoot(null);
    manager = await createUserAndLogin(context.ctx, { permissions: [Permission.ManageLibraries] });
  });

  afterAll(async () => {
    try {
      await closeContextWithBrowseRoot(context);
    } finally {
      await rm(fallbackTestRoot, { recursive: true, force: true });
    }
  });

  it('GET /path/config reports the project book root instead of the filesystem root when LIBRARY_BROWSE_ROOT is absent', async () => {
    const response = await context.ctx.app.inject({
      method: 'GET',
      url: '/api/v1/path/config',
      headers: authHeader(manager.accessToken),
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ root: resolve('../local/books') });
  });

  it('POST /path rejects an arbitrary absolute path when LIBRARY_BROWSE_ROOT is absent and creates nothing', async () => {
    const parent = join(fallbackTestRoot, 'fallback-parent');
    const target = join(parent, 'fallback-created');
    await mkdir(parent, { recursive: true });

    const response = await postJson(context.ctx, {
      token: manager.accessToken,
      url: '/api/v1/path',
      payload: { parentPath: parent, name: 'fallback-created' },
    });

    expect(response.statusCode, response.body).toBe(403);
    expect(await pathExists(target)).toBe(false);
  });
});
