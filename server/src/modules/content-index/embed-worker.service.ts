import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../db/schema';
import { DB } from '../../db';
import { CONTENT_EMBED_MODEL, EmbeddingClient } from './embedding-client.service';
import { ContentIndexOrchestrator } from './content-index-orchestrator.service';

type Db = NodePgDatabase<typeof schema>;
type PendingFile = { bookFileId: number; embeddedCount: number; chunkCount: number };
type PendingChunk = { id: number; text: string };
const POLL_MS = 4_000;
const BATCH_SIZE = 16;
const MAX_BACKOFF_MS = 30 * 60_000;

@Injectable()
export class EmbedWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(EmbedWorker.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private backoffMs = 60_000;
  private retryAfter = 0;

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly client: EmbeddingClient,
    private readonly orchestrator: ContentIndexOrchestrator,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.resetProcessingOnBoot();
    this.timer = setInterval(() => void this.pollOnce(), POLL_MS);
    void this.pollOnce();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async resetProcessingOnBoot(): Promise<void> {
    await this.db.execute(sql`
      update content_index_state set embed_status = 'pending', updated_at = now()
      where status = 'indexed' and embed_status = 'processing'
    `);
  }

  async runOnce(now = Date.now()): Promise<'done' | 'idle' | 'failed' | 'paused'> {
    if (this.running || now < this.retryAfter) return 'idle';
    this.running = true;
    let file: PendingFile | null = null;
    try {
      await this.orchestrator.refreshConfig();
      if (!this.orchestrator.isEnabled() || this.orchestrator.isPaused()) return 'paused';
      file = await this.claimFile();
      if (!file) return 'idle';
      await this.embedFile(file);
      this.backoffMs = 60_000;
      this.retryAfter = 0;
      return 'done';
    } catch (error) {
      if (file) await this.markPending(file);
      const delay = this.backoffMs;
      this.backoffMs = Math.min(this.backoffMs * 2, MAX_BACKOFF_MS);
      this.retryAfter = now + delay;
      const errorClass = error instanceof Error ? error.name : 'Error';
      this.logger.warn(`[content_index.embed] [fail] fileId=${file?.bookFileId ?? 'unknown'} errorClass=${errorClass} backoffMs=${delay}`);
      await this.orchestrator.notifyProgress();
      return 'failed';
    } finally {
      this.running = false;
    }
  }

  private async pollOnce(): Promise<void> {
    await this.runOnce();
  }

  private async claimFile(): Promise<PendingFile | null> {
    return this.db.transaction(async (tx) => {
      const selected = await tx.execute<PendingFile & { embedModel: string | null }>(sql`
        select book_file_id as "bookFileId", embedded_count as "embeddedCount", chunk_count as "chunkCount", embed_model as "embedModel"
        from content_index_state
        where status = 'indexed'
          and (embed_status = 'pending' or embed_model is distinct from ${CONTENT_EMBED_MODEL})
        order by updated_at, book_file_id
        for update skip locked
        limit 1
      `);
      const row = selected.rows[0];
      if (!row) return null;
      const changedModel = row.embedModel !== CONTENT_EMBED_MODEL;
      if (changedModel) {
        await tx.execute(sql`
          delete from book_content_embeddings bce
          using book_content_chunks bcc
          where bce.chunk_id = bcc.id and bcc.book_file_id = ${row.bookFileId}
        `);
      }
      await tx.execute(sql`
        update content_index_state
        set embed_status = 'processing',
            embedded_count = case when ${changedModel} then 0 else embedded_count end,
            embed_model = ${CONTENT_EMBED_MODEL},
            updated_at = now()
        where book_file_id = ${row.bookFileId}
      `);
      return { bookFileId: row.bookFileId, embeddedCount: changedModel ? 0 : row.embeddedCount, chunkCount: row.chunkCount };
    });
  }

  private async embedFile(file: PendingFile): Promise<void> {
    let offset = file.embeddedCount;
    for (;;) {
      if (!this.orchestrator.isEnabled() || this.orchestrator.isPaused()) {
        await this.markPending(file);
        return;
      }
      const chunkResult = await this.db.execute<PendingChunk>(sql`
        select id, text from book_content_chunks
        where book_file_id = ${file.bookFileId}
        order by seq offset ${offset} limit ${BATCH_SIZE}
      `);
      const chunks = chunkResult.rows;
      if (!chunks.length) {
        await this.db.execute(sql`
          update content_index_state
          set embed_status = 'indexed', embed_model = ${CONTENT_EMBED_MODEL},
              embedded_count = ${offset}, last_error = null, updated_at = now()
          where book_file_id = ${file.bookFileId}
        `);
        await this.orchestrator.notifyProgress();
        this.logger.log(`[content_index.embed] [end] fileId=${file.bookFileId} chunks=${offset} status=indexed`);
        return;
      }
      const vectors = await this.client.embedPassages(chunks.map((chunk) => chunk.text));
      if (vectors.length !== chunks.length) throw new Error('embedding_response_count_mismatch');
      await this.db.transaction(async (tx) => {
        const values = chunks.map((chunk, index) => {
          const vector = vectors[index];
          if (!vector || vector.length !== 384 || vector.some((value) => !Number.isFinite(value))) {
            throw new Error('embedding_response_invalid_vector');
          }
          const encoded = `[${vector.join(',')}]`;
          return sql`(${chunk.id}, ${encoded}::halfvec)`;
        });
        await tx.execute(sql`
          insert into book_content_embeddings (chunk_id, embedding)
          values ${sql.join(values, sql`, `)}
          on conflict (chunk_id) do update set embedding = excluded.embedding
        `);
        offset += chunks.length;
        await tx.execute(sql`
          update content_index_state set embedded_count = ${offset}, updated_at = now()
          where book_file_id = ${file.bookFileId}
        `);
      });
      await this.orchestrator.notifyProgress();
    }
  }

  private async markPending(file: PendingFile): Promise<void> {
    await this.db.execute(sql`
      update content_index_state
      set embed_status = 'pending', last_error = 'embedding_unavailable', updated_at = now()
      where book_file_id = ${file.bookFileId} and embed_status = 'processing'
    `);
  }
}
