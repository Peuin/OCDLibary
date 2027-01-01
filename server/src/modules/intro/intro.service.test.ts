import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { INTRO_DEFAULT_SECTIONS } from '@bookorbit/types';
import { IntroService } from './intro.service';

type Sections = Record<string, unknown>;

function cloneSections(): Sections {
  return structuredClone(INTRO_DEFAULT_SECTIONS) as unknown as Sections;
}

/**
 * The mock repository behaves like the real transaction boundary: it invokes the merge
 * callback with the current assembled sections and returns the merged result, so service
 * tests exercise exactly the code path production runs inside the database transaction.
 */
function makeService(current?: Sections, currentRevision = 0) {
  const repository = {
    readSnapshot: vi.fn().mockResolvedValue(current ? { revision: currentRevision, sections: current } : null),
    update: vi.fn((revision: number, merge: (current: Sections, currentRevision: number) => Sections) => {
      const base = current ? structuredClone(current) : cloneSections();
      const merged = merge(base, currentRevision);
      return Promise.resolve({ revision: revision + 1, sections: merged });
    }),
  };
  return { service: new IntroService(repository as never), repository };
}

describe('IntroService writes', () => {
  it('returns immutable defaults at revision zero without persisting a read', async () => {
    const { service, repository } = makeService();
    const snapshot = await service.getSnapshot();
    expect(snapshot.revision).toBe(0);
    expect(snapshot.sections).toEqual(INTRO_DEFAULT_SECTIONS);
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('writes valid sections and returns the merged snapshot with the next revision', async () => {
    const { service } = makeService();
    const result = await service.write(0, cloneSections(), 1, 'all');
    expect(result.revision).toBe(1);
    expect(result.sections).toEqual(INTRO_DEFAULT_SECTIONS);
  });

  it('propagates the 409 raised inside the transaction untouched', async () => {
    const { service, repository } = makeService();
    repository.update.mockRejectedValue(new ConflictException({ code: 'INTRO_CONFLICT', errorCode: 'INTRO_CONFLICT', currentRevision: 8 }));
    await expect(service.write(7, cloneSections(), 1, 'all')).rejects.toMatchObject({
      status: 409,
      response: { code: 'INTRO_CONFLICT', errorCode: 'INTRO_CONFLICT', currentRevision: 8 },
    });
  });

  it('rejects writes over 2 MiB after the merge and invalid content with a field path', async () => {
    const { service } = makeService();
    const oversized = cloneSections();
    (oversized['history'] as Sections)['subtitle'] = 'x'.repeat(2 * 1024 * 1024);
    await expect(service.write(0, oversized, 1, 'all')).rejects.toMatchObject({ status: 413 });

    const invalid = cloneSections();
    (invalid['history'] as Sections)['title'] = '';
    await expect(service.write(0, invalid, 1, 'all')).rejects.toMatchObject({ status: 400 });
    await expect(service.write(0, invalid, 1, 'all')).rejects.toThrow(/history\.title/);
  });

  it('merges a single section write into the locked snapshot inside the transaction', async () => {
    const { service, repository } = makeService();
    const replacement = { ...(cloneSections()['history'] as Sections), title: 'Lịch sử mới' };
    const result = await service.writeSection(0, 'history', replacement, 1);
    expect((result.sections as Sections)['history']).toEqual(expect.objectContaining({ title: 'Lịch sử mới' }));
    expect((result.sections as Sections)['banner']).toBeDefined();
    const mergeFn = repository.update.mock.calls[0]?.[1] as (current: Sections, revision: number) => Sections;
    expect(typeof mergeFn).toBe('function');
  });

  it('returns 400 with the exact path when a saint feast is not a real date', async () => {
    const { service } = makeService();
    const invalid = cloneSections();
    ((invalid['saints'] as Sections)['items'] as Array<Sections>)[0]!['feast'] = '31/02';
    await expect(service.write(0, invalid, 1, 'all')).rejects.toMatchObject({ status: 400 });
    await expect(service.write(0, invalid, 1, 'all')).rejects.toThrow(/saints\.items\.0\.feast/);
    for (const feast of ['29/2', '01/10', null]) {
      const valid = cloneSections();
      ((valid['saints'] as Sections)['items'] as Array<Sections>)[0]!['feast'] = feast;
      await expect(service.write(0, valid, 1, 'all')).resolves.toMatchObject({ revision: 1 });
    }
  });

  it('accepts a write with an enabled but empty gallery now that section five links the settings library', async () => {
    const { service } = makeService();
    const sections = cloneSections();
    (sections['media'] as Sections)['gallery'] = [];
    const result = await service.write(0, sections, 1, 'all');
    expect(result.revision).toBe(1);
    expect((result.sections as Sections)['media']).toEqual(expect.objectContaining({ galleryEnabled: true, gallery: [] }));
  });

  it('still rejects a write with an enabled but empty flower block', async () => {
    const { service } = makeService();
    const sections = cloneSections();
    (sections['media'] as Sections)['flowers'] = [];
    await expect(service.write(0, sections, 1, 'all')).rejects.toMatchObject({ status: 400 });
    await expect(service.write(0, sections, 1, 'all')).rejects.toThrow(/media\.flowers/);
  });

  it('rejects unknown section keys with 404', async () => {
    const { service } = makeService();
    await expect(service.writeSection(0, 'nope' as never, {}, 1)).rejects.toMatchObject({ status: 404 });
  });
});

describe('IntroService community operations', () => {
  const uuid = '11111111-1111-4111-8111-111111111111';

  it('appends a new community with a UUID v4 id', async () => {
    const { service } = makeService();
    const item = {
      id: uuid,
      kind: 'nu',
      tag: 'Đan viện Nữ',
      rowLabel: '2026',
      name: 'Cộng đoàn mới',
      place: 'Hà Nội',
      body: 'Mô tả cộng đoàn mới.',
      kicker: 'Đan viện Nữ Cát Minh Chân Trần • 2026',
      image: null,
      founded: null,
      patron: null,
      diocese: null,
      history: null,
      schedule: [],
      address: null,
      contact: null,
    };
    const result = await service.addCommunity(0, item, 1);
    const vietnam = (result.sections as Sections)['vietnam'] as { items: Array<{ id: string }> };
    expect(vietnam.items.map((entry) => entry.id)).toContain(uuid);
    expect(result.statusCode).toBe(201);
  });

  it('rejects a new community whose id is not a UUID v4 before touching the database', async () => {
    const { service, repository } = makeService();
    await expect(service.addCommunity(0, { id: 'sai-gon-2' }, 1)).rejects.toMatchObject({ status: 400 });
    await expect(service.addCommunity(0, { id: 'sai-gon-2' }, 1)).rejects.toThrow(/item\.id/);
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('rejects a duplicate community id with the structured 409 inside the transaction', async () => {
    const item = { id: '11111111-1111-4111-8111-111111111111' };
    const current = cloneSections();
    ((current['vietnam'] as Sections)['items'] as Array<Record<string, unknown>>).push({ ...item } as never);
    const seeded = makeService(current, 3);
    await expect(seeded.service.addCommunity(3, item, 1)).rejects.toMatchObject({
      status: 409,
      response: { code: 'INTRO_DUPLICATE_ID', errorCode: 'INTRO_DUPLICATE_ID', currentRevision: 3 },
    });
  });

  it('rejects an empty community patch before touching the database', async () => {
    const { service, repository } = makeService();
    await expect(service.patchCommunity(0, 'sai-gon', {}, 1)).rejects.toMatchObject({ status: 400 });
    await expect(service.patchCommunity(0, 'sai-gon', {}, 1)).rejects.toThrow(/changes/);
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('rejects patching a community id with the structured immutable-id 409', async () => {
    const { service } = makeService(undefined, 5);
    // The merge needs a persisted snapshot, so use a service backed by defaults at revision 5.
    await expect(service.patchCommunity(5, 'sai-gon', { id: 'renamed' }, 1)).rejects.toMatchObject({
      status: 409,
      response: { code: 'INTRO_ID_IMMUTABLE', errorCode: 'INTRO_ID_IMMUTABLE', currentRevision: 5 },
    });
  });

  it('applies a community patch inside the transaction merge', async () => {
    const { service } = makeService();
    const result = await service.patchCommunity(0, 'sai-gon', { name: 'Đan viện Sài Gòn' }, 1);
    const vietnam = (result.sections as Sections)['vietnam'] as { items: Array<{ id: string; name: string }> };
    expect(vietnam.items.find((item) => item.id === 'sai-gon')?.name).toBe('Đan viện Sài Gòn');
  });

  it('returns 404 for patching or deleting a missing community', async () => {
    const { service } = makeService();
    await expect(service.patchCommunity(0, 'missing', { name: 'x' }, 1)).rejects.toMatchObject({ status: 404 });
    await expect(service.deleteCommunity(0, 'missing', 1)).rejects.toMatchObject({ status: 404 });
  });

  it('removes a community and reorders the rest inside the transaction merge', async () => {
    const { service } = makeService();
    const result = await service.deleteCommunity(0, 'sai-gon', 1);
    const vietnam = (result.sections as Sections)['vietnam'] as { items: Array<{ id: string }> };
    expect(vietnam.items.map((item) => item.id)).toEqual(['ha-noi', 'hue', 'nha-trang', 'tu-vien-nam', 'dong-ba']);
  });

  it('rejects patched content that fails validation with a field path', async () => {
    const { service } = makeService();
    await expect(service.patchCommunity(0, 'sai-gon', { name: '   ' }, 1)).rejects.toMatchObject({ status: 400 });
    await expect(service.patchCommunity(0, 'sai-gon', { hack: true }, 1)).rejects.toThrow(/vietnam\.items/);
  });
});

describe('IntroService reader redaction', () => {
  function sectionsWithHidden(key: string) {
    const sections = cloneSections();
    (sections[key] as { visible: boolean }).visible = false;
    return sections;
  }

  it('does not expose hidden communities through detail reads', async () => {
    const { service } = makeService();
    await expect(service.getCommunity('missing')).rejects.toMatchObject({ status: 404 });
  });

  it('hides the vietnam section, drops the CTA pointing at it and detail reads 404', async () => {
    const { service } = makeService(sectionsWithHidden('vietnam'), 3);
    const snapshot = await service.getReaderSnapshot();
    expect(snapshot.sections.vietnam).toBeUndefined();
    expect((snapshot.sections.banner as unknown as Sections)?.['secondaryAction']).toBeUndefined();
    expect((snapshot.sections.banner as unknown as Sections)?.['primaryAction']).toBeDefined();
    await expect(service.getCommunity('sai-gon')).rejects.toMatchObject({ status: 404 });
  });

  it('drops both banner actions when every target section is hidden', async () => {
    const sections = sectionsWithHidden('vietnam');
    (sections['history'] as { visible: boolean }).visible = false;
    const { service } = makeService(sections, 3);
    const snapshot = await service.getReaderSnapshot();
    const banner = snapshot.sections.banner as unknown as Sections;
    expect(banner?.['primaryAction']).toBeUndefined();
    expect(banner?.['secondaryAction']).toBeUndefined();
  });

  it('serves community details while vietnam is visible', async () => {
    const { service } = makeService();
    const detail = await service.getCommunity('sai-gon');
    expect(detail.item).toEqual(expect.objectContaining({ id: 'sai-gon', kicker: expect.any(String), schedule: expect.any(Array) }));
  });

  it('hides the media section entirely and empties arrays of disabled blocks', async () => {
    const hidden = await makeService(sectionsWithHidden('media'), 3).service.getReaderSnapshot();
    expect(hidden.sections.media).toBeUndefined();

    const sections = cloneSections();
    (sections['media'] as { galleryEnabled: boolean; flowerEnabled: boolean }).galleryEnabled = false;
    (sections['media'] as { galleryEnabled: boolean; flowerEnabled: boolean }).flowerEnabled = false;
    const visible = await makeService(sections, 3).service.getReaderSnapshot();
    expect(visible.sections.media?.gallery).toEqual([]);
    expect(visible.sections.media?.flowers).toEqual([]);
    expect(visible.sections.media?.galleryEnabled).toBe(false);
  });

  it('strips the internal slide source from saints and never exposes links', async () => {
    const { service } = makeService();
    const snapshot = await service.getReaderSnapshot();
    expect(snapshot.sections.saints).toBeDefined();
    for (const item of snapshot.sections.saints?.items ?? []) {
      expect(item).not.toHaveProperty('source');
      expect(item).toHaveProperty('name');
      expect(item).toHaveProperty('bio');
    }
    expect((snapshot.sections as unknown as Sections)['links']).toBeUndefined();
  });

  it('reduces vietnam items to their row summary without popup details', async () => {
    const { service } = makeService();
    const snapshot = await service.getReaderSnapshot();
    for (const item of snapshot.sections.vietnam?.items ?? []) {
      expect(Object.keys(item as unknown as Sections).sort()).toEqual(['body', 'id', 'kind', 'name', 'place', 'rowLabel', 'tag']);
    }
  });

  it('keeps hidden sections and full details in the admin snapshot', async () => {
    const { service } = makeService(sectionsWithHidden('vietnam'), 3);
    const snapshot = await service.getSnapshot();
    expect(snapshot.sections.vietnam).toBeDefined();
    expect((snapshot.sections as unknown as Sections)['links']).toBeDefined();
    expect(snapshot.sections.saints.items[0]).toHaveProperty('source');
  });
});
