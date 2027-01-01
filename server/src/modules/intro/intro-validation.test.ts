import { describe, expect, it } from 'vitest';
import { INTRO_DEFAULT_SECTIONS, validateIntroSections } from '@bookorbit/types';

type Sections = Record<string, unknown>;

function valid(): Sections {
  return structuredClone(INTRO_DEFAULT_SECTIONS) as unknown as Sections;
}

function paths(sections: unknown): string[] {
  return validateIntroSections(sections).map((issue) => issue.path);
}

function expectInvalid(sections: unknown, path: string) {
  expect(paths(sections)).toContain(path);
}

describe('validateIntroSections structure', () => {
  it('accepts the shipped defaults without any issue', () => {
    expect(validateIntroSections(valid())).toEqual([]);
  });

  it('rejects non-object roots, unknown sections and missing sections', () => {
    expectInvalid(null, 'sections');
    expectInvalid([], 'sections');
    const extra = valid();
    extra['extra'] = {};
    expectInvalid(extra, 'extra');
    const missing = valid();
    delete missing['media'];
    expectInvalid(missing, 'media');
  });

  it('rejects when every section is hidden', () => {
    const sections = valid();
    for (const key of Object.keys(sections)) (sections[key] as Sections)['visible'] = false;
    expectInvalid(sections, 'sections');
  });

  it('does not coerce visible or flags from strings or numbers', () => {
    const sections = valid();
    (sections['banner'] as Sections)['visible'] = 'true';
    expectInvalid(sections, 'banner.visible');
    const flags = valid();
    (flags['media'] as Sections)['galleryEnabled'] = 'false';
    expectInvalid(flags, 'media.galleryEnabled');
    const numeric = valid();
    (numeric['media'] as Sections)['flowerEnabled'] = 1;
    expectInvalid(numeric, 'media.flowerEnabled');
  });
});

describe('validateIntroSections banner', () => {
  it('rejects blank required strings and overlong content with the exact path', () => {
    const sections = valid();
    (sections['history'] as Sections)['title'] = '';
    expectInvalid(sections, 'history.title');
    const blank = valid();
    (blank['banner'] as Sections)['badge'] = '   ';
    expectInvalid(blank, 'banner.badge');
    const long = valid();
    (long['banner'] as Sections)['summary'] = 'x'.repeat(2001);
    expectInvalid(long, 'banner.summary');
  });

  it('rejects extra properties inside nested objects such as banner.image', () => {
    const sections = valid();
    ((sections['banner'] as Sections)['image'] as Sections)['hack'] = true;
    expectInvalid(sections, 'banner.image.hack');
    const action = valid();
    ((action['banner'] as Sections)['primaryAction'] as Sections)['extra'] = 1;
    expectInvalid(action, 'banner.primaryAction.extra');
    const milestone = valid();
    ((milestone['banner'] as Sections)['milestones'] as Array<Sections>)[0]!['extra'] = 'x';
    expectInvalid(milestone, 'banner.milestones.0.extra');
  });

  it('rejects action targets outside the five anchors', () => {
    const sections = valid();
    ((sections['banner'] as Sections)['primaryAction'] as Sections)['target'] = 'khong-ton-tai';
    expectInvalid(sections, 'banner.primaryAction.target');
    const legacy = valid();
    ((legacy['banner'] as Sections)['secondaryAction'] as Sections)['target'] = 'cac-thanh';
    expectInvalid(legacy, 'banner.secondaryAction.target');
  });

  it('rejects unknown milestone icons and duplicate milestone ids', () => {
    const sections = valid();
    ((sections['banner'] as Sections)['milestones'] as Array<Sections>)[0]!['icon'] = 'rocket';
    expectInvalid(sections, 'banner.milestones.0.icon');
    const dup = valid();
    const milestones = (dup['banner'] as Sections)['milestones'] as Array<Sections>;
    milestones[1]!['id'] = milestones[0]!['id'];
    expectInvalid(dup, 'banner.milestones.1.id');
  });

  it('rejects non-v4 image ids and blank alts', () => {
    const sections = valid();
    ((sections['banner'] as Sections)['image'] as Sections)['id'] = '00000000-0000-0000-0000-000000000001';
    expectInvalid(sections, 'banner.image.id');
    const alt = valid();
    ((alt['banner'] as Sections)['image'] as Sections)['alt'] = ' ';
    expectInvalid(alt, 'banner.image.alt');
    const notUuid = valid();
    ((notUuid['banner'] as Sections)['image'] as Sections)['id'] = 'anh-bia';
    expectInvalid(notUuid, 'banner.image.id');
  });
});

