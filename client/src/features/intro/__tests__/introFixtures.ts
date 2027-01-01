/**
 * Reader fixtures copied by hand from stitch-intro-source.html (no script run, no innerHTML):
 * banner 406-454, history 456-542, pillars 544-588, communities 590-690 and 929-1036,
 * saints 692-770, gallery 773-794, flowers 1078-1103.
 */
import type { HoaThienLienImage } from '@bookorbit/types'
import type { IntroCommunityResponse, IntroPageCommunity, IntroReadSnapshot } from '../api/introTypes'

const COMMUNITY_ROWS = [
  { id: 'sai-gon', kind: 'nu', rowLabel: '1861', name: 'Đan viện Cát Minh Sài Gòn', tag: 'Đan viện Nữ', place: 'TP. Hồ Chí Minh' },
  { id: 'ha-noi', kind: 'nu', rowLabel: '1895', name: 'Đan viện Cát Minh Hà Nội', tag: 'Đan viện Nữ', place: 'TP. Hà Nội' },
  { id: 'hue', kind: 'nu', rowLabel: '1909', name: 'Đan viện Cát Minh Huế', tag: 'Đan viện Nữ', place: 'Thừa Thiên Huế' },
  { id: 'nha-trang', kind: 'nu', rowLabel: '1966', name: 'Đan viện Cát Minh Nha Trang', tag: 'Đan viện Nữ', place: 'Khánh Hòa' },
  { id: 'tu-vien-nam', kind: 'nam', rowLabel: '2002', name: 'Tỉnh Dòng / Tu viện Nam OCD', tag: 'Tu viện Nam', place: 'TP. Hồ Chí Minh & Đà Lạt' },
  { id: 'dong-ba', kind: 'dong-ba', rowLabel: 'OCDS', name: 'Dòng Ba Cát Minh Tại Thế', tag: 'Giáo dân', place: 'Sài Gòn, Hà Nội, Huế' },
] as const

