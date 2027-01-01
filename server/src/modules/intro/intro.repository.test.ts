import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { INTRO_DEFAULT_SECTIONS } from '@bookorbit/types';
import { auditLog, introCommunity, introMediaRef, introPage } from '../../db/schema';
import { IntroRepository } from './intro.repository';

/**
 * The repository speaks to drizzle through one chainable query object per table operation.
 * This mock records every chained call and resolves each terminal `await` from a fixed result
 * queue, matching the exact await order inside `update()` and `readSnapshot()`.
 */
function makeTx(results: unknown[]) {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const events: string[] = [];
  let index = 0;
  const tx = {
    then: (resolve: (value: unknown) => void) => {
      events.push('terminal');
      resolve(results[index++]);
    },
  } as Record<string, unknown> & { then: (resolve: (value: unknown) => void) => void };
  for (const method of [
    'insert',
    'values',
    'onConflictDoNothing',
    'returning',
    'select',
    'from',
    'where',
    'for',
    'orderBy',
    'update',
    'set',
    'limit',
    'delete',
  ]) {
    tx[method] = vi.fn((...args: unknown[]) => {
      calls.push({ method, args });
      events.push(method);
      return tx;
    });
  }
  return { tx, calls, events };
}

function harness(results: unknown[]) {
  const { tx, calls, events } = makeTx(results);
  const transaction = vi.fn((callback: (tx: unknown) => Promise<unknown>) => callback(tx));
  const db = { transaction };
  const mediaPort = {
    assertAttachable: vi
      .fn()
      .mockResolvedValue(
        new Set(['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003']),
      ),
  };
  const repository = new IntroRepository(db as never, mediaPort as never);
  return { repository, calls, events, mediaPort, transaction };
}

function insertValuesFor(calls: Array<{ method: string; args: unknown[] }>, table: unknown) {
  const values: unknown[] = [];
  for (let index = 0; index < calls.length; index++) {
    if (calls[index]?.method !== 'insert' || calls[index]?.args[0] !== table) continue;
    const valuesCall = calls.slice(index + 1).find((call) => call.method === 'values');
    if (valuesCall) values.push(valuesCall.args[0]);
  }
  return values;
}

function communityRow(item: Record<string, unknown>, position: number) {
  const { id, kind, tag, name, place, body, ...details } = item;
  return { id, pageId: 1, position, kind, tag, name, place, body, details };
}

const updatedRow = { revision: 6, sections: {} };

function storedSections() {
  const stored = structuredClone(INTRO_DEFAULT_SECTIONS) as unknown as Record<string, unknown>;
  delete (stored['vietnam'] as Record<string, unknown>)['items'];
  return stored;
}

function lockedRow(revision: number) {
  return [{ revision, sections: storedSections() }];
}

