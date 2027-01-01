/**
 * Content of the "Giới thiệu Dòng" page (GD1-30), kept apart from the layout so it can be
 * replaced when the Order sends its detailed articles.
 *
 * Source: the Stitch mockup chosen by the Order (project 11068302152157110151). The texts are
 * provisional until the Order confirms them; edit this file only, the page reads everything here.
 * The content is written in Vietnamese on purpose: it is the Order's own material, not app UI.
 */

import type { IntroSections } from "./intro";

export type IntroSectionId =
  "lich-su" | "linh-dao" | "viet-nam" | "cac-thanh" | "hinh-anh";

export type IntroIconName =
  | "mountain"
  | "book"
  | "church"
  | "sailboat"
  | "flame"
  | "globe"
  | "prayer"
  | "poverty"
  | "community"
  | "friars"
  | "laity";

export interface IntroAnchor {
  id: IntroSectionId;
  label: string;
}

export interface IntroHero {
  badge: string;
  title: string;
  quote: string;
  quoteSource: string;
  summary: string;
  primaryAction: { label: string; target: IntroSectionId };
  secondaryAction: { label: string; target: IntroSectionId };
}

export interface IntroMilestone {
  year: string;
  text: string;
  icon: IntroIconName;
}

export interface IntroSectionHeading {
  title: string;
  subtitle: string;
}

export interface IntroHistoryPeriod {
  period: string;
  title: string;
  body: string;
  footnote: string;
  icon: IntroIconName;
}

export interface IntroPillar {
  title: string;
  body: string;
  icon: IntroIconName;
}

export type IntroCommunityKind = "nu" | "nam" | "dong-ba";

export interface IntroCommunity {
  id: string;
  kind: IntroCommunityKind;
  /** Small caption above the name, e.g. "Đan viện Nữ · Thành lập 1861". */
  tag: string;
  name: string;
  body: string;
  place: string;
}

export const INTRO_ANCHORS: readonly IntroAnchor[] = [
  { id: "lich-su", label: "Lịch sử" },
  { id: "linh-dao", label: "Linh đạo" },
  { id: "viet-nam", label: "Tại Việt Nam" },
  { id: "cac-thanh", label: "Các Thánh" },
  { id: "hinh-anh", label: "Hình ảnh & Hoa thiêng" },
];

export const INTRO_PAGE_TITLE = "Giới thiệu Dòng Cát Minh Chân Trần (OCD)";

export const INTRO_HERO: IntroHero = {
  badge: "Ordo Carmelitarum Discalceatorum (OCD)",
  title: "Dòng Anh Em Rất Thánh Đức Trinh Nữ Maria Núi Cát Minh Chân Trần",
  quote:
    "“Lòng nhiệt thành đối với Chúa, Thiên Chúa các đạo binh, thiêu đốt tôi.”",
  quoteSource: "1 V 19,10",
  summary:
    "Gia đình đan tu chiêm niệm gắn liền với linh đạo cầu nguyện nội tâm và tình huynh đệ Tin Mừng.",
  primaryAction: { label: "Khám phá lịch sử 800 năm", target: "lich-su" },
  secondaryAction: { label: "Hiện diện tại Việt Nam", target: "viet-nam" },
};

export const INTRO_MILESTONES: readonly IntroMilestone[] = [
  {
    year: "~1155",
    text: "Khởi nguồn các ẩn sĩ trên Núi Cát Minh",
    icon: "mountain",
  },
  {
    year: "1562",
    text: "Thánh Têrêsa khởi xướng cải tổ tại Ávila",
    icon: "book",
  },
  {
    year: "1861",
    text: "Đan viện Cát Minh đầu tiên tại Sài Gòn",
    icon: "church",
  },
];

