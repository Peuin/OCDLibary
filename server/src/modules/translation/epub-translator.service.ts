import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { posix } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ZipArchive } from 'archiver';
import { load } from 'cheerio';
import * as unzipper from 'unzipper';
import { XMLValidator } from 'fast-xml-parser';
import { TranslationService } from './translation.service';
import { DrmProtectedError } from './translation.errors';
import type { RequestUser } from '../../common/types/request-user';
import type { TranslationJob, TranslationProvider } from '../../db/schema';

const MAX_XML = 8 * 1024 * 1024;
const MAX_BOOK = 512 * 1024 * 1024;
const blocks = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,figcaption,td';
const invalid = () => new BadRequestException('Invalid or unsupported EPUB');
function safe(path: string) {
  return !!path && !path.startsWith('/') && !path.includes('\\') && !path.includes('\0') && !path.split('/').some((s) => s === '..' || s === '.');
}
async function readXml(entry?: unzipper.File) {
  if (!entry || entry.uncompressedSize > MAX_XML) throw invalid();
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const part of entry.stream()) {
    const b = Buffer.from(part);
    size += b.length;
    if (size > MAX_XML || size > entry.uncompressedSize) throw invalid();
    chunks.push(b);
  }
  const xml = Buffer.concat(chunks).toString('utf8');
  if (/<!ENTITY\b/i.test(xml) || XMLValidator.validate(xml) !== true) throw invalid();
  return load(xml, { xml: true });
}
async function translateSection($: ReturnType<typeof load>, translate?: (texts: string[]) => Promise<string[]>) {
  const leaves = $(blocks).filter((_i, el) => !$(el).find(blocks).length);
  let batch: { text: string; apply: (text: string) => void }[] = [];
  let chars = 0,
    done = 0,
    characters = 0;
  async function flush() {
    if (!batch.length || !translate) return;
    const out = await translate(batch.map((v) => v.text));
    batch.forEach((v, i) => v.apply(out[i]));
    done += batch.length;
    batch = [];
    chars = 0;
  }
  for (const block of leaves.toArray()) {
    if ($(block).closest('script,style,pre,svg,math').length || $(block).find('script,style').length) continue;
    const nodes = $(block).contents().toArray().reverse();
    const spans: { source: string; write: (s: string) => void }[] = [];
    while (nodes.length) {
      const node = nodes.pop()!;
      if (node.nodeType === 3 && 'data' in node)
        spans.push({
          source: node.data,
          write: (s) => {
            node.data = s;
          },
        });
      else if ('children' in node) for (let i = node.children.length - 1; i >= 0; --i) nodes.push(node.children[i]);
    }
    const original = spans.map((s) => s.source).join('');
    const text = original.replace(/\s+/gu, ' ').trim();
    if (!/\p{L}/u.test(text)) continue;
    const parts = splitBlock(text);
    characters += parts.reduce((n, part) => n + part.length, 0);
    if (!translate) {
      done += parts.length;
      continue;
    }
    const result: string[] = [];
    for (const [index, part] of parts.entries()) {
      if (batch.length === 80 || chars + part.length > 30000) await flush();
      chars += part.length;
      batch.push({
        text: part,
        apply: (t) => {
          result.push(t);
          if (index !== parts.length - 1) return;
          // A translation can reorder words. Keep inline tags/CFI paths and distribute the
          // translated words across their existing text nodes without interpreting them as HTML.
          const words = result.join(' ').match(/\S+\s*/gu) ?? [];
          let consumed = 0,
            previous = 0;
          for (const span of spans) {
            consumed += span.source.length;
            const end = Math.round((consumed / original.length) * words.length);
            span.write(words.slice(previous, end).join(''));
            previous = end;
          }
        },
      });
    }
  }
  await flush();
  return { segments: done, characters };
}

// Letters only Vietnamese uses: breve/horn/stroke, plus tones stacked on circumflex, breve or horn and
// hook-above/dot-below tones. Plain acute/grave/circumflex are left out because French and Portuguese use them.
const VIETNAMESE_ONLY = /[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹĩũ]/giu;
export const VIETNAMESE_RATIO = 0.02;
const SNIFF_CHARS = 16 * 1024;
const SNIFF_SECTIONS = 8;

export function vietnameseRatio(text: string) {
  const normalized = text.normalize('NFC');
  const letters = normalized.match(/\p{L}/gu)?.length ?? 0;
  if (letters < 200) return 0;
  return (normalized.match(VIETNAMESE_ONLY)?.length ?? 0) / letters;
}

function splitBlock(text: string) {
  if (text.length <= 4000) return [text];
  const chunks: string[] = [];
  let current = '';
  for (const sentence of text.match(/[^.!?。！？]+[.!?。！？]*\s*/gu) ?? [text]) {
    if (current && current.length + sentence.length > 4000) {
      chunks.push(current);
      current = '';
    }
    if (sentence.length > 4000) {
      for (let i = 0; i < sentence.length; i += 4000) chunks.push(sentence.slice(i, i + 4000));
    } else current += sentence;
  }
  if (current) chunks.push(current);
  return chunks.map((s) => s.trim()).filter(Boolean);
}

