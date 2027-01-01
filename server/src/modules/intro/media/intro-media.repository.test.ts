import { PgDialect } from 'drizzle-orm/pg-core';

import { IntroMediaRepository } from './intro-media.repository';

function dbMock() {
  const execute = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
  return { execute };
}

function compile(query: unknown) {
  return new PgDialect().sqlToQuery(query as never) as { sql: string; params: unknown[] };
}

describe('IntroMediaRepository SQL', () => {
  it('builds the picker query as manifest union attached union own staging, newest first', async () => {
    const db = dbMock();
    const repository = new IntroMediaRepository(db as never);

    await repository.listForActor(7, ['m1', 'm2'], 2, 24);

    const query = compile(db.execute.mock.calls[0]![0]);
    expect(query.sql).toContain('FROM intro_media m');
    expect(query.sql).toContain('m.id::text = ANY(ARRAY[$1, $2]::text[])');
    expect(query.sql).toContain('OR (m.created_by = $3 AND NOT EXISTS');
    expect(query.sql).toContain('ORDER BY m.created_at DESC, m.id DESC');
    expect(query.params).toEqual(['m1', 'm2', 7, 24, 48]);
  });

  it('uses a matching count query for picker visibility', async () => {
    const db = dbMock();
    const repository = new IntroMediaRepository(db as never);

    await repository.countForActor(7, ['m1']);

    const query = compile(db.execute.mock.calls[0]![0]);
    expect(query.sql).toContain('SELECT count(*)::int AS total');
    expect(query.sql).toContain('m.id::text = ANY(ARRAY[$1]::text[])');
    expect(query.sql).toContain('m.created_by = $2');
  });

  it('locks attachable candidate rows inside the caller transaction', async () => {
    const db = dbMock();
    const repository = new IntroMediaRepository(db as never);

    await repository.findAttachableRows(['a', 'b'], db as never, true);

    const query = compile(db.execute.mock.calls[0]![0]);
    expect(query.sql).toContain('FROM intro_media m');
    expect(query.sql).toContain('ANY(ARRAY[$1, $2]::text[])');
    expect(query.sql).toContain('FOR UPDATE');
    expect(query.params).toEqual(['a', 'b']);
  });

  it('reads media refs with their page visibility json and imports only the hoa-thien-lien table row', async () => {
    const db = dbMock();
    const repository = new IntroMediaRepository(db as never);

    await repository.findRefsWithPage('media-id');
    const refs = compile(db.execute.mock.calls[0]![0]);
    expect(refs.sql).toContain('FROM intro_media_ref r');
    expect(refs.sql).toContain('INNER JOIN intro_page p ON p.id = r.page_id');
    expect(refs.sql).toContain('SELECT r.section, r.slot, p.revision, p.sections');

    await repository.findHoaThienLienSource(12);
    const source = compile(db.execute.mock.calls[1]![0]);
    expect(source.sql).toContain('FROM hoa_thien_lien_images');
    expect(source.sql).toContain('stored_file_name AS "storedFileName"');
    expect(source.params).toEqual([12]);
  });
});
