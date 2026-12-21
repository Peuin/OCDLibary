import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DB } from '../../db';
import * as schema from '../../db/schema';
import { bookTranslationJobs as jobs, translationProviders as table, type TranslationProvider } from '../../db/schema';
import { ProviderDto, UpdateProviderDto } from './dto/translation.dto';
import { LIBRE_MODEL } from './providers/libretranslate.provider';
import { TranslationEngineRegistry } from './providers/translation-engine.registry';

const publicView = ({ apiKey, ...row }: TranslationProvider) => ({ ...row, hasApiKey: Boolean(apiKey) });
function modelRequired(): never {
  throw new BadRequestException('model is required for openai-compatible providers');
}
function providerWriteFailed(): never {
  // Drizzle query errors include bound values, potentially the provider key.
  throw new ServiceUnavailableException('Could not store translation provider');
}
@Injectable()
export class TranslationAdminService {
  constructor(
    @Inject(DB) private readonly db: NodePgDatabase<typeof schema>,
    private readonly engines: TranslationEngineRegistry,
  ) {}
  async list() {
    return (await this.db.select().from(table).orderBy(table.id)).map(publicView);
  }
  async current() {
    const [row] = await this.db.select().from(table).where(eq(table.isDefault, true)).limit(1);
    return row;
  }
  async resolve(id?: number) {
    const row = id ? (await this.db.select().from(table).where(eq(table.id, id)))[0] : await this.current();
    if (!row) throw new ServiceUnavailableException('No translation provider configured');
    return row;
  }
  create(dto: ProviderDto) {
    return this.db.transaction(async (tx) => {
      if (dto.isDefault) await tx.update(table).set({ isDefault: false }).where(eq(table.isDefault, true));
      const type = dto.type ?? 'openai-compatible';
      const model = type === 'libretranslate' ? LIBRE_MODEL : dto.model;
      if (!model) modelRequired();
      const [row] = await tx
        .insert(table)
        .values({ ...dto, type, model })
        .returning()
        .catch(providerWriteFailed);
      return publicView(row);
    });
  }
  update(id: number, dto: UpdateProviderDto) {
    return this.db.transaction(async (tx) => {
      const [existing] = await tx.select({ type: table.type, model: table.model }).from(table).where(eq(table.id, id));
      if (!existing) throw new NotFoundException();
      const type = dto.type ?? existing.type;
      // The cache key includes model, so switching type must also switch model.
      const model = type === 'libretranslate' ? LIBRE_MODEL : (dto.model ?? (existing.type === 'libretranslate' ? undefined : existing.model));
      if (!model) modelRequired();
      if (dto.isDefault) await tx.update(table).set({ isDefault: false }).where(eq(table.isDefault, true));
      const [row] = await tx
        .update(table)
        .set({ ...dto, model, apiKey: dto.apiKey || undefined, updatedAt: new Date() })
        .where(eq(table.id, id))
        .returning()
        .catch(providerWriteFailed);
      if (!row) throw new NotFoundException();
      return publicView(row);
    });
  }
  async remove(id: number) {
    await this.db.transaction(async (tx) => {
      const [active] = await tx
        .select({ id: jobs.id })
        .from(jobs)
        .where(and(eq(jobs.providerId, id), inArray(jobs.status, ['pending', 'processing'])))
        .limit(1);
      if (active) throw new ConflictException({ code: 'PROVIDER_IN_USE', message: 'Provider has unfinished translation jobs' });
      const rows = await tx.delete(table).where(eq(table.id, id)).returning({ id: table.id });
      if (!rows.length) throw new NotFoundException();
    });
  }
  async test(id: number) {
    const start = Date.now();
    const p = await this.resolve(id);
    try {
      const text = await this.engines.test(p);
      return { ok: true, text, error: null, durationMs: Date.now() - start };
    } catch (error) {
      // Safe code only: provider bodies and messages can contain keys or internal host details.
      const response = error instanceof ServiceUnavailableException ? (error.getResponse() as { code?: string }) : null;
      return { ok: false, text: null, error: response?.code ?? 'unavailable', durationMs: Date.now() - start };
    }
  }
}
