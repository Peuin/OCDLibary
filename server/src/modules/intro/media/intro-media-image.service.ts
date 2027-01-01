import { Injectable, PayloadTooLargeException, UnprocessableEntityException, UnsupportedMediaTypeException } from '@nestjs/common';
import { createHash } from 'crypto';
import sharp from 'sharp';

import { INTRO_MEDIA_MAX_BYTES, INTRO_MEDIA_MAX_EDGE_PX, INTRO_MEDIA_MAX_INPUT_PIXELS, INTRO_MEDIA_OUTPUT_EDGE_PX } from './intro-media.constants';
import type { IntroImageFormat, ProcessedIntroImage } from './intro-media.types';

const MIME_TYPES: Record<IntroImageFormat, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

interface InspectedImage {
  format: IntroImageFormat;
  width: number;
  height: number;
}

@Injectable()
export class IntroMediaImageService {
  async process(bytes: Buffer, declaredFormat: IntroImageFormat): Promise<ProcessedIntroImage> {
    const inspected = await this.inspect(bytes, declaredFormat);
    try {
      const output = await sharp(bytes, { failOn: 'error', limitInputPixels: false })
        .rotate()
        .resize(INTRO_MEDIA_OUTPUT_EDGE_PX, INTRO_MEDIA_OUTPUT_EDGE_PX, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 84 })
        .toBuffer({ resolveWithObject: true });
      return {
        bytes: output.data,
        width: output.info.width,
        height: output.info.height,
        sha256: createHash('sha256').update(output.data).digest('hex'),
        format: inspected.format,
      };
    } catch {
      throw new UnprocessableEntityException('Invalid image file');
    }
  }

  async inspectPackagedWebp(bytes: Buffer): Promise<{ width: number; height: number; sha256: string }> {
    const inspected = await this.inspect(bytes, 'webp');
    return { width: inspected.width, height: inspected.height, sha256: createHash('sha256').update(bytes).digest('hex') };
  }

  async inspect(bytes: Buffer, declaredFormat: IntroImageFormat): Promise<InspectedImage> {
    if (bytes.length === 0) throw new UnprocessableEntityException('File is empty');
    if (bytes.length > INTRO_MEDIA_MAX_BYTES) throw new PayloadTooLargeException('Image exceeds 20 MB limit');
    const actualFormat = sniffImageFormat(bytes);
    if (actualFormat === 'gif') throw new UnsupportedMediaTypeException('GIF images are not supported');
    if (!actualFormat) throw new UnsupportedMediaTypeException('Only JPEG, PNG and static WebP images are supported');
    if (actualFormat !== declaredFormat) throw new UnsupportedMediaTypeException('Declared image type does not match file content');

    let metadata: sharp.Metadata;
    try {
      metadata = await sharp(bytes, { failOn: 'error', limitInputPixels: false }).metadata();
    } catch {
      throw new UnprocessableEntityException('Invalid image file');
    }
    if (metadata.format !== actualFormat) throw new UnsupportedMediaTypeException('Declared image type does not match file content');
    if ((metadata.pages ?? 1) !== 1) throw new UnsupportedMediaTypeException('Animated or multipage images are not supported');

    const width = metadata.autoOrient.width || metadata.width || 0;
    const height = metadata.autoOrient.height || metadata.height || 0;
    if (!width || !height) throw new UnprocessableEntityException('Invalid image dimensions');
    if (width * height > INTRO_MEDIA_MAX_INPUT_PIXELS) throw new PayloadTooLargeException('Image exceeds 40 megapixel limit');
    if (width > INTRO_MEDIA_MAX_EDGE_PX || height > INTRO_MEDIA_MAX_EDGE_PX) {
      throw new PayloadTooLargeException('Image exceeds 12000 pixel edge limit');
    }
    return { format: actualFormat, width, height };
  }

  formatForMimeType(mimeType: string | undefined): IntroImageFormat | null {
    const normalized = mimeType?.trim().toLowerCase();
    for (const [format, mime] of Object.entries(MIME_TYPES)) {
      if (mime === normalized) return format as IntroImageFormat;
    }
    return null;
  }
}

function sniffImageFormat(bytes: Buffer): IntroImageFormat | 'gif' | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (bytes.length >= 6 && (bytes.toString('ascii', 0, 6) === 'GIF87a' || bytes.toString('ascii', 0, 6) === 'GIF89a')) return 'gif';
  return null;
}