describe('IntroRepository update transaction', () => {
  it('writes the audit entry with actor, section and the next revision exactly once', async () => {
    const communities = INTRO_DEFAULT_SECTIONS.vietnam.items.map((item, index) => communityRow(item as unknown as Record<string, unknown>, index));
    const { repository, calls, mediaPort } = harness([
      [], // seed insert: nothing seeded, page exists already
      lockedRow(5), // select for update
      communities, // community rows read after the lock
      [updatedRow], // update returning
      [{ username: 'admin' }], // actor lookup
      undefined, // delete intro_community
      undefined, // insert intro_community rows
      undefined, // delete intro_media_ref
      undefined, // insert intro_media_ref rows
      undefined, // insert audit_log
    ]);

    const result = await repository.update(5, (current) => current, 42, 'media');

    expect(result.revision).toBe(6);
    const auditValues = insertValuesFor(calls, auditLog);
    expect(auditValues).toHaveLength(1);
    expect(auditValues[0]).toEqual({
      userId: 42,
      actorUsername: 'admin',
      action: 'intro.update',
      resource: 'intro',
      description: "Updated intro section 'media'",
      meta: { section: 'media', revision: 6 },
    });
    expect(mediaPort.assertAttachable).toHaveBeenCalledTimes(1);
  });

  it('runs the merge inside the transaction against the locked, reassembled snapshot', async () => {
    const dbSections = structuredClone(INTRO_DEFAULT_SECTIONS) as unknown as Record<string, unknown>;
    const storedVietnam = { ...(dbSections['vietnam'] as Record<string, unknown>) };
    delete storedVietnam['items'];
    const communities = INTRO_DEFAULT_SECTIONS.vietnam.items.map((item, index) => communityRow(item as unknown as Record<string, unknown>, index));
    // Stored JSON deliberately carries diverging content to prove the merge reads table rows.
    (communities[0] as { name: string }).name = 'Tên trong bảng con';
    const { repository } = harness([
      [],
      lockedRow(5),
      communities,
      [updatedRow],
      [{ username: 'admin' }],
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);

    let mergeInput: Record<string, unknown> | undefined;
    let mergeRevision: number | undefined;
    await repository.update(
      5,
      (current, currentRevision) => {
        mergeInput = current;
        mergeRevision = currentRevision;
        return current;
      },
      42,
      'all',
    );

    const vietnam = mergeInput?.['vietnam'] as { items: Array<{ id: string; name: string }> };
    expect(vietnam.items).toHaveLength(6);
    expect(vietnam.items[0]?.name).toBe('Tên trong bảng con');
    expect(mergeRevision).toBe(5);
  });

  it('stores sections without vietnam.items in the JSONB column and rewrites children from the merge result', async () => {
    const communities = INTRO_DEFAULT_SECTIONS.vietnam.items.map((item, index) => communityRow(item as unknown as Record<string, unknown>, index));
    const { repository, calls } = harness([
      [],
      lockedRow(5),
      communities,
      [updatedRow],
      [{ username: 'admin' }],
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);

    await repository.update(5, (current) => current, 42, 'all');

    const setCall = calls.find((call) => call.method === 'set');
    const stored = (setCall?.args[0] as { sections: Record<string, unknown> }).sections;
    const vietnam = stored['vietnam'] as Record<string, unknown>;
    expect(vietnam).toBeDefined();
    expect('items' in vietnam).toBe(false);
    expect(stored['banner']).toBeDefined();
    expect(stored['media']).toBeDefined();

    const communityValues = insertValuesFor(calls, introCommunity);
    const rows = communityValues[communityValues.length - 1] as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(6);
    expect(rows[0]).toEqual(expect.objectContaining({ id: 'sai-gon', position: 0, kind: 'nu' }));
    expect(rows[5]).toEqual(expect.objectContaining({ id: 'dong-ba', position: 5, kind: 'dong-ba' }));
    expect((rows[0]?.['details'] as Record<string, unknown>)['kicker']).toBe('Đan viện Nữ Cát Minh Chân Trần • 1861');
    expect('name' in (rows[0]?.['details'] as Record<string, unknown>)).toBe(false);
  });

  it('drops refs for media ids the port does not confirm and keeps confirmed ones', async () => {
    const communities = INTRO_DEFAULT_SECTIONS.vietnam.items.map((item, index) => communityRow(item as unknown as Record<string, unknown>, index));
    const { repository, calls, mediaPort } = harness([
      [],
      lockedRow(5),
      communities,
      [updatedRow],
      [{ username: 'admin' }],
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    // Empty database: none of the three manifest assets is registered yet.
    mediaPort.assertAttachable.mockResolvedValue(new Set());

    await repository.update(5, (current) => current, 42, 'all');

    const refInserts = insertValuesFor(calls, introMediaRef);
    expect(refInserts).toHaveLength(0);
  });

  it('writes refs only for media ids present in the attachable set', async () => {
    const communities = INTRO_DEFAULT_SECTIONS.vietnam.items.map((item, index) => communityRow(item as unknown as Record<string, unknown>, index));
    const { repository, calls, mediaPort } = harness([
      [],
      lockedRow(5),
      communities,
      [updatedRow],
      [{ username: 'admin' }],
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    mediaPort.assertAttachable.mockResolvedValue(new Set(['00000000-0000-4000-8000-000000000003']));

    await repository.update(5, (current) => current, 42, 'all');

    const refValues = insertValuesFor(calls, introMediaRef);
    expect(refValues).toHaveLength(1);
    const refs = refValues[0] as Array<{ mediaId: string }>;
    expect(refs.every((ref) => ref.mediaId === '00000000-0000-4000-8000-000000000003')).toBe(true);
    expect(refs.length).toBeGreaterThan(0);
  });

  it('throws the 409 inside the transaction so a conflicted first write commits nothing', async () => {
    const { repository, calls, transaction } = harness([
      [{ id: 1 }], // seed insert succeeds: this is a first write on an empty database
      undefined, // seed children insert
      lockedRow(0), // the seeded singleton now locks at revision 0
      [], // seeded community rows read before the revision comparison
    ]);

    let error: unknown;
    try {
      await repository.update(1, (current) => current, 42, 'all');
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toEqual(
      expect.objectContaining({ code: 'INTRO_CONFLICT', errorCode: 'INTRO_CONFLICT', currentRevision: 0 }),
    );
    // The exception escaped through db.transaction, so the transaction body never completed:
    // no update, no delete, no media refs and no audit row were ever attempted.
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(calls.some((call) => call.method === 'update')).toBe(false);
    expect(calls.some((call) => call.method === 'delete')).toBe(false);
    expect(insertValuesFor(calls, auditLog)).toHaveLength(0);
    expect(insertValuesFor(calls, introMediaRef)).toHaveLength(0);
  });

  it('seeds the singleton without vietnam.items and the six default children before the first write', async () => {
    const communities = INTRO_DEFAULT_SECTIONS.vietnam.items.map((item, index) => communityRow(item as unknown as Record<string, unknown>, index));
    const { repository, calls } = harness([
      [{ id: 1 }], // seed inserted
      undefined, // seed children insert
      lockedRow(0),
      communities,
      [updatedRow],
      [{ username: 'admin' }],
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);

    await repository.update(0, (current) => current, 42, 'all');

    const seedValues = insertValuesFor(calls, introPage);
    const seededSections = (seedValues[0] as { sections: Record<string, unknown> }).sections;
    expect('items' in (seededSections['vietnam'] as Record<string, unknown>)).toBe(false);
    const childInserts = insertValuesFor(calls, introCommunity);
    const seedChildren = childInserts[0] as Array<Record<string, unknown>>;
    expect(seedChildren).toHaveLength(6);
    expect(seedChildren.map((row) => row['id'])).toEqual(['sai-gon', 'ha-noi', 'hue', 'nha-trang', 'tu-vien-nam', 'dong-ba']);
  });
});

describe('IntroRepository readSnapshot', () => {
  it('reads page and communities in one repeatable-read transaction and reassembles items', async () => {
    const storedSections = structuredClone(INTRO_DEFAULT_SECTIONS) as unknown as Record<string, unknown>;
    delete (storedSections['vietnam'] as Record<string, unknown>)['items'];
    const communities = INTRO_DEFAULT_SECTIONS.vietnam.items.map((item, index) => communityRow(item as unknown as Record<string, unknown>, index));
    (communities[2] as { body: string }).body = 'nội dung từ bảng con';
    const { repository, transaction } = harness([[{ revision: 7, sections: storedSections }], communities]);

    const result = await repository.readSnapshot();

    expect(result?.revision).toBe(7);
    const vietnam = result?.sections['vietnam'] as { items: Array<{ id: string; body: string; kicker?: string }> };
    expect(vietnam.items).toHaveLength(6);
    expect(vietnam.items[0]?.id).toBe('sai-gon');
    expect(vietnam.items[0]?.kicker).toBe('Đan viện Nữ Cát Minh Chân Trần • 1861');
    expect(vietnam.items[2]?.body).toBe('nội dung từ bảng con');
    const config = (transaction.mock.calls[0] as unknown[] | undefined)?.[1] as { isolationLevel?: string; accessMode?: string } | undefined;
    expect(config).toEqual(expect.objectContaining({ isolationLevel: 'repeatable read' }));
  });

  it('returns null when the singleton row does not exist yet', async () => {
    const { repository } = harness([[]]);
    await expect(repository.readSnapshot()).resolves.toBeNull();
  });
});