export const INTRO_HISTORY: IntroSectionHeading & {
  periods: readonly IntroHistoryPeriod[];
} = {
  title: "Tóm lược Lịch sử Dòng Cát Minh Chân Trần",
  subtitle: "Bốn chặng đường hình thành và canh tân từ Đất Thánh đến toàn cầu",
  periods: [
    {
      period: "1155 – 1209",
      title: "Khởi nguồn Núi Cát Minh",
      body: "Các ẩn sĩ quy tụ bên suối Êlia trên Núi Cát Minh (Palestine), sống đời cầu nguyện và thinh lặng theo Luật Tiên khởi do Thánh Albertô Giêrusalem ban hành.",
      footnote: "Luật Sống Cát Minh (Formula Vitae)",
      icon: "mountain",
    },
    {
      period: "1247 – 1251",
      title: "Sang Âu châu & Cổ áo",
      body: "Trước biến động Đất Thánh, các tu sĩ chuyển sang châu Âu và trở thành Dòng Hành khất. Đức Mẹ trao Cổ áo Đức Bà Cát Minh cho Thánh Simon Stock.",
      footnote: "Dấu chỉ tình mẫu tử Maria",
      icon: "sailboat",
    },
    {
      period: "1562 – 1568",
      title: "Cải tổ Chân Trần (OCD)",
      body: "Thánh Têrêsa Ávila lập đan viện Thánh Giuse (1562) và cùng Thánh Gioan Thánh Giá mở tu viện nam Duruelo (1568), phục hồi tinh thần chiêm niệm nguyên thủy.",
      footnote: "Hai vị Tổ phụ Cải tổ",
      icon: "flame",
    },
    {
      period: "Thế kỷ XIX – XXI",
      title: "Lan tỏa toàn cầu",
      body: "Dòng phát triển ba nhánh: Đan sĩ nữ, Tu sĩ nam và Dòng Ba Tại Thế (OCDS), hiện diện tại hơn 90 quốc gia với ba Tiến sĩ Hội Thánh xuất thân từ Cát Minh.",
      footnote: "Gia đình Cát Minh hoàn vũ",
      icon: "globe",
    },
  ],
};

export const INTRO_SPIRITUALITY: IntroSectionHeading & {
  pillars: readonly IntroPillar[];
} = {
  title: "Đặc sủng & Ba trụ cột Linh đạo",
  subtitle:
    "Sống trước tôn nhan Thiên Chúa hằng sống qua cầu nguyện, thanh bần và tình huynh đệ",
  pillars: [
    {
      title: "Cầu nguyện Chiêm niệm",
      body: "Theo Thánh Têrêsa Ávila, cầu nguyện là cuộc “đối thoại thân tình với Đấng ta biết là Đấng yêu thương ta”. Mỗi ngày dành hai giờ cầu nguyện thinh lặng và suy gẫm Lời Chúa.",
      icon: "prayer",
    },
    {
      title: "Thanh bần & Khổ chế",
      body: "Danh xưng “Chân Trần” biểu trưng cho sự từ bỏ thanh thoát, sống đơn sơ, lao động âm thầm và giữ bầu khí nội vi thanh vắng để tâm hồn hoàn toàn thuộc về Thiên Chúa.",
      icon: "poverty",
    },
    {
      title: "Huynh đệ & Sứ vụ Giáo hội",
      body: "Các cộng đoàn nhỏ sống tình gia đình mật thiết theo Tin Mừng, hiệp thông cầu nguyện cho Đức Giáo Hoàng, các linh mục và công cuộc loan báo Tin Mừng.",
      icon: "community",
    },
  ],
};

export const INTRO_COMMUNITY_KIND_LABELS: Record<IntroCommunityKind, string> = {
  nu: "Đan viện Nữ",
  nam: "Tu viện Nam",
  "dong-ba": "Dòng Ba Tại Thế",
};