describe('validateIntroSections urls', () => {
  function withLink(url: unknown) {
    const sections = valid();
    sections['links'] = { visible: true, items: [{ id: 'link-1', label: 'Liên kết', url }] };
    return sections;
  }

  it('rejects non-HTTPS urls, credentials, control characters and malformed values', () => {
    expectInvalid(withLink('http://example.com/x'), 'links.items.0.url');
    expectInvalid(withLink('https://user:pass@example.com'), 'links.items.0.url');
    expectInvalid(withLink('not a url'), 'links.items.0.url');
    expectInvalid(withLink('javascript:alert(1)'), 'links.items.0.url');
    expectInvalid(withLink(42), 'links.items.0.url');
  });

  it('accepts ordinary HTTPS links and validates history action urls', () => {
    expect(validateIntroSections(withLink('https://example.com/x?y=1'))).toEqual([]);
    const sections = valid();
    (sections['history'] as Sections)['action'] = { label: 'Hiến pháp', url: 'http://insecure.example.com' };
    expectInvalid(sections, 'history.action.url');
  });

  it('rejects visible links without items and extra link properties', () => {
    const sections = valid();
    sections['links'] = { visible: true, items: [] };
    expectInvalid(sections, 'links.items');
    const extra = valid();
    extra['links'] = { visible: false, items: [{ id: 'x', label: 'x', url: 'https://example.com', extra: 1 }] };
    expectInvalid(extra, 'links.items.0.extra');
  });
});

describe('validateIntroSections communities', () => {
  function mutateCommunity(index: number, key: string, value: unknown) {
    const sections = valid();
    (((sections['vietnam'] as Sections)['items'] as Array<Sections>)[index] as Sections)[key] = value;
    return sections;
  }

  it('rejects invalid kind, blank required fields and malformed ids', () => {
    expectInvalid(mutateCommunity(0, 'kind', 'khac'), 'vietnam.items.0.kind');
    expectInvalid(mutateCommunity(0, 'name', ''), 'vietnam.items.0.name');
    expectInvalid(mutateCommunity(0, 'body', '  '), 'vietnam.items.0.body');
    expectInvalid(mutateCommunity(0, 'rowLabel', ''), 'vietnam.items.0.rowLabel');
    expectInvalid(mutateCommunity(0, 'id', 'ID CO DAU'), 'vietnam.items.0.id');
  });

  it('allows empty strings only in tag and place', () => {
    const sections = mutateCommunity(0, 'tag', '');
    expect(validateIntroSections(mutateCommunityValid(sections, 0, 'place', ''))).toEqual([]);
    expectInvalid(mutateCommunity(0, 'kicker', ''), 'vietnam.items.0.kicker');
  });

  it('rejects duplicate community ids and overlong schedules', () => {
    const sections = valid();
    const items = (sections['vietnam'] as Sections)['items'] as Array<Sections>;
    items[1]!['id'] = items[0]!['id'];
    expectInvalid(sections, 'vietnam.items.1.id');
    const long = mutateCommunity(
      0,
      'schedule',
      Array.from({ length: 21 }, (_, index) => ({ label: `l${index}`, value: '06:00' })),
    );
    expectInvalid(long, 'vietnam.items.0.schedule');
  });

  it('rejects extra properties in schedule rows and communities', () => {
    const sections = valid();
    (((sections['vietnam'] as Sections)['items'] as Array<Sections>)[0]!['schedule'] as Array<Sections>)[0]!['extra'] = 1;
    expectInvalid(sections, 'vietnam.items.0.schedule.0.extra');
    expectInvalid(mutateCommunity(0, 'hack', true), 'vietnam.items.0.hack');
  });

  it('accepts null optional detail fields', () => {
    const sections = mutateCommunity(0, 'patron', null);
    expect(validateIntroSections(sections)).toEqual([]);
  });
});

function mutateCommunityValid(sections: Sections, index: number, key: string, value: unknown): Sections {
  (((sections['vietnam'] as Sections)['items'] as Array<Sections>)[index] as Sections)[key] = value;
  return sections;
}

describe('validateIntroSections saints', () => {
  function mutateSaint(index: number, key: string, value: unknown) {
    const sections = valid();
    (((sections['saints'] as Sections)['items'] as Array<Sections>)[index] as Sections)[key] = value;
    return sections;
  }

  it('rejects invalid rank, string booleans and blank required fields', () => {
    expectInvalid(mutateSaint(0, 'rank', 'thanh-that'), 'saints.items.0.rank');
    expectInvalid(mutateSaint(0, 'featured', 'false'), 'saints.items.0.featured');
    expectInvalid(mutateSaint(0, 'featured', 1), 'saints.items.0.featured');
    expectInvalid(mutateSaint(0, 'bio', ''), 'saints.items.0.bio');
    expectInvalid(mutateSaint(0, 'role', ' '), 'saints.items.0.role');
  });

  it('rejects impossible feast dates on saints and accepts real ones or null', () => {
    expectInvalid(mutateSaint(0, 'feast', '31/02'), 'saints.items.0.feast');
    expectInvalid(mutateSaint(0, 'feast', '30/02'), 'saints.items.0.feast');
    expectInvalid(mutateSaint(0, 'feast', '32/01'), 'saints.items.0.feast');
    expectInvalid(mutateSaint(0, 'feast', '15/10/2026'), 'saints.items.0.feast');
    expectInvalid(mutateSaint(0, 'feast', 'abcd'), 'saints.items.0.feast');
    for (const feast of ['29/2', '01/10', '1/1', '31/12', null]) {
      expect(validateIntroSections(mutateSaint(0, 'feast', feast)), `feast ${String(feast)} must be valid`).toEqual([]);
    }
  });

  it('rejects more than four featured saints', () => {
    const sections = valid();
    const items = (sections['saints'] as Sections)['items'] as Array<Sections>;
    const extra = structuredClone(items[0]!) as Sections;
    extra['id'] = 'thanh-thu-nam';
    extra['featured'] = true;
    items.push(extra);
    expect(items.filter((item) => item['featured'] === true).length).toBeGreaterThan(4);
    expectInvalid(sections, 'saints.items');
  });
});