@Injectable()
export class EpubTranslatorService {
  constructor(private readonly translation: TranslationService) {}
  /** Opens the archive once and resolves the OPF plus the XHTML spine shared by estimate and write. */
  private async open(source: string) {
    const zip = await unzipper.Open.file(source);
    if (zip.files.length > 20000 || zip.files.reduce((n, f) => n + f.uncompressedSize, 0) > MAX_BOOK) throw invalid();
    const files = new Map<string, unzipper.File>();
    for (const f of zip.files) {
      if (!safe(f.path) || files.has(f.path)) throw invalid();
      files.set(f.path, f);
    }
    if (files.has('META-INF/encryption.xml')) throw new DrmProtectedError();
    const container = await readXml(files.get('META-INF/container.xml'));
    const opfPath = container('rootfile').first().attr('full-path');
    if (!opfPath) throw invalid();
    const opf = await readXml(files.get(opfPath));
    const items = new Map(
      opf('manifest > item')
        .toArray()
        .map((el) => [opf(el).attr('id'), opf(el)]),
    );
    const spine = new Set<string>();
    for (const el of opf('spine > itemref').toArray()) {
      const item = items.get(opf(el).attr('idref'));
      if (!item) throw invalid();
      if (item.attr('media-type') !== 'application/xhtml+xml') continue;
      const path = posix.join(posix.dirname(opfPath), decodeURIComponent(item.attr('href') ?? ''));
      if (!files.has(path) || !safe(path)) throw invalid();
      spine.add(path);
    }
    if (!spine.size) throw invalid();
    return { files, opf, opfPath, spine };
  }
  /** Samples about 16 KB of text from the first spine sections; never reads the whole book. */
  async looksVietnamese(source: string) {
    const { files, spine } = await this.open(source);
    let text = '';
    let sections = 0;
    for (const name of spine) {
      if (text.length >= SNIFF_CHARS || ++sections > SNIFF_SECTIONS) break;
      const $ = await readXml(files.get(name));
      text += ' ' + $('body').text().replace(/\s+/gu, ' ');
    }
    return vietnameseRatio(text.slice(0, SNIFF_CHARS)) >= VIETNAMESE_RATIO;
  }
  /** Counts the translation workload without calling a provider or writing an artifact. */
  async estimate(source: string) {
    const { files, spine } = await this.open(source);
    let totalSegments = 0,
      totalCharacters = 0;
    for (const name of spine) {
      const counted = await translateSection(await readXml(files.get(name)));
      totalSegments += counted.segments;
      totalCharacters += counted.characters;
    }
    return { totalSegments, totalCharacters };
  }
  async write(
    source: string,
    temp: string,
    job: TranslationJob,
    user: RequestUser,
    provider: TranslationProvider,
    progress: (done: number, total?: number) => Promise<void>,
  ) {
    const { files, opf, opfPath, spine } = await this.open(source);
    let total = 0,
      scanned = 0;
    for (const name of spine) {
      if (++scanned % 32 === 0) await progress(0);
      total += (await translateSection(await readXml(files.get(name)))).segments;
    }
    const language = opf('dc\\:language');
    if (language.length) language.text(job.targetLang);
    else opf('metadata').append(`<dc:language xmlns:dc="http://purl.org/dc/elements/1.1/">${job.targetLang}</dc:language>`);
    const title = opf('dc\\:title').first();
    title.text(`${title.text()} (${job.targetLang})`);
    const archive = new ZipArchive({ zlib: { level: 6 } });
    const output = pipeline(archive, createWriteStream(temp, { flags: 'wx', mode: 0o600 }));
    void output.catch(() => {});
    async function append(data: Readable | Buffer, name: string, store = false) {
      const written = once(archive, 'entry');
      archive.append(data, { name, store });
      await written;
    }
    let done = 0;
    try {
      await append(Buffer.from('application/epub+zip'), 'mimetype', true);
      await append(Buffer.from(opf.xml()), opfPath);
      for (const name of spine) {
        await progress(done, total);
        const section = await readXml(files.get(name));
        done += (
          await translateSection(section, async (texts) => {
            const result = await this.translation.translateBatch(
              user,
              { bookFileId: job.bookFileId, targetLang: job.targetLang, segments: texts.map((text, i) => ({ id: String(i), text })) },
              provider,
            );
            return result.segments.map((s) => s.text);
          })
        ).segments;
        await append(Buffer.from(section.xml()), name);
        await progress(done, total);
      }
      for (const [name, f] of files) {
        if (f.type === 'Directory' || name === 'mimetype' || name === opfPath || spine.has(name)) continue;
        let size = 0;
        const limit = new Transform({
          transform(chunk, _enc, cb) {
            size += chunk.length;
            cb(size > f.uncompressedSize ? invalid() : null, chunk);
          },
        });
        const source = f.stream();
        const copying = pipeline(source, limit);
        void copying.catch((e) => archive.destroy(e));
        await Promise.all([append(limit, name), copying]);
      }
      await archive.finalize();
      await output;
      return done;
    } catch (e) {
      archive.abort();
      archive.destroy();
      await output.catch(() => {});
      throw e;
    }
  }
}
