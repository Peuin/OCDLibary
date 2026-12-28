/**
 * Saints and Blesseds of the Carmelite family, taken from the Order's "HTL Slides Export - WebP"
 * Drive folder (index: 02-design/gd1-30/htl-index.json, 349 slides).
 *
 * Only facts printed on the slides are used: name, years, feast day, birthplace and role. The slide
 * text was cut at 120 characters by the export, so a field the export cut off stays null instead of
 * being filled in from memory. `source` names the slide each entry was read from.
 */

export type SaintRank = 'thanh' | 'chan-phuoc'

export interface CarmelSaint {
  id: string
  name: string
  rank: SaintRank
  /** "1515–1582"; null when the slides give no years. */
  years: string | null
  /** "15/10"; null when the slides give no feast day. */
  feast: string | null
  /** Short role shown under the name on the featured cards. */
  role: string
  bio: string
  featured: boolean
  source: string
}

export const CARMEL_SAINTS: readonly CarmelSaint[] = [
  {
    id: 'teresa-avila',
    name: 'Thánh Têrêsa Chúa Giêsu (Têrêsa Ávila)',
    rank: 'thanh',
    years: '1515–1582',
    feast: '15/10',
    role: 'Mẹ Cải tổ Cát Minh Chân Trần',
    bio: 'Sinh tại Ávila, Tây Ban Nha. Ngài là nữ tu Cát Minh, khởi xướng cuộc cải tổ Chân Trần.',
    featured: true,
    source: '2-htl-thanh-teresa-avila/001',
  },
  {
    id: 'gioan-thanh-gia',
    name: 'Thánh Gioan Thánh Giá',
    rank: 'thanh',
    years: '1542–1591',
    feast: null,
    role: 'Tổ phụ Cải tổ',
    bio: '“Mọi sự vì Chúa, thì chẳng có gì vì con.” (Châm ngôn 110)',
    featured: true,
    source: '1-htl-thanh-gioan-thanh-gia/113',
  },
  {
    id: 'teresa-hai-dong',
    name: 'Thánh Têrêsa Hài Đồng Giêsu (Lisieux)',
    rank: 'thanh',
    years: '1873–1897',
    feast: '01/10',
    role: 'Con đường nhỏ & Tình yêu thơ ấu',
    bio: 'Chị Thánh sinh tại Alençon, Pháp. Chị là nữ tu dòng Cát Minh.',
    featured: true,
    source: '3-htl-thanh-teresa-hdg/001',
  },
  {
    id: 'edith-stein',
    name: 'Thánh Bênêđicta Thánh Giá (Edith Stein)',
    rank: 'thanh',
    years: '1891–1942',
    feast: '09/08',
    role: 'Triết gia & Tử đạo',
    bio: 'Sinh ngày 12/10/1891, qua đời ngày 09/08/1942. Ngài là triết gia người Đức gốc Do Thái.',
    featured: true,
    source: '4-htl-cac-thanh-dong-cat-minh/012',
  },
  {
    id: 'raphael-kalinowski',
    name: 'Thánh Raphael Kalinowski',
    rank: 'thanh',
    years: '1835–1907',
    feast: '19/11',
    role: 'Linh mục Cát Minh Chân Trần',
    bio: 'Sinh tại Vilnius, Lithuania. Ngài là linh mục dòng Cát Minh Chân Trần.',
    featured: false,
    source: '4-htl-cac-thanh-dong-cat-minh/002',
  },
  {
    id: 'elisabeth-ba-ngoi',
    name: 'Thánh Elisabeth Chúa Ba Ngôi',
    rank: 'thanh',
    years: null,
    feast: null,
    role: 'Nữ tu Cát Minh',
    bio: 'Có 5 slide Hoa Thiêng Liêng trích lời Thánh Elisabeth trong bộ tư liệu của Dòng.',
    featured: false,
    source: '4-htl-cac-thanh-dong-cat-minh/036',
  },
  {
    id: 'madalena-pazzi',
    name: 'Thánh Maria Mađalêna Pazzi (O.Carm)',
    rank: 'thanh',
    years: '1566–1607',
    feast: '25/05',
    role: 'Nữ tu Cát Minh',
    bio: 'Sinh tại Florence, Ý.',
    featured: false,
    source: '4-htl-cac-thanh-dong-cat-minh/042',
  },
  {
    id: 'teresa-los-andes',
    name: 'Thánh Têrêsa Chúa Giêsu (Têrêsa Los Andes)',
    rank: 'thanh',
    years: '1900–1920',
    feast: '13/07',
    role: 'Nữ tu Cát Minh Chân Trần',
    bio: 'Vị Thánh Cát Minh trẻ tuổi có nhiều lời trích trong bộ Hoa Thiêng Liêng của Dòng.',
    featured: false,
    source: '4-htl-cac-thanh-dong-cat-minh/062',
  },
  {
    id: 'titus-brandsma',
    name: 'Thánh Titus Brandsma (O.Carm.)',
    rank: 'thanh',
    years: '1881–1942',
    feast: '27/07',
    role: 'Linh mục Cát Minh',
    bio: 'Sinh tại Friesland, Hà Lan. Ngài là linh mục dòng Cát Minh.',
    featured: false,
    source: '4-htl-cac-thanh-dong-cat-minh/064',
  },
  {
    id: 'laurent',
    name: 'Thầy Laurent Chúa Phục Sinh',
    rank: 'chan-phuoc',
    years: '1614–1691',
    feast: '12/02',
    role: 'Tu sĩ Cát Minh',
    bio: 'Mừng kính ngày 12/02 trong truyền thống của Dòng.',
    featured: false,
    source: '5-htl-cac-chan-phuoc-tu-si/002',
  },
  {
    id: 'josepha-naval',
    name: 'Chân Phước Josepha Naval Girbes',
    rank: 'chan-phuoc',
    years: '1820–1893',
    feast: '06/11',
    role: 'Dòng Ba Cát Minh',
    bio: 'Sinh tại Algemesí, Tây Ban Nha.',
    featured: false,
    source: '5-htl-cac-chan-phuoc-tu-si/008',
  },
  {
    id: 'marie-eugene',
    name: 'Chân Phước Marie-Eugène Hài Đồng Giêsu',
    rank: 'chan-phuoc',
    years: '1894–1967',
    feast: '04/02',
    role: 'Linh mục Cát Minh',
    bio: 'Sinh tại Le Gua, Aveyron, Pháp. Ngài là linh mục dòng Cát Minh.',
    featured: false,
    source: '5-htl-cac-chan-phuoc-tu-si/017',
  },
  {
    id: 'maria-felicia',
    name: 'Chân Phước Maria Felicia Chúa Giêsu Thánh Thể',
    rank: 'chan-phuoc',
    years: '1925–1959',
    feast: '28/04',
    role: 'Nữ tu Cát Minh Chân Trần',
    bio: 'Sinh tại Villarrica del Espíritu Santo, Paraguay.',
    featured: false,
    source: '5-htl-cac-chan-phuoc-tu-si/031',
  },
]

