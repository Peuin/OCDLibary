import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from '../../db/schema';
type Db = NodePgDatabase<typeof schema>;
export type IntroMediaTransaction = Parameters<Parameters<Db['transaction']>[0]>[0];

export const INTRO_MEDIA_PORT = Symbol('INTRO_MEDIA_PORT');
export interface IntroMediaPort {
  /**
   * Validates every id and resolves which of them may be written as intro_media_ref rows.
   * Throws 422 INTRO_MEDIA_UNATTACHABLE for ids with no intro_media row (other than the
   * manifest defaults, which are simply absent until their assets are registered) and for
   * rows the actor may not attach. Returns the subset of ids that actually have a row, so
   * callers only write refs that satisfy the foreign key.
   */
  assertAttachable(tx: IntroMediaTransaction, actorId: number, mediaIds: string[]): Promise<Set<string>>;
  getDefaultMediaRef(section: string, slot: string): Promise<{ id: string; alt: string } | null>;
}

export const defaultIntroMediaPort: IntroMediaPort = {
  assertAttachable(_tx, _actorId, mediaIds) {
    return Promise.resolve(new Set(mediaIds));
  },
  getDefaultMediaRef() {
    return Promise.resolve(null);
  },
};
