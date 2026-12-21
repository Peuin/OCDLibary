import type { TranslationAutoSettings, TranslationBackfillResult } from '@bookorbit/types';
import { Permission } from '@bookorbit/types';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { TranslationAutoSettingsRow } from '../../db/schema';
import type { RequestUser } from '../../common/types/request-user';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { AuthService } from '../auth/auth.service';
import { BookService } from '../book/book.service';
import { AutoSettingsDto } from './dto/auto-settings.dto';
import { EpubTranslatorService } from './epub-translator.service';
import { TranslationAdminService } from './translation-admin.service';
import { TranslationAutoRepository } from './translation-auto.repository';

export const SCAN_PAGE = 50;
const VIETNAMESE_NAMES = new Set(['vi', 'vie', 'vietnamese', 'tiếng việt', 'tieng viet']);

/** True when the free-form metadata language already is the target, e.g. "vi-VN" or "Tiếng Việt" for vi. */
export function isTargetLanguage(language: string | null | undefined, target: string) {
  const value = language?.normalize('NFC').trim().toLowerCase();
  if (!value) return false;
  const base = value.split(/[-_]/)[0];
  if (base === target) return true;
  return target === 'vi' && (VIETNAMESE_NAMES.has(value) || VIETNAMESE_NAMES.has(base));
}

function canTranslate(user: RequestUser | null): user is RequestUser {
  return Boolean(user && (user.isSuperuser || user.permissions.includes(Permission.ReaderAiTranslate)));
}

@Injectable()
export class TranslationAutoService {
  private readonly logger = new Logger(TranslationAutoService.name);
  constructor(
    private readonly repo: TranslationAutoRepository,
    private readonly books: BookService,
    private readonly admin: TranslationAdminService,
    private readonly epub: EpubTranslatorService,
    private readonly auth: AuthService,
  ) {}

  private async view(row: TranslationAutoSettingsRow): Promise<TranslationAutoSettings> {
    return {
      enabled: row.enabled,
      targetLang: row.targetLang,
      runAsUserId: row.runAsUserId,
      queueLimit: row.queueLimit,
      enabledAt: row.enabledAt?.toISOString() ?? null,
      cursorFileId: row.cursorFileId,
      pendingAutoJobs: await this.repo.countOutstandingAutoJobs(),
    };
  }

  async get() {
    return this.view(await this.repo.settings());
  }

  async update(dto: AutoSettingsDto) {
    const current = await this.repo.settings();
    if (dto.runAsUserId != null && !canTranslate(await this.auth.findActingUser(dto.runAsUserId)))
      throw new BadRequestException('runAsUserId must be a superuser or have the reader translation permission');
    const enabling = dto.enabled === true && !current.enabled;
    const row = await this.repo.updateSettings({
      ...dto,
      // Turning the feature on only covers books added from now on; the old library needs an explicit backfill.
      ...(enabling && !current.enabledAt ? { enabledAt: new Date() } : {}),
      // A different target language means every file must be considered again.
      ...(dto.targetLang && dto.targetLang !== current.targetLang ? { cursorFileId: 0 } : {}),
    });
    this.logger.log(
      `[translation.auto_settings] [end] enabled=${row.enabled} targetLang=${sanitizeLogValue(row.targetLang)} runAsUserId=${row.runAsUserId ?? 'none'} queueLimit=${row.queueLimit} - auto translation settings saved`,
    );
    return this.view(row);
  }

  private async backfillActor() {
    const current = await this.repo.settings();
    const actor = current.runAsUserId ? await this.auth.findActingUser(current.runAsUserId) : null;
    if (!canTranslate(actor)) throw new BadRequestException('Choose an account that can run translation jobs first');
    return actor;
  }

  /** Count only, so the admin sees the size of the backlog before agreeing to it. */
  async estimateBackfill(): Promise<TranslationBackfillResult> {
    const actor = await this.backfillActor();
    return { estimatedFiles: await this.books.countContentFiles({ createdAfter: null, format: 'epub' }, actor) };
  }

  async backfill(): Promise<TranslationBackfillResult> {
    const actor = await this.backfillActor();
    await this.repo.updateSettings({ enabledAt: null, cursorFileId: 0 });
    const estimatedFiles = await this.books.countContentFiles({ createdAfter: null, format: 'epub' }, actor);
    this.logger.log(`[translation.auto_backfill] [end] runAsUserId=${actor.id} estimatedFiles=${estimatedFiles} - backfill scheduled`);
    return { estimatedFiles };
  }

  /** One bounded scan step: at most SCAN_PAGE files read, at most queueLimit auto jobs outstanding. */
  async enqueue() {
    const start = Date.now();
    try {
      const s = await this.repo.settings();
      if (!s.enabled || !s.runAsUserId) return;
      const provider = await this.admin.current();
      if (!provider) return;
      const actor = await this.auth.findActingUser(s.runAsUserId);
      if (!canTranslate(actor)) {
        this.logger.warn(
          `[translation.auto_enqueue] [fail] runAsUserId=${s.runAsUserId} durationMs=${Date.now() - start} errorClass=Forbidden error="run-as account cannot translate" - skipped`,
        );
        return;
      }
      const slots = s.queueLimit - (await this.repo.countOutstandingAutoJobs());
      if (slots <= 0) return;
      const files = await this.books.listContentFilesAfter(
        { afterId: s.cursorFileId, createdAfter: s.enabledAt, format: 'epub', limit: SCAN_PAGE },
        actor,
      );
      if (!files.length) return;
      const existing = await this.repo.fileIdsWithJob(
        s.targetLang,
        files.map((f) => f.id),
      );
      const queue: typeof files = [];
      let cursor = s.cursorFileId,
        scanned = 0,
        skippedVi = 0,
        skippedExisting = 0;
      for (const file of files) {
        // Stop before the cursor passes a file we had no room for, so it is picked up next time.
        if (queue.length >= slots) break;
        scanned++;
        cursor = file.id;
        if (existing.has(file.id)) skippedExisting++;
        else if (isTargetLanguage(file.language, s.targetLang)) skippedVi++;
        else if (!file.language?.trim() && s.targetLang === 'vi' && (await this.epub.looksVietnamese(file.absolutePath).catch(() => false)))
          skippedVi++;
        else queue.push(file);
      }
      const queued = await this.repo.queueAutoJobs(
        queue.map((f) => ({
          bookFileId: f.id,
          targetLang: s.targetLang,
          sourceKey: f.fileHash,
          providerId: provider.id,
          requestedByUserId: actor.id,
        })),
        cursor,
      );
      this.logger.log(
        `[translation.auto_enqueue] [end] cursorFileId=${cursor} durationMs=${Date.now() - start} scanned=${scanned} queued=${queued} skippedVi=${skippedVi} skippedExisting=${skippedExisting} - auto translation queued`,
      );
    } catch (error) {
      this.logger.warn(
        `[translation.auto_enqueue] [fail] durationMs=${Date.now() - start} errorClass=${error instanceof Error ? error.name : 'Unknown'} error="${sanitizeLogValue(error instanceof Error ? error.message : 'enqueue failed', 120)}" - auto translation scan failed`,
      );
    }
  }
}
