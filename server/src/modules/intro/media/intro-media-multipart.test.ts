import fastifyMultipart from '@fastify/multipart';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fastify from 'fastify';

import { makeUser } from '../../../common/test-utils/make-user';
import { INTRO_MEDIA_MAX_BYTES } from './intro-media.constants';
import { IntroMediaController } from './intro-media.controller';
import type { IntroMediaService } from './intro-media.service';

function serviceMock() {
  return {
    upload: vi.fn().mockResolvedValue({ id: 'media-id', width: 1, height: 1, bytes: 1 }),
  };
}

function multipartBody(
  parts: Array<{ type: 'file' | 'field'; name: string; value: Buffer | string; filename?: string; contentType?: string }>,
  boundary = 'intro-boundary',
) {
  const chunks: Buffer[] = [];
  for (const part of parts) {
    const disposition =
      part.type === 'file' ? `form-data; name="${part.name}"; filename="${part.filename ?? 'image.png'}"` : `form-data; name="${part.name}"`;
    const contentType = part.type === 'file' ? `Content-Type: ${part.contentType ?? 'image/png'}\r\n` : '';
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: ${disposition}\r\n${contentType}\r\n`));
    chunks.push(Buffer.isBuffer(part.value) ? part.value : Buffer.from(part.value));
    chunks.push(Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return Buffer.concat(chunks);
}

async function harness() {
  const service = serviceMock();
  const controller = new IntroMediaController(service as unknown as IntroMediaService);
  const app = fastify();
  await app.register(fastifyMultipart as never);
  app.post('/upload', async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      return await controller.upload(makeUser(), req as never, reply as never);
    } catch (error) {
      const status = (error as { status?: number; statusCode?: number }).status ?? (error as { statusCode?: number }).statusCode ?? 500;
      return reply.status(status).send({ message: (error as Error).message });
    }
  });
  await app.ready();
  return { app, service };
}

function injectMultipart(app: FastifyInstance, payload: Buffer, boundary = 'intro-boundary') {
  return app.inject({
    method: 'POST',
    url: '/upload',
    payload,
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  });
}

describe('Intro media multipart parsing', () => {
  let app: FastifyInstance;

  afterEach(async () => {
    await app?.close();
  });

  it('accepts exactly one file part', async () => {
    const harnessed = await harness();
    app = harnessed.app;
    const response = await injectMultipart(
      app,
      multipartBody([{ type: 'file', name: 'file', value: Buffer.from('png'), filename: 'image.png', contentType: 'image/png' }]),
    );
    expect(response.statusCode).toBe(200);
    expect(harnessed.service.upload).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), Buffer.from('png'), 'image/png');
  });

  it('ignores path-like original filenames instead of using them in storage', async () => {
    const harnessed = await harness();
    app = harnessed.app;
    const response = await injectMultipart(
      app,
      multipartBody([{ type: 'file', name: 'file', value: Buffer.from('png'), filename: '../../evil.png', contentType: 'image/png' }]),
    );
    expect(response.statusCode).toBe(200);
    expect(harnessed.service.upload).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), Buffer.from('png'), 'image/png');
  });

  it('rejects a second file even when the first file is valid', async () => {
    const harnessed = await harness();
    app = harnessed.app;
    const response = await injectMultipart(
      app,
      multipartBody([
        { type: 'file', name: 'file', value: Buffer.from('one'), contentType: 'image/png' },
        { type: 'file', name: 'other', value: Buffer.from('two'), contentType: 'image/png' },
      ]),
    );
    expect(response.statusCode).toBe(400);
    expect(harnessed.service.upload).not.toHaveBeenCalled();
  });

  it('rejects multipart fields', async () => {
    const harnessed = await harness();
    app = harnessed.app;
    const response = await injectMultipart(
      app,
      multipartBody([
        { type: 'file', name: 'file', value: Buffer.from('one'), contentType: 'image/png' },
        { type: 'field', name: 'caption', value: 'not allowed' },
      ]),
    );
    expect(response.statusCode).toBe(400);
    expect(harnessed.service.upload).not.toHaveBeenCalled();
  });

  it('rejects files over 20 MiB with 413 before service validation or storage', async () => {
    const harnessed = await harness();
    app = harnessed.app;
    const response = await injectMultipart(
      app,
      multipartBody([{ type: 'file', name: 'file', value: Buffer.alloc(INTRO_MEDIA_MAX_BYTES + 1, 1), contentType: 'image/png' }]),
    );
    expect(response.statusCode).toBe(413);
    expect(harnessed.service.upload).not.toHaveBeenCalled();
  });

  it('rejects a prematurely closed multipart body before any write path is reached', async () => {
    const harnessed = await harness();
    app = harnessed.app;
    const boundary = 'intro-boundary';
    const truncated = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="image.png"\r\nContent-Type: image/png\r\n\r\npartial`,
    );
    const response = await injectMultipart(app, truncated, boundary);
    expect([400, 413]).toContain(response.statusCode);
    expect(harnessed.service.upload).not.toHaveBeenCalled();
  });
});
