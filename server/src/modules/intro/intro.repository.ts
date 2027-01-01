import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../db/schema';
import { DB } from '../../db/db.module';
import { auditLog, introCommunity, introMediaRef, introPage, users } from '../../db/schema';
import { INTRO_DEFAULT_SECTIONS } from '@bookorbit/types';
import { INTRO_MEDIA_PORT } from './intro-media.port';
import type { IntroMediaPort } from './intro-media.port';

type Db = NodePgDatabase<typeof schema>;
type Sections = Record<string, unknown>;
type CommunityRow = typeof introCommunity.$inferSelect;
export type IntroMergeFn = (current: Sections, currentRevision: number) => Sections;

const COMMUNITY_DETAIL_KEYS = ['rowLabel', 'kicker', 'image', 'founded', 'patron', 'diocese', 'history', 'schedule', 'address', 'contact'] as const;

function stripVietnamItems(sections: Sections): Sections {
  const vietnam = sections['vietnam'] as Sections | undefined;
  if (!vietnam) return sections;
  const stored = { ...vietnam };
  delete stored['items'];
  return { ...sections, vietnam: stored };
}

function assembleCommunity(row: CommunityRow): Record<string, unknown> {
  const details = (row.details ?? {}) as Record<string, unknown>;
  const item: Record<string, unknown> = {
    id: row.id,
    kind: row.kind,
    tag: row.tag,
    name: row.name,
    place: row.place,
    body: row.body,
  };
  for (const key of COMMUNITY_DETAIL_KEYS) if (key in details) item[key] = details[key];
  return item;
}

function assembleSections(stored: Sections, communities: CommunityRow[]): Sections {
  const vietnam = (stored['vietnam'] ?? {}) as Sections;
  return {
    ...stored,
    vietnam: { ...vietnam, items: communities.map(assembleCommunity) },
  };
}

function communityInsertValues(item: Record<string, unknown>, position: number) {
  const details: Record<string, unknown> = {};
  for (const key of COMMUNITY_DETAIL_KEYS) if (key in item) details[key] = item[key];
  return {
    id: String(item['id']),
    pageId: 1,
    position,
    kind: String(item['kind']),
    name: String(item['name']),
    tag: String(item['tag']),
    place: String(item['place']),
    body: String(item['body']),
    details,
  };
}

@Injectable()
export class IntroRepository {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(INTRO_MEDIA_PORT) private readonly mediaPort: IntroMediaPort,
  ) {}

  /**
   * Reads the page row and the community rows in one repeatable-read transaction so the
   * reassembled snapshot can never mix two different revisions.
   */
  async readSnapshot(): Promise<{ revision: number; sections: Sections } | null> {
    return this.db.transaction(
      async (tx) => {
        const [row] = await tx.select().from(introPage).where(eq(introPage.id, 1)).limit(1);
        if (!row) return null;
        const communities = await tx.select().from(introCommunity).where(eq(introCommunity.pageId, 1)).orderBy(introCommunity.position);
        return { revision: row.revision, sections: assembleSections(row.sections, communities) };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
  }

  /**
   * Applies `merge` to the locked current snapshot inside one serial write transaction.
   * The merge runs only after SELECT FOR UPDATE, and a revision mismatch throws the 409
   * inside the transaction so a conflicted first write rolls the seed back as well.
   */
  async update(revision: number, merge: IntroMergeFn, actorId: number, section: string) {
    return this.db.transaction(async (tx) => {
      const [seeded] = await tx
        .insert(introPage)
        .values({ id: 1, revision: 0, sections: stripVietnamItems(structuredClone(INTRO_DEFAULT_SECTIONS) as Sections) })
        .onConflictDoNothing()
        .returning({ id: introPage.id });
      if (seeded) {
        await tx
          .insert(introCommunity)
          .values(
            INTRO_DEFAULT_SECTIONS.vietnam.items.map((item, position) => communityInsertValues(item as unknown as Record<string, unknown>, position)),
          );
      }
      const [current] = await tx.select().from(introPage).where(eq(introPage.id, 1)).for('update');
      if (!current) throw new Error('intro singleton missing after seed');
      const communityRows = await tx.select().from(introCommunity).where(eq(introCommunity.pageId, 1)).orderBy(introCommunity.position);
      const currentSections = assembleSections(current.sections, communityRows);
      if (current.revision !== revision)
        throw new ConflictException({ code: 'INTRO_CONFLICT', errorCode: 'INTRO_CONFLICT', currentRevision: current.revision });
      const merged = merge(currentSections, current.revision);
      const stored = stripVietnamItems(merged);
      const vietnamItems = ((merged['vietnam'] as Sections | undefined)?.['items'] as Array<Record<string, unknown>> | undefined) ?? [];
      const refs = this.collectMediaRefs(merged);
      const attachable = await this.mediaPort.assertAttachable(
        tx,
        actorId,
        refs.map((ref) => ref.mediaId),
      );
      const writableRefs = refs.filter((ref) => attachable.has(ref.mediaId));
      const nextRevision = revision + 1;
      const [updated] = await tx
        .update(introPage)
        .set({ sections: stored, revision: nextRevision, updatedAt: new Date(), updatedBy: actorId })
        .where(eq(introPage.id, 1))
        .returning();
      const [actor] = await tx.select({ username: users.username }).from(users).where(eq(users.id, actorId)).limit(1);
      await tx.delete(introCommunity).where(eq(introCommunity.pageId, 1));
      if (vietnamItems.length) await tx.insert(introCommunity).values(vietnamItems.map((item, position) => communityInsertValues(item, position)));
      await tx.delete(introMediaRef).where(eq(introMediaRef.pageId, 1));
      if (writableRefs.length) await tx.insert(introMediaRef).values(writableRefs);
      await tx.insert(auditLog).values({
        userId: actorId,
        actorUsername: actor?.username ?? String(actorId),
        action: 'intro.update',
        resource: 'intro',
        description: `Updated intro section '${section}'`,
        meta: { section, revision: nextRevision },
      });
      return { revision: nextRevision, sections: merged, updated };
    });
  }

  private collectMediaRefs(sections: Sections) {
    const refs: Array<{ pageId: number; section: string; slot: string; mediaId: string; alt: string }> = [];
    const add = (section: string, slot: string, image: unknown) => {
      if (!image || typeof image !== 'object' || !('id' in image) || !('alt' in image)) return;
      const imageRef = image as { id: unknown; alt: unknown };
      if (typeof imageRef.id === 'string' && typeof imageRef.alt === 'string')
        refs.push({ pageId: 1, section, slot, mediaId: imageRef.id, alt: imageRef.alt });
    };
    const banner = sections['banner'] as { image?: unknown } | undefined;
    add('banner', 'cover', banner?.image);
    const vietnam = sections['vietnam'] as { items?: Array<{ id: string; image?: unknown }> } | undefined;
    vietnam?.items?.forEach((item) => add('vietnam', item.id, item.image));
    const saints = sections['saints'] as { items?: Array<{ id: string; image?: unknown }> } | undefined;
    saints?.items?.forEach((item) => add('saints', item.id, item.image));
    const media = sections['media'] as { gallery?: Array<{ id: string; image?: unknown }> } | undefined;
    media?.gallery?.forEach((item) => add('media', item.id, item.image));
    return refs;
  }
}
