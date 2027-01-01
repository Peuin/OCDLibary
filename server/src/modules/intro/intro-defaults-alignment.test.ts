import { describe, expect, it } from 'vitest';
import { INTRO_COMMUNITY_DEFAULT_IMAGES, INTRO_DEFAULT_SECTIONS } from '@bookorbit/types';
import {
  INTRO_DEFAULT_MEDIA_REFS,
  INTRO_MEDIA_ID_CLOISTER,
  INTRO_MEDIA_ID_MOUNT_CARMEL,
  INTRO_MEDIA_ID_SAINTS_GROUP,
} from './media/intro-media-manifest';

/**
 * Pins the four default-data contracts of stitch-intro-source.html and proves the embedded
 * image references stay in sync with the media manifest Anvil registers at bootstrap.
 */
describe('intro defaults alignment with the source HTML and media manifest', () => {
  it('titles section five without a numeric prefix and labels it per the source HTML', () => {
    expect(INTRO_DEFAULT_SECTIONS.media.title).toBe('Một số hình ảnh đan viện');
    expect(INTRO_DEFAULT_SECTIONS.media.subtitle).toBe('Thư viện của Dòng');
  });

  it('carries the exact plinth footnotes of the three spirituality pillars', () => {
    expect(INTRO_DEFAULT_SECTIONS.spirituality.pillars.map((pillar) => pillar.footnote)).toEqual([
      'Trụ cột I • Đời sống Nội tâm',
      'Trụ cột II • Tự do Tin Mừng',
      'Trụ cột III • Hiệp thông Tông đồ',
    ]);
  });

  it('carries the exact short names of the four featured saints', () => {
    const featured = INTRO_DEFAULT_SECTIONS.saints.items.filter((item) => item.featured);
    expect(featured.map((item) => [item.id, item.shortName])).toEqual([
      ['teresa-avila', 'Têrêsa Ávila'],
      ['gioan-thanh-gia', 'Tiến sĩ Thần bí'],
      ['teresa-hai-dong', 'Lisieux'],
      ['edith-stein', 'Edith Stein'],
    ]);
    expect(INTRO_DEFAULT_SECTIONS.saints.items.filter((item) => !item.featured).every((item) => item.shortName === null)).toBe(true);
  });

  it('carries the exact row label, tag, place and popup subtitle of all six communities', () => {
    const rows = INTRO_DEFAULT_SECTIONS.vietnam.items.map((item) => [item.id, item.rowLabel, item.tag, item.place, item.body]);
    expect(rows).toEqual([
      [
        'sai-gon',
        '1861',
        'Đan viện Nữ',
        'TP. Hồ Chí Minh',
        'Đan viện Cát Minh đầu tiên tại Việt Nam và vùng Viễn Đông, do các nữ tu từ Lisieux (Pháp) sáng lập.',
      ],
      ['ha-noi', '1895', 'Đan viện Nữ', 'TP. Hà Nội', 'Chiếc nôi đời sống chiêm niệm miền Bắc, bền bỉ gìn giữ nhịp sống cầu nguyện nội vi.'],
      [
        'hue',
        '1909',
        'Đan viện Nữ',
        'Thừa Thiên Huế',
        'Tọa lạc trên đồi Kim Long thanh tịnh bên dòng sông Hương, nơi ươm mầm nhiều ơn gọi miền Trung.',
      ],
      ['nha-trang', '1966', 'Đan viện Nữ', 'Khánh Hòa', 'Cộng đoàn chiêm niệm vùng duyên hải Nam Trung Bộ, cầu nguyện cho ơn gọi và truyền giáo.'],
      [
        'tu-vien-nam',
        '2002',
        'Tu viện Nam',
        'TP. Hồ Chí Minh & Đà Lạt',
        'Các tu sĩ nam phục vụ mục vụ linh hướng, giảng tĩnh tâm, nghiên cứu và biên dịch văn chương các Thánh.',
      ],
      [
        'dong-ba',
        'OCDS',
        'Giáo dân',
        'Sài Gòn, Hà Nội, Huế',
        'Các tín hữu giáo dân cam kết sống linh đạo chiêm niệm và tinh thần huynh đệ ngay giữa đời thường.',
      ],
    ]);
  });

  it('carries the exact popup facts of the source HTML script for every community', () => {
    const byId = Object.fromEntries(INTRO_DEFAULT_SECTIONS.vietnam.items.map((item) => [item.id, item]));
    expect(byId['sai-gon']).toEqual(
      expect.objectContaining({
        kicker: 'Đan viện Nữ Cát Minh Chân Trần • 1861',
        founded: '09/10/1861',
        patron: 'Đức Mẹ Núi Cát Minh',
        diocese: 'TGP TP. Hồ Chí Minh',
        address: '111 Tôn Đức Thắng, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
        contact: 'Đón tiếp xin lễ, cầu nguyện và tìm hiểu ơn gọi theo giờ tiếp khách.',
      }),
    );
    expect(byId['sai-gon']?.schedule).toEqual([
      { label: 'Thánh lễ ngày thường', value: '06:00' },
      { label: 'Thánh lễ Chúa Nhật', value: '06:30' },
      { label: 'Kinh Chiều & Chầu Thánh Thể', value: '17:00' },
    ]);
    expect(byId['ha-noi']).toEqual(expect.objectContaining({ kicker: 'Đan viện Nữ Cát Minh Chân Trần • 1895', founded: '1895' }));
    expect(byId['hue']).toEqual(expect.objectContaining({ kicker: 'Đan viện Nữ Cát Minh Chân Trần • 1909', founded: '1909' }));
    expect(byId['nha-trang']).toEqual(expect.objectContaining({ kicker: 'Đan viện Nữ Cát Minh Chân Trần • 1966', founded: '1966' }));
    expect(byId['tu-vien-nam']).toEqual(expect.objectContaining({ kicker: 'Tu viện Nam Cát Minh Chân Trần (OCD) • 2002', founded: '2002' }));
    expect(byId['dong-ba']).toEqual(
      expect.objectContaining({
        kicker: 'Dòng Ba Cát Minh Tại Thế (OCDS) • Giáo dân',
        founded: 'OCDS',
        schedule: [
          { label: 'Tâm nguyện cá nhân', value: '30 phút/ngày' },
          { label: 'Kinh Sáng & Kinh Chiều', value: 'Hằng ngày' },
          { label: 'Sinh hoạt cộng đoàn', value: 'Tháng 1 lần' },
        ],
      }),
    );
  });

  it('references the banner and popup heroes through the fixed manifest ids', () => {
    expect(INTRO_DEFAULT_SECTIONS.banner.image).toEqual({
      id: INTRO_MEDIA_ID_MOUNT_CARMEL,
      alt: 'Tu viện Cát Minh trên sườn Núi Cát Minh lúc bình minh',
    });
    expect(INTRO_COMMUNITY_DEFAULT_IMAGES).toEqual({
      'sai-gon': INTRO_MEDIA_ID_CLOISTER,
      'ha-noi': INTRO_MEDIA_ID_MOUNT_CARMEL,
      hue: INTRO_MEDIA_ID_CLOISTER,
      'nha-trang': INTRO_MEDIA_ID_MOUNT_CARMEL,
      'tu-vien-nam': INTRO_MEDIA_ID_SAINTS_GROUP,
      'dong-ba': INTRO_MEDIA_ID_SAINTS_GROUP,
    });
    for (const item of INTRO_DEFAULT_SECTIONS.vietnam.items) {
      expect(item.image).toEqual({ id: INTRO_COMMUNITY_DEFAULT_IMAGES[item.id], alt: 'Hình ảnh cộng đoàn Cát Minh' });
    }
    expect(INTRO_DEFAULT_SECTIONS.media.gallery.map((item) => item.image.id)).toEqual([
      INTRO_MEDIA_ID_CLOISTER,
      INTRO_MEDIA_ID_SAINTS_GROUP,
      INTRO_MEDIA_ID_MOUNT_CARMEL,
    ]);
  });

  it('mirrors every embedded default reference in the manifest default ref table', () => {
    const refFor = (section: string, slot: string) => INTRO_DEFAULT_MEDIA_REFS.find((ref) => ref.section === section && ref.slot === slot);
    expect(refFor('banner', 'cover')?.mediaId).toBe(INTRO_DEFAULT_SECTIONS.banner.image?.id);
    for (const item of INTRO_DEFAULT_SECTIONS.vietnam.items) {
      expect(refFor('vietnam', item.id)?.mediaId).toBe(item.image?.id);
    }
    for (const figure of INTRO_DEFAULT_SECTIONS.media.gallery) {
      expect(refFor('media', figure.id)?.mediaId).toBe(figure.image.id);
    }
  });
});
