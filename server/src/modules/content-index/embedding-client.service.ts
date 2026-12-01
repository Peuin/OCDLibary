import { Inject, Injectable, Optional } from '@nestjs/common';

export interface EmbeddingClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export const EMBEDDING_CLIENT_OPTIONS = Symbol('EMBEDDING_CLIENT_OPTIONS');
export const CONTENT_EMBED_MODEL = 'multilingual-e5-small@q8';
const DIMENSIONS = 384;

@Injectable()
export class EmbeddingClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(@Optional() @Inject(EMBEDDING_CLIENT_OPTIONS) options?: EmbeddingClientOptions) {
    this.baseUrl = (options?.baseUrl ?? process.env.EMBEDDINGS_URL ?? 'http://embeddings:8080').replace(/\/$/, '');
    this.timeoutMs = options?.timeoutMs ?? 30_000;
    this.fetchImpl = options?.fetchImpl ?? fetch;
  }

  async healthcheck(): Promise<boolean> {
    try {
      return await this.fetchWithTimeout(`${this.baseUrl}/health`, { method: 'GET' }, (response) => response.ok);
    } catch {
      return false;
    }
  }

  embedPassages(texts: string[]): Promise<number[][]> {
    return this.embed(texts.map((text) => `passage: ${text}`));
  }

  async embedQuery(text: string): Promise<number[]> {
    const [vector] = await this.embed([`query: ${text}`]);
    if (!vector) throw new Error('embedding_response_count_mismatch');
    return vector;
  }

  private async embed(inputs: string[]): Promise<number[][]> {
    if (!inputs.length) return [];
    const payload = await this.fetchWithTimeout(
      `${this.baseUrl}/embed`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ inputs }),
      },
      async (response) => {
        if (!response.ok) throw new Error(`embedding_http_${response.status}`);
        // Keep the request deadline active while the sidecar streams its JSON body.
        return (await response.json()) as unknown;
      },
    );
    const vectors = Array.isArray(payload) ? payload : (payload as { embeddings?: unknown[] } | null)?.embeddings;
    if (!Array.isArray(vectors) || vectors.length !== inputs.length) throw new Error('embedding_response_count_mismatch');
    return vectors.map((value) => {
      if (
        !Array.isArray(value) ||
        value.length !== DIMENSIONS ||
        value.some((coordinate) => typeof coordinate !== 'number' || !Number.isFinite(coordinate))
      ) {
        throw new Error('embedding_response_invalid_vector');
      }
      return value as number[];
    });
  }

  private async fetchWithTimeout<T>(url: string, init: RequestInit, readResponse: (response: Response) => Promise<T> | T): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(url, { ...init, signal: controller.signal });
      return await readResponse(response);
    } finally {
      clearTimeout(timeout);
    }
  }
}