export interface FallbackQuote {
  text: string
  author: string
}

/** Shown in the Hoa thiêng liêng card when the local gallery has no image yet. Complete quotes from the Order's slides only. */
export const FALLBACK_QUOTES: readonly FallbackQuote[] = [
  { text: 'Mọi sự vì Chúa, thì chẳng có gì vì con.', author: 'Thánh Gioan Thánh Giá, Châm ngôn 110' },
  { text: 'Chạy trốn cầu nguyện là chạy trốn tất cả những gì tốt lành.', author: 'Thánh Gioan Thánh Giá, Châm ngôn 180' },
  { text: 'Kẻ nào không yêu người bên cạnh thì đã thù ghét Thiên Chúa.', author: 'Thánh Gioan Thánh Giá, Châm ngôn 178' },
  { text: 'Chỗi dậy vượt khỏi mình, đừng ngồi lại với thụ tạo.', author: 'Thánh Gioan Thánh Giá, Châm ngôn 166' },
  { text: 'Nói ít và đừng xen vào những gì người ta không hỏi đến.', author: 'Thánh Gioan Thánh Giá, Châm ngôn 140' },
  { text: 'Tâm trí con cằn cỗi vì quên tìm bổ dưỡng nơi Chúa.', author: 'Thánh Gioan Thánh Giá, Châm ngôn 38' },
  { text: 'Linh hồn cứng cỏi bị chai lì trong lòng tự ái.', author: 'Thánh Gioan Thánh Giá, Châm ngôn 29' },
]
