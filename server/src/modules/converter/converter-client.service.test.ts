import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { createServer, type Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ConversionError, ConverterClientService, ConverterUnavailableError } from './converter-client.service';

describe('ConverterClientService', () => {
  let directory: string;
  let server: Server;
  let answer: { status: number; body: string };
  let received: { url?: string; body: string };
  let url: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'converter-client-'));
    await writeFile(join(directory, 'book.epub'), 'source-bytes');
    server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => (body += String(chunk)));
      request.on('end', () => {
        received = { url: request.url, body };
        response.writeHead(answer.status);
        response.end(answer.body);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    server.close();
    await rm(directory, { recursive: true, force: true });
  });

  function convert(target = url) {
    const client = new ConverterClientService({ url: target, timeoutMs: 5_000, maxSourceBytes: 1_000 });
    return client.convertToPdf({
      sourcePath: join(directory, 'book.epub'),
      sizeBytes: 12,
      format: 'epub',
      outputPath: join(directory, 'out.pdf'),
    });
  }

  it('streams the source and writes the returned PDF without touching the source', async () => {
    answer = { status: 200, body: '%PDF-1.7' };

    await convert();

    expect(received).toEqual({ url: '/convert?format=epub&output=pdf', body: 'source-bytes' });
    await expect(readFile(join(directory, 'out.pdf'), 'utf8')).resolves.toBe('%PDF-1.7');
    await expect(readFile(join(directory, 'book.epub'), 'utf8')).resolves.toBe('source-bytes');
  });

  it.each([
    [422, '{"error":"drm"}', 'drm', false],
    [422, '{"error":"conversion_failed"}', 'conversion_failed', true],
    [413, '{"error":"too_large"}', 'too_large', false],
    [504, '{"error":"timeout"}', 'timeout', true],
  ])('maps a %i answer to a conversion error', async (status, body, code, retryable) => {
    answer = { status, body };

    await expect(convert()).rejects.toMatchObject({ name: ConversionError.name, code, retryable });
  });

  it('treats a busy converter as unavailable', async () => {
    answer = { status: 503, body: '{"error":"busy"}' };

    await expect(convert()).rejects.toBeInstanceOf(ConverterUnavailableError);
  });

  it('treats a refused connection as unavailable', async () => {
    await expect(convert('http://127.0.0.1:1')).rejects.toBeInstanceOf(ConverterUnavailableError);
  });
});
