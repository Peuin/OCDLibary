import { describe, expect, it } from 'vitest';
import {
  INTRO_DEFAULT_SECTIONS,
  INTRO_HISTORY,
  INTRO_SPIRITUALITY,
  INTRO_VIETNAM,
  CARMEL_SAINTS,
  validateIntroFlowers,
  validateIntroGallery,
} from '@bookorbit/types';

describe('intro defaults and media validation', () => {
  it('preserves the existing content and adds source HTML communities, figures, and flowers', () => {
    expect(INTRO_DEFAULT_SECTIONS.history.periods).toHaveLength(INTRO_HISTORY.periods.length);
    expect(INTRO_DEFAULT_SECTIONS.spirituality.pillars).toHaveLength(INTRO_SPIRITUALITY.pillars.length);
    expect(INTRO_DEFAULT_SECTIONS.vietnam.items.map(({ id }) => id)).toEqual(INTRO_VIETNAM.communities.map(({ id }) => id));
    expect(INTRO_DEFAULT_SECTIONS.vietnam.items.map(({ history }) => history)).toEqual(
      expect.arrayContaining([expect.stringContaining('Ngày 09/10/1861')]),
    );
    expect(INTRO_DEFAULT_SECTIONS.vietnam.items[5]?.schedule[0]?.value).toBe('30 phút/ngày');
    expect(INTRO_DEFAULT_SECTIONS.saints.items).toHaveLength(CARMEL_SAINTS.length);
    expect(INTRO_DEFAULT_SECTIONS.media.gallery.map((item) => item.figcaption)).toEqual([
      'Nguyện đường tĩnh lặng — Không gian cầu nguyện chiêm niệm hằng ngày của cộng đoàn',
      'Chư Thánh gia đình Cát Minh',
      'Khu nội vi Núi Cát Minh',
    ]);
    expect(INTRO_DEFAULT_SECTIONS.media.flowers.map(({ num }) => num)).toEqual([
      'Hoa thiêng #01',
      'Hoa thiêng #02',
      'Hoa thiêng #03',
      'Hoa thiêng #04',
    ]);
  });

  it('rejects invalid gallery references, empty enabled galleries, duplicate IDs, and impossible feast days', () => {
    expect(validateIntroGallery([], true).valid).toBe(false);
    const item = { id: 'same', image: { id: '1', alt: 'A' }, figcaption: '' };
    expect(validateIntroGallery([item, item], true).valid).toBe(false);
    expect(validateIntroFlowers([{ id: 'a', saint: 'Saint', quote: 'Quote', years: null, feast: '31/02', num: null }], true).valid).toBe(false);
  });
});
