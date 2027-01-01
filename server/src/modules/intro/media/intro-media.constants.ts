import { MAX_HOA_THIEN_LIEN_IMAGE_BYTES } from '@bookorbit/types';

export const INTRO_MEDIA_MAX_BYTES = MAX_HOA_THIEN_LIEN_IMAGE_BYTES;
export const INTRO_MEDIA_MAX_INPUT_PIXELS = 40_000_000;
export const INTRO_MEDIA_MAX_EDGE_PX = 12_000;
export const INTRO_MEDIA_OUTPUT_EDGE_PX = 2_560;
export const INTRO_MEDIA_UPLOAD_RATE_LIMIT = 10;
export const INTRO_MEDIA_UPLOAD_RATE_WINDOW_MS = 60_000;
export const INTRO_MEDIA_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const INTRO_MEDIA_STORED_FILE_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|gif)$/i;
