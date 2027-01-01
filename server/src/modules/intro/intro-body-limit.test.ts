import fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { applyDeclaredBodyLimit } from '../../common/utils/bootstrap.utils';
import { IntroController } from './intro.controller';

const MIB = 1024 * 1024;

describe('intro write route body limits', () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  function introspectControllerMetadata() {
    const proto = IntroController.prototype as unknown as Record<string, object>;
    const read = (handler: object) => Reflect.getMetadata('__fastify_route_config__', handler) as { bodyLimit?: number } | undefined;
    return {
      write: read(proto['write']),
      writeSection: read(proto['writeSection']),
      addCommunity: read(proto['addCommunity']),
      patchCommunity: read(proto['patchCommunity']),
    };
  }

  it('declares a 2 MiB body limit through RouteConfig on every write route carrying large payloads', () => {
    const metadata = introspectControllerMetadata();
    for (const [name, config] of Object.entries(metadata)) {
      expect(config?.bodyLimit, `${name} must declare its 2 MiB limit`).toBe(2 * MIB);
    }
  });

  async function harness() {
    app = fastify();
    app.addHook('onRoute', applyDeclaredBodyLimit);
    app.post('/api/v1/intro/admin', { config: { bodyLimit: 2 * MIB } }, () => ({ ok: true }));
    app.post('/api/v1/other', () => ({ ok: true }));
    await app.ready();
    return app;
  }

  function jsonPayload(bytes: number): Buffer {
    // ASCII-only JSON: '{"s":"<padding>"}' is exactly 8 + padding.length bytes.
    const body = `{"s":"${'x'.repeat(bytes - 8)}"}`;
    expect(Buffer.byteLength(body)).toBe(bytes);
    return Buffer.from(body);
  }

  it('accepts write payloads up to 2 MiB', async () => {
    const server = await harness();
    for (const size of [1 * MIB, 2 * MIB - 64]) {
      const response = await server.inject({
        method: 'POST',
        url: '/api/v1/intro/admin',
        payload: jsonPayload(size),
        headers: { 'content-type': 'application/json' },
      });
      expect(response.statusCode, `payload of ${size} bytes must pass`).toBe(200);
    }
  });

  it('rejects write payloads over 2 MiB with 413', async () => {
    const server = await harness();
    const response = await server.inject({
      method: 'POST',
      url: '/api/v1/intro/admin',
      payload: jsonPayload(2 * MIB + 512),
      headers: { 'content-type': 'application/json' },
    });
    expect(response.statusCode).toBe(413);
  });

  it('keeps the 1 MiB fastify default on routes without the declaration', async () => {
    const server = await harness();
    const response = await server.inject({
      method: 'POST',
      url: '/api/v1/other',
      payload: jsonPayload(1.5 * MIB),
      headers: { 'content-type': 'application/json' },
    });
    expect(response.statusCode).toBe(413);
  });
});