export const INTRO_VIETNAM: IntroSectionHeading & {
  communities: readonly IntroCommunity[];
} = {
  title: "Dòng Cát Minh Chân Trần tại Việt Nam",
  subtitle: "Các đan viện nữ, tu viện nam và cộng đoàn Dòng Ba Tại Thế (OCDS)",
  communities: [
    {
      id: "sai-gon",
      kind: "nu",
      tag: "Đan viện Nữ",
      name: "Đan viện Cát Minh Sài Gòn",
      body: "Đan viện Cát Minh đầu tiên tại Việt Nam và vùng Viễn Đông, do các nữ tu từ Lisieux (Pháp) sáng lập.",
      place: "TP. Hồ Chí Minh",
    },
    {
      id: "ha-noi",
      kind: "nu",
      tag: "Đan viện Nữ",
      name: "Đan viện Cát Minh Hà Nội",
      body: "Chiếc nôi đời sống chiêm niệm miền Bắc, bền bỉ gìn giữ nhịp sống cầu nguyện nội vi.",
      place: "TP. Hà Nội",
    },
    {
      id: "hue",
      kind: "nu",
      tag: "Đan viện Nữ",
      name: "Đan viện Cát Minh Huế",
      body: "Tọa lạc trên đồi Kim Long thanh tịnh bên dòng sông Hương, nơi ươm mầm nhiều ơn gọi miền Trung.",
      place: "Thừa Thiên Huế",
    },
    {
      id: "nha-trang",
      kind: "nu",
      tag: "Đan viện Nữ",
      name: "Đan viện Cát Minh Nha Trang",
      body: "Cộng đoàn chiêm niệm vùng duyên hải Nam Trung Bộ, cầu nguyện cho ơn gọi và truyền giáo.",
      place: "Khánh Hòa",
    },
    {
      id: "tu-vien-nam",
      kind: "nam",
      tag: "Tu viện Nam",
      name: "Tỉnh Dòng / Tu viện Nam OCD",
      body: "Các tu sĩ nam phục vụ mục vụ linh hướng, giảng tĩnh tâm, nghiên cứu và biên dịch văn chương các Thánh.",
      place: "TP. Hồ Chí Minh & Đà Lạt",
    },
    {
      id: "dong-ba",
      kind: "dong-ba",
      tag: "Giáo dân",
      name: "Dòng Ba Cát Minh Tại Thế",
      body: "Các tín hữu giáo dân cam kết sống linh đạo chiêm niệm và tinh thần huynh đệ ngay giữa đời thường.",
      place: "Sài Gòn, Hà Nội, Huế",
    },
  ],
};

export const INTRO_SAINTS_HEADING: IntroSectionHeading = {
  title: "Các Thánh Dòng Cát Minh tiêu biểu",
  subtitle:
    "Những vị Thánh cải tổ và Tiến sĩ Hội Thánh thắp sáng gia sản chiêm niệm",
};

export const INTRO_GALLERY_HEADING: IntroSectionHeading = {
  title: "Một số hình ảnh đan viện",
  subtitle: "Thư viện của Dòng",
};

/**
 * Saints and Blesseds of the Carmelite family, taken from the Order's "HTL Slides Export - WebP"
 * Drive folder (index: 02-design/gd1-30/htl-index.json, 349 slides).
 *
 * Only facts printed on the slides are used: name, years, feast day, birthplace and role. The slide
 * text was cut at 120 characters by the export, so a field the export cut off stays null instead of
 * being filled in from memory. `source` names the slide each entry was read from.
 */

export type SaintRank = "thanh" | "chan-phuoc";

export interface CarmelSaint {
  id: string;
  name: string;
  rank: SaintRank;
  /** "1515–1582"; null when the slides give no years. */
  years: string | null;
  /** "15/10"; null when the slides give no feast day. */
  feast: string | null;
  /** Short role shown under the name on the featured cards. */
  role: string;
  bio: string;
  featured: boolean;
  source: string;
}