export function readerSnapshot(revision = 0): IntroReadSnapshot {
  return {
    revision,
    sections: {
      banner: {
        visible: true,
        pageTitle: 'Giới thiệu Dòng Cát Minh Chân Trần (OCD)',
        badge: 'Ordo Carmelitarum Discalceatorum (OCD) • Stella Maris',
        title: 'Dòng Anh Em Rất Thánh Đức Trinh Nữ Maria Núi Cát Minh Chân Trần',
        quote: '“Lòng nhiệt thành đối với Chúa, Thiên Chúa các đạo binh, thiêu đốt tôi.”',
        quoteSource: '1 V 19,10',
        summary: 'Gia đình đan tu chiêm niệm gắn liền với linh đạo cầu nguyện nội tâm và tình huynh đệ Tin Mừng.',
        image: { id: '00000000-0000-4000-8000-0000000000aa', alt: 'Tu viện Cát Minh trên sườn Núi Cát Minh lúc bình minh' },
        primaryAction: { label: 'Khám phá lịch sử 800 năm', target: 'lich-su' },
        secondaryAction: { label: 'Hiện diện tại Việt Nam', target: 'viet-nam' },
        milestones: [
          { id: 'milestone-1', year: '~1155', text: 'Khởi nguồn các ẩn sĩ trên Núi Cát Minh', icon: 'mountain' },
          { id: 'milestone-2', year: '1562', text: 'Thánh Têrêsa khởi xướng cải tổ tại Ávila', icon: 'book' },
          { id: 'milestone-3', year: '1861', text: 'Đan viện Cát Minh đầu tiên tại Sài Gòn', icon: 'church' },
        ],
      },
      history: {
        visible: true,
        title: 'Tóm lược Lịch sử Dòng Cát Minh Chân Trần',
        subtitle: 'Bốn chặng đường hình thành và canh tân từ Đất Thánh đến toàn cầu',
        action: { label: 'Đọc Hiến pháp & Luật Dòng', url: 'https://example.org/hien-phap' },
        periods: [
          {
            id: 'period-1',
            period: '1155 – 1209',
            title: 'Khởi nguồn Núi Cát Minh',
            body: 'Các ẩn sĩ quy tụ bên suối Êlia.',
            footnote: 'Luật Sống Cát Minh (Formula Vitae)',
            icon: 'mountain',
          },
          {
            id: 'period-2',
            period: '1247 – 1251',
            title: 'Sang Âu châu & Cổ áo',
            body: 'Các tu sĩ chuyển sang châu Âu.',
            footnote: 'Dấu chỉ tình mẫu tử Maria',
            icon: 'sailboat',
          },
          {
            id: 'period-3',
            period: '1562 – 1568',
            title: 'Cải tổ Chân Trần (OCD)',
            body: 'Thánh Têrêsa Ávila lập đan viện Thánh Giuse.',
            footnote: 'Hai vị Tổ phụ Cải tổ',
            icon: 'flame',
          },
          {
            id: 'period-4',
            period: 'Thế kỷ XIX – XXI',
            title: 'Lan tỏa toàn cầu',
            body: 'Dòng phát triển ba nhánh.',
            footnote: 'Gia đình Cát Minh hoàn vũ',
            icon: 'globe',
          },
        ],
      },
      spirituality: {
        visible: true,
        title: 'Đặc sủng & Ba trụ cột Linh đạo',
        subtitle: 'Sống trước tôn nhan Thiên Chúa hằng sống qua cầu nguyện, thanh bần và tình huynh đệ',
        pillars: [
          {
            id: 'pillar-1',
            title: 'Cầu nguyện Chiêm niệm',
            body: 'Cầu nguyện là cuộc đối thoại thân tình.',
            footnote: 'Trụ cột I • Đời sống Nội tâm',
            icon: 'prayer',
          },
          {
            id: 'pillar-2',
            title: 'Thanh bần & Khổ chế',
            body: 'Danh xưng Chân Trần biểu trưng cho sự từ bỏ.',
            footnote: 'Trụ cột II • Tự do Tin Mừng',
            icon: 'poverty',
          },
          {
            id: 'pillar-3',
            title: 'Huynh đệ & Sứ vụ Giáo hội',
            body: 'Các cộng đoàn nhỏ sống tình gia đình.',
            footnote: 'Trụ cột III • Hiệp thông Tông đồ',
            icon: 'community',
          },
        ],
      },
      vietnam: {
        visible: true,
        title: 'Dòng Cát Minh Chân Trần tại Việt Nam',
        subtitle: 'Các đan viện nữ, tu viện nam và cộng đoàn Dòng Ba Tại Thế (OCDS)',
        items: COMMUNITY_ROWS.map((row) => ({ ...row, body: `Tóm tắt ${row.name}` })),
      },
      saints: {
        visible: true,
        title: 'Các Thánh Dòng Cát Minh tiêu biểu',
        subtitle: 'Những vị Thánh cải tổ và Tiến sĩ Hội Thánh thắp sáng gia sản chiêm niệm',
        items: [
          saint('teresa-avila', 'Thánh Têrêsa Chúa Giêsu', 'Têrêsa Ávila', '1515–1582', '15/10', 'Mẹ Cải tổ Cát Minh Chân Trần', true),
          saint('gioan-thanh-gia', 'Thánh Gioan Thánh Giá', 'Tiến sĩ Thần bí', '1542–1591', '14/12', 'Tổ phụ Cải tổ', true),
          saint('teresa-lisieux', 'Thánh Têrêsa Hài Đồng Giêsu', 'Lisieux', '1873–1897', '01/10', 'Con đường nhỏ & Tình yêu thơ ấu', true),
          saint('edith-stein', 'Thánh Bênêdicta Thánh Giá', 'Edith Stein', '1891–1942', '09/08', 'Triết gia & Tử đạo', true),
          saint('elisabeth', 'Thánh Elisabeth Chúa Ba Ngôi', null, null, null, 'Thần bí Ba Ngôi', false),
          {
            ...saint('marie-eugene', 'Chân Phước Marie-Eugène Hài Đồng Giêsu', null, '1894–1967', '4/2', 'Sáng lập Notre-Dame de Vie', false),
            rank: 'chan-phuoc',
          },
        ],
      },
      media: {
        visible: true,
        title: 'Một số hình ảnh đan viện',
        subtitle: 'Thư viện của Dòng',
        galleryEnabled: true,
        flowerEnabled: true,
        gallery: [
          {
            id: 'figure-1',
            image: { id: '00000000-0000-4000-8000-000000000001', alt: 'Nguyện đường tĩnh lặng Cát Minh' },
            figcaption: 'Nguyện đường tĩnh lặng — Không gian cầu nguyện chiêm niệm hằng ngày của cộng đoàn',
          },
          {
            id: 'figure-2',
            image: { id: '00000000-0000-4000-8000-000000000002', alt: 'Bức họa Chư Thánh gia đình Cát Minh' },
            figcaption: 'Chư Thánh gia đình Cát Minh',
          },
          {
            id: 'figure-3',
            image: { id: '00000000-0000-4000-8000-000000000003', alt: 'Tu viện cổ kính trên Núi Cát Minh' },
            figcaption: 'Khu nội vi Núi Cát Minh',
          },
        ],
        flowerTitle: 'Hoa thiêng liêng',
        flowerKicker: 'Suy niệm mỗi ngày',
        flowers: [
          {
            id: 'flower-1',
            saint: 'Chân Phước Marie-Eugène Hài Đồng Giêsu',
            quote:
              '“Mẹ Maria canh thức trong đêm tối, vì Mẹ là ngôi sao chiếu sáng giữa những đêm đen mịt mù nhất... Mẹ không là gì khác ngoài một người Mẹ, hoàn toàn là Mẹ.”',
            years: '1894–1967',
            feast: '4/2',
            num: 'Hoa thiêng #01',
          },
          {
            id: 'flower-2',
            saint: 'Thánh Têrêsa Chúa Giêsu (Ávila)',
            quote:
              '“Chớ gì đừng có gì làm bạn xao xuyến, đừng có gì làm bạn kinh hãi. Mọi sự đều qua đi, chỉ một mình Thiên Chúa chẳng hề thay đổi.”',
            years: '1515–1582',
            feast: '15/10',
            num: 'Hoa thiêng #02',
          },
          {
            id: 'flower-3',
            saint: 'Thánh Gioan Thánh Giá',
            quote: '“Vào buổi chiều cuộc đời, chúng ta sẽ bị xét xử về tình yêu.”',
            years: '1542–1591',
            feast: '14/12',
            num: 'Hoa thiêng #03',
          },
          {
            id: 'flower-4',
            saint: 'Thánh Têrêsa Hài Đồng Giêsu',
            quote: '“Ơn gọi của con là Tình Yêu! Trong trái tim Hội Thánh, Mẹ của con, con sẽ là Tình Yêu.”',
            years: '1873–1897',
            feast: '01/10',
            num: 'Hoa thiêng #04',
          },
        ],
      },
    },
  }
}

