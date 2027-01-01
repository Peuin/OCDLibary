export interface IntroMediaManifestEntry {
  id: string;
  assetFileName: string;
  label: string;
  sha256?: string;
}

export interface IntroDefaultMediaRef {
  section: 'banner' | 'vietnam' | 'saints' | 'media';
  slot: string;
  mediaId: string;
  alt: string;
}

export const INTRO_MEDIA_ID_CLOISTER = '00000000-0000-4000-8000-000000000001';
export const INTRO_MEDIA_ID_SAINTS_GROUP = '00000000-0000-4000-8000-000000000002';
export const INTRO_MEDIA_ID_MOUNT_CARMEL = '00000000-0000-4000-8000-000000000003';

export const INTRO_MEDIA_MANIFEST: readonly IntroMediaManifestEntry[] = [
  {
    id: INTRO_MEDIA_ID_CLOISTER,
    assetFileName: 'carmelite_cloister_chapel.webp',
    label: 'Nguyện đường tĩnh lặng Cát Minh',
    sha256: '2d93e6899127bbb4baf502bbd19ea3e50d6d5f1edd2532ef9ce4d3afd0df7fdb',
  },
  {
    id: INTRO_MEDIA_ID_SAINTS_GROUP,
    assetFileName: 'carmelite_saints_group.webp',
    label: 'Bức họa Chư Thánh gia đình Cát Minh',
    sha256: 'e9f65cb4aa2e9c305ce97f9f8ad532a6065ffb6081d512ef10fedfda5e271cb5',
  },
  {
    id: INTRO_MEDIA_ID_MOUNT_CARMEL,
    assetFileName: 'mount_carmel_monastery_hero.webp',
    label: 'Tu viện cổ kính trên Núi Cát Minh',
    sha256: '357babd04454ca6370355851c970b60b7e08a5679a97456c3649d92a04e93c0a',
  },
];

export const INTRO_DEFAULT_MEDIA_REFS: readonly IntroDefaultMediaRef[] = [
  {
    section: 'banner',
    slot: 'cover',
    mediaId: INTRO_MEDIA_ID_MOUNT_CARMEL,
    alt: 'Tu viện Cát Minh trên sườn Núi Cát Minh lúc bình minh',
  },
  { section: 'vietnam', slot: 'sai-gon', mediaId: INTRO_MEDIA_ID_CLOISTER, alt: 'Hình ảnh cộng đoàn Cát Minh' },
  { section: 'vietnam', slot: 'ha-noi', mediaId: INTRO_MEDIA_ID_MOUNT_CARMEL, alt: 'Hình ảnh cộng đoàn Cát Minh' },
  { section: 'vietnam', slot: 'hue', mediaId: INTRO_MEDIA_ID_CLOISTER, alt: 'Hình ảnh cộng đoàn Cát Minh' },
  { section: 'vietnam', slot: 'nha-trang', mediaId: INTRO_MEDIA_ID_MOUNT_CARMEL, alt: 'Hình ảnh cộng đoàn Cát Minh' },
  { section: 'vietnam', slot: 'tu-vien-nam', mediaId: INTRO_MEDIA_ID_SAINTS_GROUP, alt: 'Hình ảnh cộng đoàn Cát Minh' },
  { section: 'vietnam', slot: 'dong-ba', mediaId: INTRO_MEDIA_ID_SAINTS_GROUP, alt: 'Hình ảnh cộng đoàn Cát Minh' },
  { section: 'media', slot: 'figure-1', mediaId: INTRO_MEDIA_ID_CLOISTER, alt: 'Nguyện đường tĩnh lặng Cát Minh' },
  { section: 'media', slot: 'figure-2', mediaId: INTRO_MEDIA_ID_SAINTS_GROUP, alt: 'Bức họa Chư Thánh gia đình Cát Minh' },
  { section: 'media', slot: 'figure-3', mediaId: INTRO_MEDIA_ID_MOUNT_CARMEL, alt: 'Tu viện cổ kính trên Núi Cát Minh' },
];

export function findIntroDefaultMediaRef(section: string, slot: string): IntroDefaultMediaRef | undefined {
  return INTRO_DEFAULT_MEDIA_REFS.find((ref) => ref.section === section && ref.slot === slot);
}