export const CARMEL_SAINTS: readonly CarmelSaint[] = [
  {
    id: "teresa-avila",
    name: "Thánh Têrêsa Chúa Giêsu (Têrêsa Ávila)",
    rank: "thanh",
    years: "1515–1582",
    feast: "15/10",
    role: "Mẹ Cải tổ Cát Minh Chân Trần",
    bio: "Sinh tại Ávila, Tây Ban Nha. Ngài là nữ tu Cát Minh, khởi xướng cuộc cải tổ Chân Trần.",
    featured: true,
    source: "2-htl-thanh-teresa-avila/001",
  },
  {
    id: "gioan-thanh-gia",
    name: "Thánh Gioan Thánh Giá",
    rank: "thanh",
    years: "1542–1591",
    feast: null,
    role: "Tổ phụ Cải tổ",
    bio: "“Mọi sự vì Chúa, thì chẳng có gì vì con.” (Châm ngôn 110)",
    featured: true,
    source: "1-htl-thanh-gioan-thanh-gia/113",
  },
  {
    id: "teresa-hai-dong",
    name: "Thánh Têrêsa Hài Đồng Giêsu (Lisieux)",
    rank: "thanh",
    years: "1873–1897",
    feast: "01/10",
    role: "Con đường nhỏ & Tình yêu thơ ấu",
    bio: "Chị Thánh sinh tại Alençon, Pháp. Chị là nữ tu dòng Cát Minh.",
    featured: true,
    source: "3-htl-thanh-teresa-hdg/001",
  },
  {
    id: "edith-stein",
    name: "Thánh Bênêđicta Thánh Giá (Edith Stein)",
    rank: "thanh",
    years: "1891–1942",
    feast: "09/08",
    role: "Triết gia & Tử đạo",
    bio: "Sinh ngày 12/10/1891, qua đời ngày 09/08/1942. Ngài là triết gia người Đức gốc Do Thái.",
    featured: true,
    source: "4-htl-cac-thanh-dong-cat-minh/012",
  },
  {
    id: "raphael-kalinowski",
    name: "Thánh Raphael Kalinowski",
    rank: "thanh",
    years: "1835–1907",
    feast: "19/11",
    role: "Linh mục Cát Minh Chân Trần",
    bio: "Sinh tại Vilnius, Lithuania. Ngài là linh mục dòng Cát Minh Chân Trần.",
    featured: false,
    source: "4-htl-cac-thanh-dong-cat-minh/002",
  },
  {
    id: "elisabeth-ba-ngoi",
    name: "Thánh Elisabeth Chúa Ba Ngôi",
    rank: "thanh",
    years: null,
    feast: null,
    role: "Nữ tu Cát Minh",
    bio: "Có 5 slide Hoa Thiêng Liêng trích lời Thánh Elisabeth trong bộ tư liệu của Dòng.",
    featured: false,
    source: "4-htl-cac-thanh-dong-cat-minh/036",
  },
  {
    id: "madalena-pazzi",
    name: "Thánh Maria Mađalêna Pazzi (O.Carm)",
    rank: "thanh",
    years: "1566–1607",
    feast: "25/05",
    role: "Nữ tu Cát Minh",
    bio: "Sinh tại Florence, Ý.",
    featured: false,
    source: "4-htl-cac-thanh-dong-cat-minh/042",
  },
  {
    id: "teresa-los-andes",
    name: "Thánh Têrêsa Chúa Giêsu (Têrêsa Los Andes)",
    rank: "thanh",
    years: "1900–1920",
    feast: "13/07",
    role: "Nữ tu Cát Minh Chân Trần",
    bio: "Vị Thánh Cát Minh trẻ tuổi có nhiều lời trích trong bộ Hoa Thiêng Liêng của Dòng.",
    featured: false,
    source: "4-htl-cac-thanh-dong-cat-minh/062",
  },
  {
    id: "titus-brandsma",
    name: "Thánh Titus Brandsma (O.Carm.)",
    rank: "thanh",
    years: "1881–1942",
    feast: "27/07",
    role: "Linh mục Cát Minh",
    bio: "Sinh tại Friesland, Hà Lan. Ngài là linh mục dòng Cát Minh.",
    featured: false,
    source: "4-htl-cac-thanh-dong-cat-minh/064",
  },
  {
    id: "laurent",
    name: "Thầy Laurent Chúa Phục Sinh",
    rank: "chan-phuoc",
    years: "1614–1691",
    feast: "12/02",
    role: "Tu sĩ Cát Minh",
    bio: "Mừng kính ngày 12/02 trong truyền thống của Dòng.",
    featured: false,
    source: "5-htl-cac-chan-phuoc-tu-si/002",
  },
  {
    id: "josepha-naval",
    name: "Chân Phước Josepha Naval Girbes",
    rank: "chan-phuoc",
    years: "1820–1893",
    feast: "06/11",
    role: "Dòng Ba Cát Minh",
    bio: "Sinh tại Algemesí, Tây Ban Nha.",
    featured: false,
    source: "5-htl-cac-chan-phuoc-tu-si/008",
  },
  {
    id: "marie-eugene",
    name: "Chân Phước Marie-Eugène Hài Đồng Giêsu",
    rank: "chan-phuoc",
    years: "1894–1967",
    feast: "04/02",
    role: "Linh mục Cát Minh",
    bio: "Sinh tại Le Gua, Aveyron, Pháp. Ngài là linh mục dòng Cát Minh.",
    featured: false,
    source: "5-htl-cac-chan-phuoc-tu-si/017",
  },
  {
    id: "maria-felicia",
    name: "Chân Phước Maria Felicia Chúa Giêsu Thánh Thể",
    rank: "chan-phuoc",
    years: "1925–1959",
    feast: "28/04",
    role: "Nữ tu Cát Minh Chân Trần",
    bio: "Sinh tại Villarrica del Espíritu Santo, Paraguay.",
    featured: false,
    source: "5-htl-cac-chan-phuoc-tu-si/031",
  },
];

