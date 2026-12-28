/**
 * Content of the "Giới thiệu Dòng" page (GD1-30), kept apart from the layout so it can be
 * replaced when the Order sends its detailed articles.
 *
 * Source: the Stitch mockup chosen by the Order (project 11068302152157110151). The texts are
 * provisional until the Order confirms them; edit this file only, the page reads everything here.
 * The content is written in Vietnamese on purpose: it is the Order's own material, not app UI.
 */

export type IntroSectionId = 'lich-su' | 'linh-dao' | 'viet-nam' | 'cac-thanh' | 'hinh-anh'

export type IntroIconName = 'mountain' | 'book' | 'church' | 'sailboat' | 'flame' | 'globe' | 'prayer' | 'poverty' | 'community' | 'friars' | 'laity'

export interface IntroAnchor {
  id: IntroSectionId
  label: string
}

export interface IntroHero {
  badge: string
  title: string
  quote: string
  quoteSource: string
  summary: string
  primaryAction: { label: string; target: IntroSectionId }
  secondaryAction: { label: string; target: IntroSectionId }
}

export interface IntroMilestone {
  year: string
  text: string
  icon: IntroIconName
}

export interface IntroSectionHeading {
  title: string
  subtitle: string
}

export interface IntroHistoryPeriod {
  period: string
  title: string
  body: string
  footnote: string
  icon: IntroIconName
}

export interface IntroPillar {
  title: string
  body: string
  icon: IntroIconName
}

export type IntroCommunityKind = 'nu' | 'nam' | 'dong-ba'

export interface IntroCommunity {
  id: string
  kind: IntroCommunityKind
  /** Small caption above the name, e.g. "Đan viện Nữ · Thành lập 1861". */
  tag: string
  name: string
  body: string
  place: string
}

export const INTRO_ANCHORS: readonly IntroAnchor[] = [
  { id: 'lich-su', label: 'Lịch sử' },
  { id: 'linh-dao', label: 'Linh đạo' },
  { id: 'viet-nam', label: 'Tại Việt Nam' },
  { id: 'cac-thanh', label: 'Các Thánh' },
  { id: 'hinh-anh', label: 'Hình ảnh & Hoa thiêng' },
]

export const INTRO_PAGE_TITLE = 'Giới thiệu Dòng Cát Minh Chân Trần (OCD)'

export const INTRO_HERO: IntroHero = {
  badge: 'Ordo Carmelitarum Discalceatorum (OCD)',
  title: 'Dòng Anh Em Rất Thánh Đức Trinh Nữ Maria Núi Cát Minh Chân Trần',
  quote: '“Lòng nhiệt thành đối với Chúa, Thiên Chúa các đạo binh, thiêu đốt tôi.”',
  quoteSource: '1 V 19,10',
  summary: 'Gia đình đan tu chiêm niệm gắn liền với linh đạo cầu nguyện nội tâm và tình huynh đệ Tin Mừng.',
  primaryAction: { label: 'Khám phá lịch sử 800 năm', target: 'lich-su' },
  secondaryAction: { label: 'Hiện diện tại Việt Nam', target: 'viet-nam' },
}

export const INTRO_MILESTONES: readonly IntroMilestone[] = [
  { year: '~1155', text: 'Khởi nguồn các ẩn sĩ trên Núi Cát Minh', icon: 'mountain' },
  { year: '1562', text: 'Thánh Têrêsa khởi xướng cải tổ tại Ávila', icon: 'book' },
  { year: '1861', text: 'Đan viện Cát Minh đầu tiên tại Sài Gòn', icon: 'church' },
]

export const INTRO_HISTORY: IntroSectionHeading & { periods: readonly IntroHistoryPeriod[] } = {
  title: 'Tóm lược Lịch sử Dòng Cát Minh Chân Trần',
  subtitle: 'Bốn chặng đường hình thành và canh tân từ Đất Thánh đến toàn cầu',
  periods: [
    {
      period: '1155 – 1209',
      title: 'Khởi nguồn Núi Cát Minh',
      body: 'Các ẩn sĩ quy tụ bên suối Êlia trên Núi Cát Minh (Palestine), sống đời cầu nguyện và thinh lặng theo Luật Tiên khởi do Thánh Albertô Giêrusalem ban hành.',
      footnote: 'Luật Sống Cát Minh (Formula Vitae)',
      icon: 'mountain',
    },
    {
      period: '1247 – 1251',
      title: 'Sang Âu châu & Cổ áo',
      body: 'Trước biến động Đất Thánh, các tu sĩ chuyển sang châu Âu và trở thành Dòng Hành khất. Đức Mẹ trao Cổ áo Đức Bà Cát Minh cho Thánh Simon Stock.',
      footnote: 'Dấu chỉ tình mẫu tử Maria',
      icon: 'sailboat',
    },
    {
      period: '1562 – 1568',
      title: 'Cải tổ Chân Trần (OCD)',
      body: 'Thánh Têrêsa Ávila lập đan viện Thánh Giuse (1562) và cùng Thánh Gioan Thánh Giá mở tu viện nam Duruelo (1568), phục hồi tinh thần chiêm niệm nguyên thủy.',
      footnote: 'Hai vị Tổ phụ Cải tổ',
      icon: 'flame',
    },
    {
      period: 'Thế kỷ XIX – XXI',
      title: 'Lan tỏa toàn cầu',
      body: 'Dòng phát triển ba nhánh: Đan sĩ nữ, Tu sĩ nam và Dòng Ba Tại Thế (OCDS), hiện diện tại hơn 90 quốc gia với ba Tiến sĩ Hội Thánh xuất thân từ Cát Minh.',
      footnote: 'Gia đình Cát Minh hoàn vũ',
      icon: 'globe',
    },
  ],
}