describe('validateIntroSections media', () => {
  function mediaSections(mutate: (media: Sections) => void) {
    const sections = valid();
    mutate(sections['media'] as Sections);
    return sections;
  }

  it('rejects a visible media section with both blocks disabled', () => {
    expectInvalid(
      mediaSections((media) => {
        media['galleryEnabled'] = false;
        media['flowerEnabled'] = false;
      }),
      'media.visible',
    );
  });

  it('accepts an enabled gallery with zero figures since section five links the settings image library', () => {
    expect(
      validateIntroSections(
        mediaSections((media) => {
          media['gallery'] = [];
        }),
      ),
    ).toEqual([]);
  });

  it('still validates every figure when the gallery has entries', () => {
    const sections = mediaSections((media) => {
      (media['gallery'] as Array<Sections>)[0]!['id'] = 'INVALID ID';
    });
    expectInvalid(sections, 'media.gallery.0.id');
  });

  it('rejects an enabled flower block without items', () => {
    expectInvalid(
      mediaSections((media) => {
        media['flowers'] = [];
      }),
      'media.flowers',
    );
  });

  it('accepts hidden or partially disabled media with consistent content', () => {
    const hidden = mediaSections((media) => {
      media['visible'] = false;
      media['galleryEnabled'] = false;
      media['flowerEnabled'] = false;
    });
    expect(validateIntroSections(hidden)).toEqual([]);
  });

  it('rejects duplicate image ids inside the gallery', () => {
    const sections = mediaSections((media) => {
      const gallery = media['gallery'] as Array<Sections>;
      gallery[1]!['image'] = { ...(gallery[0]!['image'] as Sections) };
    });
    expectInvalid(sections, 'media.gallery.1.image.id');
  });

  it('rejects gallery figures without images and invalid figure ids', () => {
    expectInvalid(
      mediaSections((media) => {
        (media['gallery'] as Array<Sections>)[0]!['image'] = null;
      }),
      'media.gallery.0.image',
    );
    expectInvalid(
      mediaSections((media) => {
        (media['gallery'] as Array<Sections>)[0]!['id'] = 'Hình 1';
      }),
      'media.gallery.0.id',
    );
  });

  it('rejects impossible feast dates and accepts real ones', () => {
    for (const feast of ['31/02', '32/01', '15/13', '0/5', '29/13', '30/02', '31/04']) {
      expectInvalid(
        mediaSections((media) => {
          (media['flowers'] as Array<Sections>)[0]!['feast'] = feast;
        }),
        'media.flowers.0.feast',
      );
    }
    for (const feast of ['29/2', '01/10', '1/1', '31/12']) {
      expect(
        validateIntroSections(
          mediaSections((media) => {
            (media['flowers'] as Array<Sections>)[0]!['feast'] = feast;
          }),
        ),
      ).toEqual([]);
    }
  });

  it('rejects blank flower content and overlong quotes', () => {
    expectInvalid(
      mediaSections((media) => {
        (media['flowers'] as Array<Sections>)[0]!['quote'] = '';
      }),
      'media.flowers.0.quote',
    );
    expectInvalid(
      mediaSections((media) => {
        (media['flowers'] as Array<Sections>)[0]!['quote'] = 'x'.repeat(3001);
      }),
      'media.flowers.0.quote',
    );
    expectInvalid(
      mediaSections((media) => {
        media['flowerTitle'] = '';
      }),
      'media.flowerTitle',
    );
  });
});

describe('validateIntroSections text safety', () => {
  it('rejects HTML and javascript schemes in any string', () => {
    const sections = valid();
    (sections['banner'] as Sections)['summary'] = '<script>alert(1)</script>';
    expectInvalid(sections, 'banner.summary');
    const js = valid();
    js['links'] = { visible: true, items: [{ id: 'x', label: 'x', url: 'https://example.com' }] };
    ((js['links'] as Sections)['items'] as Array<Sections>)[0]!['label'] = '<b>bold</b>';
    expectInvalid(js, 'links.items.0.label');
  });
});