export interface FallbackQuote {
  text: string;
  author: string;
}

/** Shown in the Hoa thiêng liêng card when the local gallery has no image yet. Complete quotes from the Order's slides only. */
export const FALLBACK_QUOTES: readonly FallbackQuote[] = [
  {
    text: "Mọi sự vì Chúa, thì chẳng có gì vì con.",
    author: "Thánh Gioan Thánh Giá, Châm ngôn 110",
  },
  {
    text: "Chạy trốn cầu nguyện là chạy trốn tất cả những gì tốt lành.",
    author: "Thánh Gioan Thánh Giá, Châm ngôn 180",
  },
  {
    text: "Kẻ nào không yêu người bên cạnh thì đã thù ghét Thiên Chúa.",
    author: "Thánh Gioan Thánh Giá, Châm ngôn 178",
  },
  {
    text: "Chỗi dậy vượt khỏi mình, đừng ngồi lại với thụ tạo.",
    author: "Thánh Gioan Thánh Giá, Châm ngôn 166",
  },
  {
    text: "Nói ít và đừng xen vào những gì người ta không hỏi đến.",
    author: "Thánh Gioan Thánh Giá, Châm ngôn 140",
  },
  {
    text: "Tâm trí con cằn cỗi vì quên tìm bổ dưỡng nơi Chúa.",
    author: "Thánh Gioan Thánh Giá, Châm ngôn 38",
  },
  {
    text: "Linh hồn cứng cỏi bị chai lì trong lòng tự ái.",
    author: "Thánh Gioan Thánh Giá, Châm ngôn 29",
  },
];

/**
 * Default popup hero per community, from the source HTML script: sai-gon and hue use the
 * cloister chapel, ha-noi and nha-trang the Mount Carmel monastery, tu-vien-nam and dong-ba
 * the saints group painting. The uuids are the fixed manifest ids the intro media bootstrap
 * registers, so they must stay in sync with server/src/modules/intro/media/intro-media-manifest.ts.
 */
export const INTRO_COMMUNITY_DEFAULT_IMAGES: Record<string, string> = {
  "sai-gon": "00000000-0000-4000-8000-000000000001",
  "ha-noi": "00000000-0000-4000-8000-000000000003",
  hue: "00000000-0000-4000-8000-000000000001",
  "nha-trang": "00000000-0000-4000-8000-000000000003",
  "tu-vien-nam": "00000000-0000-4000-8000-000000000002",
  "dong-ba": "00000000-0000-4000-8000-000000000002",
};

