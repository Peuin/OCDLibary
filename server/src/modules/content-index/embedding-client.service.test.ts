import { describe, expect, it, vi } from 'vitest';
import { EmbeddingClient } from './embedding-client.service';

const vector = () => Array.from({ length: 384 }, (_, index) => index / 384);

describe('EmbeddingClient', () => {
  it('sends passage/query prefixes and validates the TEI response', async () => {
    const fetchImpl = vi.fn((_url: string, init?: RequestInit) => {
      const rawBody = init?.body;
      expect(typeof rawBody).toBe('string');
      const body = JSON.parse(rawBody as string) as { inputs: string[] };
      expect(body.inputs[0]).toMatch(/^(passage: |query: )/);
      return Promise.resolve(Response.json(body.inputs.map(() => vector())));
    });
    const client = new EmbeddingClient({ baseUrl: 'http://local/', fetchImpl: fetchImpl as typeof fetch });
    await expect(client.embedPassages(['text'])).resolves.toHaveLength(1);
    await expect(client.embedQuery('query')).resolves.toHaveLength(384);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('http://local/embed');
  });

  it('healthchecks the sidecar and returns false on HTTP/network failure', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
    const client = new EmbeddingClient({ fetchImpl: fetchImpl as typeof fetch });
    await expect(client.healthcheck()).resolves.toBe(false);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe('http://embeddings:8080/health');
  });

  it('times out aborted requests', async () => {
    const fetchImpl = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const client = new EmbeddingClient({ timeoutMs: 2, fetchImpl: fetchImpl as typeof fetch });
    await expect(client.embedPassages(['text'])).rejects.toThrow('aborted');
  });

  it('keeps the timeout active after response headers while reading JSON', async () => {
    let requestSignal: AbortSignal | undefined;
    const fetchImpl = vi.fn((_url: string, init?: RequestInit) => {
      requestSignal = init?.signal as AbortSignal | undefined;
      const response = {
        ok: true,
        status: 200,
        json: () =>
          new Promise<unknown>((_resolve, reject) => {
            requestSignal?.addEventListener('abort', () => reject(new Error('body aborted')), { once: true });
          }),
      } as Response;
      return Promise.resolve(response);
    });
    const client = new EmbeddingClient({ timeoutMs: 10, fetchImpl: fetchImpl as typeof fetch });
    await expect(client.embedPassages(['text'])).rejects.toThrow('body aborted');
    expect(requestSignal?.aborted).toBe(true);
  });
});
