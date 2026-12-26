import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, ne, sql } from 'drizzle-orm';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { HoaThienLienDetails, HoaThienLienFolder } from '@bookorbit/types';

import { DB } from '../../db';
import * as schema from '../../db/schema';
import type { HoaThienLienImageRow, NewHoaThienLienImage } from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

const images = schema.hoaThienLienImages;

@Injectable()
export class HoaThienLienRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async findPage(folder: HoaThienLienFolder, page: number, size: number): Promise<HoaThienLienImageRow[]> {
    return this.db
      .select()
      .from(images)
      .where(eq(images.folder, folder))
      .orderBy(desc(images.id))
      .limit(size)
      .offset(page * size);
  }

  async countInFolder(folder: HoaThienLienFolder): Promise<number> {
    const [row] = await this.db.select({ count: count() }).from(images).where(eq(images.folder, folder));
    return row?.count ?? 0;
  }

  async findRandom(
    folder: HoaThienLienFolder,
    { excludeId, title }: { excludeId?: number; title?: string } = {},
    random: () => number = Math.random,
  ): Promise<HoaThienLienImageRow | undefined> {
    const where = and(
      eq(images.folder, folder),
      excludeId === undefined ? undefined : ne(images.id, excludeId),
      title === undefined ? undefined : eq(sql`lower(${images.title})`, title.toLowerCase()),
    );
    const [counted] = await this.db.select({ count: count() }).from(images).where(where);
    const total = counted?.count ?? 0;
    if (total === 0) return undefined;
    const offset = Math.min(Math.floor(random() * total), total - 1);
    const [row] = await this.db.select().from(images).where(where).orderBy(asc(images.id)).limit(1).offset(offset);
    return row;
  }

  async findById(id: number): Promise<HoaThienLienImageRow | undefined> {
    const [row] = await this.db.select().from(images).where(eq(images.id, id)).limit(1);
    return row;
  }

  /** Resolves to undefined when this user already stored the same bytes in this folder, including through a concurrent upload. */
  async createIfNew(data: NewHoaThienLienImage): Promise<HoaThienLienImageRow | undefined> {
    const [row] = await this.db
      .insert(images)
      .values(data)
      .onConflictDoNothing({ target: [images.userId, images.folder, images.fileHash] })
      .returning();
    return row;
  }

  async updateDetails(id: number, details: HoaThienLienDetails): Promise<HoaThienLienImageRow | undefined> {
    const [row] = await this.db.update(images).set(details).where(eq(images.id, id)).returning();
    return row;
  }

  async delete(id: number): Promise<void> {
    await this.db.delete(images).where(eq(images.id, id));
  }
}
