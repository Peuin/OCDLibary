import { BadRequestException, ConflictException, Injectable, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { INTRO_DEFAULT_SECTIONS, isUuidV4, validateIntroSections } from '@bookorbit/types';
import type { IntroSnapshot, IntroSectionKey } from '@bookorbit/types';
import { IntroRepository } from './intro.repository';

const sectionKeys: IntroSectionKey[] = ['banner', 'history', 'spirituality', 'vietnam', 'saints', 'media', 'links'];
const SNAPSHOT_MAX_BYTES = 2 * 1024 * 1024;

type Sections = Record<string, unknown>;

function assertSnapshotSize(sections: Sections): void {
  if (Buffer.byteLength(JSON.stringify(sections), 'utf8') > SNAPSHOT_MAX_BYTES) throw new PayloadTooLargeException('Intro snapshot exceeds 2 MiB');
}

function assertValidSections(sections: Sections): void {
  const issues = validateIntroSections(sections);
  if (issues.length === 0) return;
  const preview = issues
    .slice(0, 5)
    .map((issue) => `${issue.path}: ${issue.message}`)
    .join('; ');
  throw new BadRequestException(`Invalid intro content at ${preview}${issues.length > 5 ? ` (+${issues.length - 5} more)` : ''}`);
}

@Injectable()
export class IntroService {
  constructor(private readonly repository: IntroRepository) {}

  async getSnapshot() {
    const row = await this.repository.readSnapshot();
    return { revision: row?.revision ?? 0, sections: row?.sections ?? INTRO_DEFAULT_SECTIONS } as IntroSnapshot;
  }

  async getReaderSnapshot() {
    const snapshot = await this.getSnapshot();
    const sections = structuredClone(snapshot.sections);
    const visibility = Object.fromEntries(sectionKeys.map((key) => [key, sections[key].visible]));
    for (const key of sectionKeys) if (!sections[key].visible) delete (sections as unknown as Record<string, unknown>)[key];
    const banner = sections.banner;
    if (banner) {
      const targetSections: Record<string, IntroSectionKey> = {
        'lich-su': 'history',
        'linh-dao': 'spirituality',
        'viet-nam': 'vietnam',
        'cac-thanh-tieu-bieu': 'saints',
        'hoa-thieng': 'media',
        'cac-thanh': 'saints',
        'hinh-anh': 'media',
      };
      if (!visibility[targetSections[String(banner.primaryAction.target)]]) delete (banner as unknown as Record<string, unknown>).primaryAction;
      if (!visibility[targetSections[String(banner.secondaryAction.target)]]) delete (banner as unknown as Record<string, unknown>).secondaryAction;
    }
    const vietnam = sections.vietnam;
    if (vietnam)
      vietnam.items = vietnam.items.map(
        ({ id, kind, tag, rowLabel, name, place, body }) => ({ id, kind, tag, rowLabel, name, place, body }) as never,
      );
    if (sections.saints)
      sections.saints.items = sections.saints.items.map((item) => {
        const redacted = { ...(item as unknown as Record<string, unknown>) };
        delete redacted['source'];
        return redacted as never;
      });
    delete (sections as unknown as Record<string, unknown>).links;
    if (sections.media) {
      if (!sections.media.galleryEnabled) sections.media.gallery = [];
      if (!sections.media.flowerEnabled) sections.media.flowers = [];
    }
    return { revision: snapshot.revision, sections };
  }

  async getCommunity(id: string) {
    const snapshot = await this.getSnapshot();
    const vietnam = snapshot.sections.vietnam;
    const item = vietnam.visible ? vietnam.items.find((community) => community.id === id) : undefined;
    if (!item) throw new NotFoundException();
    return { revision: snapshot.revision, item };
  }

  async write(revision: number, sections: Sections, actorId: number, section: string) {
    return this.writeMerged(revision, actorId, section, () => sections);
  }

  async writeSection(revision: number, key: IntroSectionKey, value: Sections, actorId: number) {
    if (!sectionKeys.includes(key)) throw new NotFoundException();
    return this.writeMerged(revision, actorId, key, (current) => ({ ...current, [key]: value }));
  }

  async addCommunity(revision: number, item: Sections, actorId: number) {
    if (!item || typeof item !== 'object' || !isUuidV4(item['id']))
      throw new BadRequestException('Invalid intro content at item.id: a new community id must be a UUID v4');
    const updated = await this.writeMerged(revision, actorId, 'vietnam', (current, currentRevision) => {
      const vietnam = current['vietnam'] as { items: Array<{ id: string }> } & Sections;
      if (vietnam.items.some((candidate) => candidate.id === item['id']))
        throw new ConflictException({ code: 'INTRO_DUPLICATE_ID', errorCode: 'INTRO_DUPLICATE_ID', currentRevision });
      return { ...current, vietnam: { ...vietnam, items: [...vietnam.items, item] } };
    });
    return { statusCode: 201, ...updated };
  }

  async patchCommunity(revision: number, id: string, changes: Sections, actorId: number) {
    if (!changes || typeof changes !== 'object' || Object.keys(changes).length === 0)
      throw new BadRequestException('Invalid intro content at changes: at least one property is required');
    return this.writeMerged(revision, actorId, 'vietnam', (current, currentRevision) => {
      if ('id' in changes)
        throw new ConflictException({
          code: 'INTRO_ID_IMMUTABLE',
          errorCode: 'INTRO_ID_IMMUTABLE',
          currentRevision,
          message: 'Community id is immutable',
        });
      const vietnam = current['vietnam'] as { items: Array<Record<string, unknown>> } & Sections;
      if (!vietnam.items.some((candidate) => candidate['id'] === id)) throw new NotFoundException();
      return {
        ...current,
        vietnam: { ...vietnam, items: vietnam.items.map((candidate) => (candidate['id'] === id ? { ...candidate, ...changes } : candidate)) },
      };
    });
  }

  async deleteCommunity(revision: number, id: string, actorId: number) {
    return this.writeMerged(revision, actorId, 'vietnam', (current) => {
      const vietnam = current['vietnam'] as { items: Array<Record<string, unknown>> } & Sections;
      if (!vietnam.items.some((candidate) => candidate['id'] === id)) throw new NotFoundException();
      return { ...current, vietnam: { ...vietnam, items: vietnam.items.filter((candidate) => candidate['id'] !== id) } };
    });
  }

  private async writeMerged(revision: number, actorId: number, section: string, merge: (current: Sections, currentRevision: number) => Sections) {
    const result = await this.repository.update(
      revision,
      (current, currentRevision) => {
        const merged = merge(current, currentRevision);
        assertSnapshotSize(merged);
        assertValidSections(merged);
        return merged;
      },
      actorId,
      section,
    );
    return { revision: result.revision, sections: result.sections };
  }
}
