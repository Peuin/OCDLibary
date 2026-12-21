import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { ZipArchive } from 'archiver';
import { load } from 'cheerio';
import * as unzipper from 'unzipper';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EpubTranslatorService } from './epub-translator.service';
import { DrmProtectedError } from './translation.errors';
import type { BatchDto } from './dto/translation.dto';
import type { TranslationJob, TranslationProvider } from '../../db/schema';
import type { RequestUser } from '../../common/types/request-user';

describe('EPUB conversion', () => {
  let dir: string;
  const job = { bookFileId: 7, targetLang: 'vi' } as TranslationJob;
  const user = {} as RequestUser,
    p = {} as TranslationProvider;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'forge-translation-test-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });
  async function fixture(body = '<p>Hello <em>there</em></p>') {
    const path = join(dir, 'source.epub');
    const zip = new ZipArchive();
    const closed = pipeline(zip, createWriteStream(path));
    zip.append('<container><rootfile full-path="OPS/book.opf"/></container>', { name: 'META-INF/container.xml' });
    zip.append(
      '<package><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Book</dc:title><dc:language>en</dc:language></metadata><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/><item id="b" href="b.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="b"/><itemref idref="a"/></spine></package>',
      { name: 'OPS/book.opf' },
    );
    zip.append('<html><body><p>Second</p></body></html>', { name: 'OPS/a.xhtml' });
    zip.append(`<html><body><blockquote>${body}</blockquote><p>123</p></body></html>`, { name: 'OPS/b.xhtml' });
    zip.append(Buffer.from([12, 42, 0, 1]), { name: 'OPS/image.png' });
    await zip.finalize();
    await closed;
    return path;
  }
  const mockTranslation = () => ({
    translateBatch: vi.fn((_user, dto: BatchDto) => Promise.resolve({ segments: dto.segments.map((s) => ({ ...s, text: 'Translated <value>' })) })),
  });
  it('samples spine text to recognise a Vietnamese book without metadata', async () => {
    const service = new EpubTranslatorService(mockTranslation() as never);
    const vietnamese = '<p>Con đường làng ướt đẫm sau cơn mưa, những hàng tre nghiêng mình theo gió và ông lão chậm rãi bước ra hiên nhà.</p>'.repeat(
      4,
    );
    expect(await service.looksVietnamese(await fixture(vietnamese))).toBe(true);
    await rm(join(dir, 'source.epub'));
    const english =
      '<p>The village road was wet after the rain, the bamboo leaned in the wind and the old man walked slowly onto the porch.</p>'.repeat(4);
    expect(await service.looksVietnamese(await fixture(english))).toBe(false);
  });
  it('writes spine order, preserves inline tags and binary assets, escapes translation and updates OPF', async () => {
    const source = await fixture(),
      out = join(dir, 'out.epub');
    const translation = mockTranslation();
    const progress = vi.fn();
    expect(await new EpubTranslatorService(translation as never).write(source, out, job, user, p, progress)).toBe(2);
    expect(translation.translateBatch.mock.calls.map(([, dto]) => dto.segments[0].text)).toEqual(['Hello there', 'Second']);
    expect(progress.mock.calls.map(([n]) => n)).toEqual([0, 1, 1, 2]);
    const { files } = await unzipper.Open.file(out);
    const read = (name: string) => files.find((f) => f.path === name)!.buffer();
    expect(files[0].path).toBe('mimetype');
    expect(await read('OPS/image.png')).toEqual(Buffer.from([12, 42, 0, 1]));
    const x = load((await read('OPS/b.xhtml')).toString(), { xml: true });
    expect(x('blockquote p').text()).toBe('Translated <value>');
    expect(x('p em')).toHaveLength(1);
    expect(x('value')).toHaveLength(0);
    expect(x('p').last().text()).toBe('123');
    const opf = load((await read('OPS/book.opf')).toString(), { xml: true });
    expect(opf('dc\\:language').text()).toBe('vi');
    expect(opf('dc\\:title').text()).toBe('Book (vi)');
  });
  it('estimates segments and characters without calling a provider or writing an artifact', async () => {
    const source = await fixture();
    const translation = mockTranslation();
    const result = await new EpubTranslatorService(translation as never).estimate(source);
    expect(result).toEqual({ totalSegments: 2, totalCharacters: 17 });
    expect(translation.translateBatch).not.toHaveBeenCalled();
  });
  it('rejects a DRM-protected EPUB with a dedicated error', async () => {
    const path = join(dir, 'drm.epub');
    const zip = new ZipArchive();
    const closed = pipeline(zip, createWriteStream(path));
    zip.append('<encryption/>', { name: 'META-INF/encryption.xml' });
    await zip.finalize();
    await closed;
    await expect(
      new EpubTranslatorService(mockTranslation() as never).write(path, join(dir, 'drm.part'), job, user, p, vi.fn()),
    ).rejects.toBeInstanceOf(DrmProtectedError);
  });
  it('stops before requesting another section after cancellation', async () => {
    const source = await fixture();
    const translation = mockTranslation();
    await expect(
      new EpubTranslatorService(translation as never).write(source, join(dir, 'cancel.part'), job, user, p, (n) =>
        n ? Promise.reject(new Error('cancelled')) : Promise.resolve(),
      ),
    ).rejects.toThrow('cancelled');
    expect(translation.translateBatch).toHaveBeenCalledTimes(1);
  });
});
