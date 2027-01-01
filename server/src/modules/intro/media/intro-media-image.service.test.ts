import { PayloadTooLargeException, UnprocessableEntityException, UnsupportedMediaTypeException } from '@nestjs/common';
import sharp from 'sharp';
import { deflateSync } from 'zlib';

import { IntroMediaImageService } from './intro-media-image.service';

const ANIMATED_WEBP_BASE64 =
  'UklGRsQAAABXRUJQVlA4WAoAAAACAAAAAwAAAwAAQU5JTQYAAAAAAAAAAABBTk1GSgAAAAAAAAAAAAMAAAMAAGQAAAJWUDggMgAAADABAJ0BKgQABAABQCYloAADcAD+8ut///mwP/bz/wR6Af//0uD//pcH//S4P/SkAAAAQU5NRkYAAAAAAAAAAAADAAADAABkAAAAVlA4IC4AAAA0AQCdASoEAAQAAAAmJaAAA3AA/vtV4///S4P/+lwf/9Lg/9Lg//rV5Vesq6AA';

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBytes = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(pngCrc32(Buffer.concat([typeBytes, data])));
  return Buffer.concat([length, typeBytes, data, crc]);
}

function pngCrc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function solidPng(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.alloc(1 + width * 3);
  const rows = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(rows, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

async function png(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: '#704820' } })
    .png()
    .toBuffer();
}

describe('IntroMediaImageService', () => {
  const service = new IntroMediaImageService();

  it('accepts a static jpeg, auto-orients, bounds the long edge, strips metadata and encodes webp', async () => {
    const source = await sharp({ create: { width: 3000, height: 1000, channels: 3, background: '#806040' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();

    const processed = await service.process(source, 'jpeg');
    const metadata = await sharp(processed.bytes).metadata();

    expect([processed.width, processed.height]).toEqual([853, 2560]);
    expect(metadata.format).toBe('webp');
    expect(metadata.exif).toBeUndefined();
    expect(processed.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('accepts a static webp input and re-encodes it as the stored webp copy', async () => {
    const source = await sharp({ create: { width: 120, height: 80, channels: 3, background: '#806040' } })
      .webp()
      .toBuffer();

    const processed = await service.process(source, 'webp');

    expect([processed.width, processed.height]).toEqual([120, 80]);
    await expect(sharp(processed.bytes).metadata()).resolves.toMatchObject({ format: 'webp' });
  });

  it('does not enlarge a small image', async () => {
    const source = await png(100, 50);
    const processed = await service.process(source, 'png');
    expect([processed.width, processed.height]).toEqual([100, 50]);
  });

  it('rejects a declared mime type that does not match the binary signature', async () => {
    const source = await png(20, 20);
    await expect(service.process(source, 'jpeg')).rejects.toBeInstanceOf(UnsupportedMediaTypeException);
  });

  it('rejects an empty file as invalid image data', async () => {
    await expect(service.process(Buffer.alloc(0), 'png')).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('rejects corrupt or truncated image bytes', async () => {
    const source = await png(20, 20);
    await expect(service.process(source.subarray(0, Math.max(8, source.length - 16)), 'png')).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('rejects svg input', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
    await expect(service.process(svg, 'png')).rejects.toBeInstanceOf(UnsupportedMediaTypeException);
  });

  it('rejects gif input before decoding', async () => {
    const gif = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(32)]);
    await expect(service.process(gif, 'webp')).rejects.toBeInstanceOf(UnsupportedMediaTypeException);
  });

  it('rejects animated or multipage webp input', async () => {
    const animated = Buffer.from(ANIMATED_WEBP_BASE64, 'base64');
    await expect(service.process(animated, 'webp')).rejects.toBeInstanceOf(UnsupportedMediaTypeException);
  });

  it('rejects images over 40 million pixels', async () => {
    const source = solidPng(7000, 6000);
    await expect(service.inspect(source, 'png')).rejects.toBeInstanceOf(PayloadTooLargeException);
  });

  it('rejects an edge over 12000 pixels', async () => {
    const source = solidPng(12001, 1);
    await expect(service.inspect(source, 'png')).rejects.toBeInstanceOf(PayloadTooLargeException);
  });
});
