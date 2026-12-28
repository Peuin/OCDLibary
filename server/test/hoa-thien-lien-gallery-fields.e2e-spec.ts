import { randomUUID } from 'crypto';

import { Permission } from '@bookorbit/types';

import * as schema from '../src/db/schema';
import {
  authHeader,
  closeAuthorizationMatrixE2EContext,
  createAuthorizationMatrixE2EContext,
  createUserAndLogin,
  type AuthorizationMatrixE2EContext,
  type TestUserSession,
} from './e2e/authorization-matrix/authorization-matrix-harness';

const SCENARIO_TIMEOUT_MS = 60_000;
const LEGACY_DETAIL_FIELDS = ['name', 'years', 'feastDay', 'biography', 'quoteTitle', 'quote', 'quoteSource'] as const;

const onePixelPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWM4YWT0HwAFHgIsBxDy5AAAAABJRU5ErkJggg==',
  'base64',
);

type ImageInsert = typeof schema.hoaThienLienImages.$inferInsert;
type InjectResponse = Awaited<ReturnType<AuthorizationMatrixE2EContext['app']['inject']>>;

function buildMultipartBody(fileName: string, content: Buffer, contentType: string): { body: Buffer; boundary: string } {
  const boundary = `----bookorbit-gallery-${randomUUID()}`;
  const preamble = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: ${contentType}\r\n\r\n`,
    'utf8',
  );
  const closing = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return { body: Buffer.concat([preamble, content, closing]), boundary };
}

function expectNoLegacyDetailFields(value: Record<string, unknown>): void {
  for (const field of LEGACY_DETAIL_FIELDS) {
    expect(value).not.toHaveProperty(field);
  }
}

describe('Hoa Thieng Lieng gallery fields (e2e)', { timeout: SCENARIO_TIMEOUT_MS }, () => {
  let ctx!: AuthorizationMatrixE2EContext;
  let manager!: TestUserSession;
  let regular!: TestUserSession;

  beforeAll(async () => {
    ctx = await createAuthorizationMatrixE2EContext();
    manager = await createUserAndLogin(ctx, { permissions: [Permission.ManageAppSettings] });
    regular = await createUserAndLogin(ctx);
  });

  beforeEach(async () => {
    await ctx.db.delete(schema.hoaThienLienImages);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await closeAuthorizationMatrixE2EContext(ctx);
  });

  async function insertImage(input: Partial<ImageInsert> & Pick<ImageInsert, 'folder'>) {
    const suffix = randomUUID().replaceAll('-', '');
    const [row] = await ctx.db
      .insert(schema.hoaThienLienImages)
      .values({
        userId: manager.userId,
        originalFileName: `${suffix}.png`,
        storedFileName: `${suffix}.png`,
        format: 'png',
        width: 1,
        height: 1,
        fileSize: onePixelPng.length,
        fileHash: suffix,
        title: '',
        description: '',
        date: null,
        ...input,
      })
      .returning();
    return row;
  }

  async function uploadImage(token: string, folder: 'hoa-thien-lien' | 'hinh-anh'): Promise<InjectResponse> {
    const { body, boundary } = buildMultipartBody('pixel.png', onePixelPng, 'image/png');
    return ctx.app.inject({
      method: 'POST',
      url: `/api/v1/hoa-thien-lien/upload?folder=${folder}`,
      headers: {
        ...authHeader(token),
        'content-type': `multipart/form-data; boundary=${boundary}`,
        'content-length': String(body.length),
      },
      payload: body,
    });
  }

  it('returns only the three shared metadata fields in list responses', async () => {
    const row = await insertImage({
      folder: 'hinh-anh',
      title: 'Ảnh chung',
      description: 'Mô tả tự do',
      date: '13/12',
    });

    const response = await ctx.app.inject({
      method: 'GET',
      url: '/api/v1/hoa-thien-lien?folder=hinh-anh&page=0&size=24',
      headers: authHeader(regular.accessToken),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as { items: Record<string, unknown>[]; total: number };
    expect(body.total).toBe(1);
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({
      id: row.id,
      fileUrl: `/api/v1/hoa-thien-lien/${row.id}/file`,
      thumbnailUrl: `/api/v1/hoa-thien-lien/${row.id}/thumbnail`,
      title: 'Ảnh chung',
      description: 'Mô tả tự do',
      date: '13/12',
    });
    expectNoLegacyDetailFields(body.items[0]!);
  });

  it('returns a stable folder-filtered list with image URLs for a regular signed-in user', async () => {
    const first = await insertImage({ folder: 'hoa-thien-lien', title: 'Hoa đầu', description: 'Mô tả đầu', date: '13/12' });
    await insertImage({ folder: 'hinh-anh', title: 'Ảnh khác thư mục', description: 'Không được trả về', date: '14/12' });
    const second = await insertImage({ folder: 'hoa-thien-lien', title: 'Hoa sau', description: 'Mô tả sau', date: null });

    const response = await ctx.app.inject({
      method: 'GET',
      url: '/api/v1/hoa-thien-lien?folder=hoa-thien-lien&page=0&size=10',
      headers: authHeader(regular.accessToken),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as { items: Record<string, unknown>[]; total: number; page: number; size: number };
    expect(body).toMatchObject({ total: 2, page: 0, size: 10 });
    expect(body.items.map((item) => item.id)).toEqual([second.id, first.id]);
    expect(body.items[0]).toMatchObject({
      id: second.id,
      fileUrl: `/api/v1/hoa-thien-lien/${second.id}/file`,
      thumbnailUrl: `/api/v1/hoa-thien-lien/${second.id}/thumbnail`,
      title: 'Hoa sau',
      description: 'Mô tả sau',
      date: null,
    });
    expect(body.items[1]).toMatchObject({
      id: first.id,
      fileUrl: `/api/v1/hoa-thien-lien/${first.id}/file`,
      thumbnailUrl: `/api/v1/hoa-thien-lien/${first.id}/thumbnail`,
      title: 'Hoa đầu',
      description: 'Mô tả đầu',
      date: '13/12',
    });
  });

  it('requires authentication for the gallery list', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/v1/hoa-thien-lien?folder=hoa-thien-lien&page=0&size=10' });
    expect(response.statusCode).toBe(401);
  });

  it('trims and saves free-form date text without coercing it', async () => {
    const row = await insertImage({ folder: 'hoa-thien-lien' });

    const response = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/v1/hoa-thien-lien/${row.id}`,
      headers: authHeader(manager.accessToken),
      payload: { title: '  Tên mới  ', description: '  Dòng một\nDòng hai  ', date: '  không phải ngày ISO  ' },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as Record<string, unknown>;
    expect(body).toMatchObject({ id: row.id, title: 'Tên mới', description: 'Dòng một\nDòng hai', date: 'không phải ngày ISO' });
    expectNoLegacyDetailFields(body);
  });

  it('saves null and blank date input as null', async () => {
    const row = await insertImage({ folder: 'hoa-thien-lien', date: '13/12' });

    for (const emptyDate of [null, '  ']) {
      const response = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/v1/hoa-thien-lien/${row.id}`,
        headers: authHeader(manager.accessToken),
        payload: { title: '', description: '', date: emptyDate },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ title: '', description: '', date: null });
    }
  });

  it.each([
    ['missing date', { title: 'x', description: 'y' }],
    ['legacy name field', { title: 'x', description: 'y', date: null, name: 'legacy' }],
    ['legacy quote field', { title: 'x', description: 'y', date: null, quote: 'legacy' }],
    ['non-string date', { title: 'x', description: 'y', date: 13 }],
  ])('rejects a patch with %s', async (_, payload) => {
    const row = await insertImage({ folder: 'hoa-thien-lien' });

    const response = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/v1/hoa-thien-lien/${row.id}`,
      headers: authHeader(manager.accessToken),
      payload,
    });

    expect(response.statusCode).toBe(400);
  });

  it('requires manage app settings permission for metadata edits', async () => {
    const row = await insertImage({ folder: 'hoa-thien-lien' });
    const payload = { title: 'x', description: 'y', date: null };

    const forbidden = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/v1/hoa-thien-lien/${row.id}`,
      headers: authHeader(regular.accessToken),
      payload,
    });
    expect(forbidden.statusCode).toBe(403);

    const allowed = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/v1/hoa-thien-lien/${row.id}`,
      headers: authHeader(manager.accessToken),
      payload,
    });
    expect(allowed.statusCode).toBe(200);
  });

  it('prefers a random picture with the same title regardless of letter case', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const image = await insertImage({ folder: 'hoa-thien-lien', title: 'Cùng Một Tên' });
    await insertImage({ folder: 'hinh-anh', title: 'Tên khác' });
    const matching = await insertImage({ folder: 'hinh-anh', title: 'cùng một tên' });

    const response = await ctx.app.inject({
      method: 'GET',
      url: '/api/v1/hoa-thien-lien/random',
      headers: authHeader(regular.accessToken),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as { image: Record<string, unknown>; picture: Record<string, unknown> };
    expect(body.image).toMatchObject({ id: image.id, title: 'Cùng Một Tên' });
    expect(body.picture).toMatchObject({ id: matching.id, title: 'cùng một tên' });
    expectNoLegacyDetailFields(body.image);
    expectNoLegacyDetailFields(body.picture);
  });

  it('initializes uploaded images with empty title and description plus a null date', async () => {
    const response = await uploadImage(manager.accessToken, 'hinh-anh');

    expect(response.statusCode).toBe(201);
    const body = response.json() as Record<string, unknown>;
    expect(body).toMatchObject({ originalFileName: 'pixel.png', title: '', description: '', date: null });
    expectNoLegacyDetailFields(body);
  });
});