export const INTRO_DEFAULT_SECTIONS: IntroSections = {
  banner: {
    visible: true,
    pageTitle: INTRO_PAGE_TITLE,
    badge: INTRO_HERO.badge,
    title: INTRO_HERO.title,
    quote: INTRO_HERO.quote,
    quoteSource: INTRO_HERO.quoteSource,
    summary: INTRO_HERO.summary,
    image: {
      id: "00000000-0000-4000-8000-000000000003",
      alt: "Tu viện Cát Minh trên sườn Núi Cát Minh lúc bình minh",
    },
    primaryAction: INTRO_HERO.primaryAction,
    secondaryAction: INTRO_HERO.secondaryAction,
    milestones: INTRO_MILESTONES.map((item, index) => ({
      ...item,
      id: `milestone-${index + 1}`,
    })),
  },
  history: {
    visible: true,
    ...INTRO_HISTORY,
    action: null,
    periods: INTRO_HISTORY.periods.map((item, index) => ({
      ...item,
      id: `period-${index + 1}`,
    })),
  },
  spirituality: {
    visible: true,
    ...INTRO_SPIRITUALITY,
    pillars: INTRO_SPIRITUALITY.pillars.map((item, index) => ({
      ...item,
      id: `pillar-${index + 1}`,
      footnote:
        [
          "Trụ cột I • Đời sống Nội tâm",
          "Trụ cột II • Tự do Tin Mừng",
          "Trụ cột III • Hiệp thông Tông đồ",
        ][index] ?? "",
    })),
  },
  vietnam: {
    visible: true,
    title: INTRO_VIETNAM.title,
    subtitle: INTRO_VIETNAM.subtitle,
    items: INTRO_VIETNAM.communities.map((item, index) => {
      const details = [
        {
          kicker: "Đan viện Nữ Cát Minh Chân Trần • 1861",
          founded: "09/10/1861",
          patron: "Đức Mẹ Núi Cát Minh",
          diocese: "TGP TP. Hồ Chí Minh",
          history:
            "Ngày 09/10/1861, bốn nữ tu từ Đan viện Lisieux (Pháp) đến Sài Gòn thiết lập đan viện chiêm niệm đầu tiên tại Việt Nam và Viễn Đông. Trải qua hơn 160 năm giữa lòng đô thị, cộng đoàn vẫn giữ nét tĩnh lặng nội vi và là đan viện mẹ khai sinh các đan viện Hà Nội (1895), Huế (1909).",
          schedule: [
            ["Thánh lễ ngày thường", "06:00"],
            ["Thánh lễ Chúa Nhật", "06:30"],
            ["Kinh Chiều & Chầu Thánh Thể", "17:00"],
          ],
          address:
            "111 Tôn Đức Thắng, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh",
          contact:
            "Đón tiếp xin lễ, cầu nguyện và tìm hiểu ơn gọi theo giờ tiếp khách.",
        },
        {
          kicker: "Đan viện Nữ Cát Minh Chân Trần • 1895",
          founded: "1895",
          patron: "Thánh Giuse & Đức Mẹ Cát Minh",
          diocese: "TGP Hà Nội",
          history:
            "Được thành lập năm 1895 từ Đan viện Sài Gòn, Đan viện Cát Minh Hà Nội kiên trì giữ trọn luật dòng Cát Minh Chân Trần qua nhiều biến cố lịch sử, chuyên cần Phụng vụ Các Giờ Kinh, tâm nguyện thinh lặng và làm bánh lễ phục vụ các giáo xứ.",
          schedule: [
            ["Giờ Kinh Sáng & Tâm nguyện", "05:00"],
            ["Thánh lễ sáng", "05:45"],
            ["Kinh Chiều", "17:15"],
          ],
          address: "72 Nguyễn Thái Học, Quận Ba Đình, TP. Hà Nội",
          contact:
            "Nhận ý chỉ cầu nguyện và hướng dẫn tìm hiểu ơn gọi nữ tu chiêm niệm.",
        },
        {
          kicker: "Đan viện Nữ Cát Minh Chân Trần • 1909",
          founded: "1909",
          patron: "Thánh Têrêsa Chúa Giêsu",
          diocese: "TGP Huế",
          history:
            "Khai sinh năm 1909 trên vùng đất Kim Long yên bình, Đan viện Cát Minh Huế mang đậm nét trầm mặc hài hòa với linh đạo Thánh Têrêsa Ávila và đã góp phần thành lập thêm Đan viện Nha Trang năm 1966.",
          schedule: [
            ["Tâm nguyện sáng", "05:00"],
            ["Thánh lễ hằng ngày", "06:00"],
            ["Kinh Chiều", "17:00"],
          ],
          address: "Phường Kim Long, TP. Huế, Tỉnh Thừa Thiên Huế",
          contact:
            "Nguyện đường mở cửa cho giáo dân tham dự Thánh lễ sáng hằng ngày.",
        },
        {
          kicker: "Đan viện Nữ Cát Minh Chân Trần • 1966",
          founded: "1966",
          patron: "Thánh Têrêsa Hài Đồng Giêsu",
          diocese: "Giáo phận Nha Trang",
          history:
            "Thành lập năm 1966 bởi các nữ tu từ Đan viện Huế, cộng đoàn nằm tại vùng Đồng Đế tĩnh mịch, noi gương Thánh Têrêsa Hài Đồng Giêsu dâng đời sống cầu nguyện và hy sinh âm thầm nâng đỡ các linh mục và sứ vụ truyền giáo.",
          schedule: [
            ["Thánh lễ sáng", "05:45"],
            ["Chầu Thánh Thể", "16:30"],
            ["Kinh Chiều", "17:15"],
          ],
          address: "Khu vực Đồng Đế, Phường Vĩnh Hải, TP. Nha Trang, Khánh Hòa",
          contact: "Liên hệ phòng khách đan viện vào buổi sáng hoặc chiều.",
        },
        {
          kicker: "Tu viện Nam Cát Minh Chân Trần (OCD) • 2002",
          founded: "2002",
          patron: "Thánh Gioan Thánh Giá",
          diocese: "TP.HCM & Đà Lạt",
          history:
            "Hiện diện tại Việt Nam từ năm 2002, các linh mục và tu sĩ nam OCD sống đời huynh đệ chiêm niệm kết hợp sứ vụ tông đồ: đồng hành thiêng liêng, giảng tĩnh tâm và biên dịch kho tàng trước tác các Thánh tiến sĩ Cát Minh.",
          schedule: [
            ["Kinh Sáng & Tâm nguyện", "05:15"],
            ["Thánh lễ cộng đoàn", "06:15"],
            ["Kinh Chiều & Tâm nguyện", "17:30"],
          ],
          address: "Thành phố Thủ Đức, TP. Hồ Chí Minh & TP. Đà Lạt, Lâm Đồng",
          contact:
            "Đón tiếp các bạn trẻ tìm hiểu ơn gọi tu sĩ nam và đăng ký tĩnh tâm.",
        },
        {
          kicker: "Dòng Ba Cát Minh Tại Thế (OCDS) • Giáo dân",
          founded: "OCDS",
          patron: "Thánh Têrêsa Ávila",
          diocese: "Toàn quốc",
          history:
            "Thành phần chính thức của gia đình Cát Minh Chân Trần dành cho giáo dân. Các thành viên trung thành với 30 phút tâm nguyện mỗi ngày, cử hành Kinh Sáng và Kinh Chiều, và sinh hoạt huynh đệ định kỳ hàng tháng.",
          schedule: [
            ["Tâm nguyện cá nhân", "30 phút/ngày"],
            ["Kinh Sáng & Kinh Chiều", "Hằng ngày"],
            ["Sinh hoạt cộng đoàn", "Tháng 1 lần"],
          ],
          address: "Các cộng đoàn địa phương tại Sài Gòn, Hà Nội, Huế, Đà Lạt",
          contact:
            "Mọi tín hữu khao khát đời sống cầu nguyện đều có thể liên hệ tìm hiểu.",
        },
      ][index];
      return {
        ...item,
        rowLabel: ["1861", "1895", "1909", "1966", "2002", "OCDS"][index] ?? "",
        ...details,
        schedule: details.schedule.map(([label, value]) => ({ label, value })),
        image: {
          id: INTRO_COMMUNITY_DEFAULT_IMAGES[item.id] ?? "",
          alt: "Hình ảnh cộng đoàn Cát Minh",
        },
      };
    }),
  },
  saints: {
    visible: true,
    ...INTRO_SAINTS_HEADING,
    items: CARMEL_SAINTS.map((item) => ({
      ...item,
      shortName:
        {
          "teresa-avila": "Têrêsa Ávila",
          "gioan-thanh-gia": "Tiến sĩ Thần bí",
          "teresa-hai-dong": "Lisieux",
          "edith-stein": "Edith Stein",
        }[item.id] ?? null,
      image: null,
    })),
  },
  media: {
    visible: true,
    title: "Một số hình ảnh đan viện",
    subtitle: INTRO_GALLERY_HEADING.subtitle,
    galleryEnabled: true,
    flowerEnabled: true,
    gallery: [
      {
        id: "figure-1",
        image: {
          id: "00000000-0000-4000-8000-000000000001",
          alt: "Nguyện đường tĩnh lặng Cát Minh",
        },
        figcaption:
          "Nguyện đường tĩnh lặng — Không gian cầu nguyện chiêm niệm hằng ngày của cộng đoàn",
      },
      {
        id: "figure-2",
        image: {
          id: "00000000-0000-4000-8000-000000000002",
          alt: "Bức họa Chư Thánh gia đình Cát Minh",
        },
        figcaption: "Chư Thánh gia đình Cát Minh",
      },
      {
        id: "figure-3",
        image: {
          id: "00000000-0000-4000-8000-000000000003",
          alt: "Tu viện cổ kính trên Núi Cát Minh",
        },
        figcaption: "Khu nội vi Núi Cát Minh",
      },
    ],
    flowerTitle: "Hoa thiêng liêng",
    flowerKicker: "Suy niệm mỗi ngày",
    flowers: [
      {
        id: "flower-1",
        saint: "Chân Phước Marie-Eugène Hài Đồng Giêsu",
        quote:
          "“Mẹ Maria canh thức trong đêm tối, vì Mẹ là ngôi sao chiếu sáng giữa những đêm đen mịt mù nhất... Mẹ không là gì khác ngoài một người Mẹ, hoàn toàn là Mẹ.”",
        years: "1894–1967",
        feast: "4/2",
        num: "Hoa thiêng #01",
      },
      {
        id: "flower-2",
        saint: "Thánh Têrêsa Chúa Giêsu (Ávila)",
        quote:
          "“Chớ gì đừng có gì làm bạn xao xuyến, đừng có gì làm bạn kinh hãi. Mọi sự đều qua đi, chỉ một mình Thiên Chúa chẳng hề thay đổi.”",
        years: "1515–1582",
        feast: "15/10",
        num: "Hoa thiêng #02",
      },
      {
        id: "flower-3",
        saint: "Thánh Gioan Thánh Giá",
        quote: "“Vào buổi chiều cuộc đời, chúng ta sẽ bị xét xử về tình yêu.”",
        years: "1542–1591",
        feast: "14/12",
        num: "Hoa thiêng #03",
      },
      {
        id: "flower-4",
        saint: "Thánh Têrêsa Hài Đồng Giêsu",
        quote:
          "“Ơn gọi của con là Tình Yêu! Trong trái tim Hội Thánh, Mẹ của con, con sẽ là Tình Yêu.”",
        years: "1873–1897",
        feast: "01/10",
        num: "Hoa thiêng #04",
      },
    ],
  },
  links: { visible: false, items: [] },
};