function saint(id: string, name: string, shortName: string | null, years: string | null, feast: string | null, role: string, featured: boolean) {
  return { id, name, shortName, rank: 'thanh' as const, years, feast, role, bio: `Tiểu sử ${name}`, featured, image: null }
}

const DETAILS: Record<string, Partial<IntroPageCommunity>> = {
  'sai-gon': {
    kicker: 'Đan viện Nữ Cát Minh Chân Trần • 1861',
    founded: '09/10/1861',
    patron: 'Đức Mẹ Núi Cát Minh',
    diocese: 'TGP TP. Hồ Chí Minh',
    history: 'Ngày 09/10/1861, bốn nữ tu từ Đan viện Lisieux (Pháp) đến Sài Gòn.',
    schedule: [
      { label: 'Thánh lễ ngày thường', value: '06:00' },
      { label: 'Thánh lễ Chúa Nhật', value: '06:30' },
      { label: 'Kinh Chiều & Chầu Thánh Thể', value: '17:00' },
    ],
    address: '111 Tôn Đức Thắng, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
    contact: 'Đón tiếp xin lễ, cầu nguyện và tìm hiểu ơn gọi theo giờ tiếp khách.',
    image: { id: '00000000-0000-4000-8000-0000000000bb', alt: 'Hình ảnh cộng đoàn Cát Minh' },
  },
  'ha-noi': {
    kicker: 'Đan viện Nữ Cát Minh Chân Trần • 1895',
    founded: '1895',
    patron: 'Thánh Giuse & Đức Mẹ Cát Minh',
    diocese: null,
    history: null,
    schedule: [],
    address: '72 Nguyễn Thái Học, Quận Ba Đình, TP. Hà Nội',
    contact: null,
    image: null,
  },
  'dong-ba': {
    kicker: 'Dòng Ba Cát Minh Tại Thế (OCDS) • Giáo dân',
    founded: 'OCDS',
    patron: 'Thánh Têrêsa Ávila',
    diocese: 'Toàn quốc',
    history: 'Thành phần chính thức của gia đình Cát Minh Chân Trần dành cho giáo dân.',
    schedule: [
      { label: 'Tâm nguyện cá nhân', value: '30 phút/ngày' },
      { label: 'Kinh Sáng & Kinh Chiều', value: 'Hằng ngày' },
      { label: 'Sinh hoạt cộng đoàn', value: 'Tháng 1 lần' },
    ],
    address: 'Các cộng đoàn địa phương tại Sài Gòn, Hà Nội, Huế, Đà Lạt',
    contact: 'Mọi tín hữu khao khát đời sống cầu nguyện đều có thể liên hệ tìm hiểu.',
    image: null,
  },
}

export function communityResponse(id: string, revision = 0): IntroCommunityResponse {
  const row = readerSnapshot(revision).sections.vietnam?.items.find((item) => item.id === id)
  if (!row) throw new Error(`Unknown community ${id}`)
  return {
    revision,
    item: {
      ...row,
      kicker: '',
      image: null,
      founded: null,
      patron: null,
      diocese: null,
      history: null,
      schedule: [],
      address: null,
      contact: null,
      ...DETAILS[id],
    },
  }
}

/** A picture of Settings → Hình ảnh as `GET /api/v1/hoa-thien-lien?folder=hinh-anh` returns it. */
export function galleryImage(id: number, title: string, description = '', originalFileName = `anh-${id}.webp`): HoaThienLienImage {
  return {
    id,
    title,
    description,
    date: null,
    fileUrl: `/api/v1/hoa-thien-lien/${id}/file`,
    thumbnailUrl: `/api/v1/hoa-thien-lien/${id}/thumbnail`,
    originalFileName,
    format: 'webp',
    width: 1600,
    height: 1000,
    fileSize: 120_000,
    createdAt: '2026-12-30T00:00:00.000Z',
  }
}

/** The three figures of the mockup (lines 773-794), newest first like the settings grid. */
export function galleryLibrary(): HoaThienLienImage[] {
  return [galleryImage(13, 'Nhà nguyện Đan viện Cát Minh'), galleryImage(12, '', 'Chư Thánh gia đình Cát Minh'), galleryImage(11, 'Núi Cát Minh')]
}