export const INTRO_SPIRITUALITY: IntroSectionHeading & { pillars: readonly IntroPillar[] } = {
  title: 'Đặc sủng & Ba trụ cột Linh đạo',
  subtitle: 'Sống trước tôn nhan Thiên Chúa hằng sống qua cầu nguyện, thanh bần và tình huynh đệ',
  pillars: [
    {
      title: 'Cầu nguyện Chiêm niệm',
      body: 'Theo Thánh Têrêsa Ávila, cầu nguyện là cuộc “đối thoại thân tình với Đấng ta biết là Đấng yêu thương ta”. Mỗi ngày dành hai giờ cầu nguyện thinh lặng và suy gẫm Lời Chúa.',
      icon: 'prayer',
    },
    {
      title: 'Thanh bần & Khổ chế',
      body: 'Danh xưng “Chân Trần” biểu trưng cho sự từ bỏ thanh thoát, sống đơn sơ, lao động âm thầm và giữ bầu khí nội vi thanh vắng để tâm hồn hoàn toàn thuộc về Thiên Chúa.',
      icon: 'poverty',
    },
    {
      title: 'Huynh đệ & Sứ vụ Giáo hội',
      body: 'Các cộng đoàn nhỏ sống tình gia đình mật thiết theo Tin Mừng, hiệp thông cầu nguyện cho Đức Giáo Hoàng, các linh mục và công cuộc loan báo Tin Mừng.',
      icon: 'community',
    },
  ],
}

export const INTRO_COMMUNITY_KIND_LABELS: Record<IntroCommunityKind, string> = {
  nu: 'Đan viện Nữ',
  nam: 'Tu viện Nam',
  'dong-ba': 'Dòng Ba Tại Thế',
}

export const INTRO_VIETNAM: IntroSectionHeading & { communities: readonly IntroCommunity[] } = {
  title: 'Dòng Cát Minh Chân Trần tại Việt Nam',
  subtitle: 'Các đan viện nữ, tu viện nam và cộng đoàn Dòng Ba Tại Thế (OCDS)',
  communities: [
    {
      id: 'sai-gon',
      kind: 'nu',
      tag: 'Đan viện Nữ · Thành lập 1861',
      name: 'Đan viện Cát Minh Sài Gòn',
      body: 'Đan viện Cát Minh đầu tiên tại Việt Nam và vùng Viễn Đông, do các nữ tu từ Lisieux (Pháp) sáng lập ngay giữa lòng Sài Gòn.',
      place: '111 Tôn Đức Thắng, Quận 1, TP.HCM',
    },
    {
      id: 'ha-noi',
      kind: 'nu',
      tag: 'Đan viện Nữ · Thành lập 1895',
      name: 'Đan viện Cát Minh Hà Nội',
      body: 'Chiếc nôi đời sống chiêm niệm miền Bắc, bền bỉ gìn giữ nhịp sống cầu nguyện nội vi và làm bánh lễ phục vụ các giáo xứ.',
      place: '72 Nguyễn Thái Học, Ba Đình, Hà Nội',
    },
    {
      id: 'hue',
      kind: 'nu',
      tag: 'Đan viện Nữ · Thành lập 1909',
      name: 'Đan viện Cát Minh Huế',
      body: 'Tọa lạc trên đồi Kim Long thanh tịnh bên dòng sông Hương, là nơi nảy sinh nhiều ơn gọi đan tu miền Trung.',
      place: 'Kim Long, TP. Huế, Thừa Thiên Huế',
    },
    {
      id: 'nha-trang',
      kind: 'nu',
      tag: 'Đan viện Nữ · Thành lập 1966',
      name: 'Đan viện Cát Minh Nha Trang',
      body: 'Cộng đoàn chiêm niệm vùng duyên hải Nam Trung Bộ, chuyên cần cầu nguyện cho ơn gọi linh mục và truyền giáo.',
      place: 'Đồng Đế, TP. Nha Trang, Khánh Hòa',
    },
    {
      id: 'tu-vien-nam',
      kind: 'nam',
      tag: 'Tu viện Nam · Hiện diện 2002',
      name: 'Tỉnh Dòng / Tu viện Nam OCD',
      body: 'Các tu sĩ nam Cát Minh Chân Trần phục vụ mục vụ linh hướng, giảng tĩnh tâm, nghiên cứu và biên dịch kho tàng văn chương các Thánh.',
      place: 'Thủ Đức, TP. Hồ Chí Minh & Đà Lạt',
    },
    {
      id: 'dong-ba',
      kind: 'dong-ba',
      tag: 'Giáo dân · Dòng Ba (OCDS)',
      name: 'Dòng Ba Cát Minh Tại Thế',
      body: 'Các tín hữu giáo dân cam kết sống linh đạo chiêm niệm, cầu nguyện Thần Vụ và tinh thần huynh đệ ngay giữa đời thường.',
      place: 'Các cộng đoàn tại Sài Gòn, Hà Nội, Huế',
    },
  ],
}

export const INTRO_SAINTS_HEADING: IntroSectionHeading = {
  title: 'Các Thánh Dòng Cát Minh tiêu biểu',
  subtitle: 'Những vị Thánh cải tổ và Tiến sĩ Hội Thánh thắp sáng gia sản chiêm niệm',
}

export const INTRO_GALLERY_HEADING: IntroSectionHeading = {
  title: 'Một số hình ảnh đan viện',
  subtitle: 'Hình ảnh trong thư viện của Dòng',
}
