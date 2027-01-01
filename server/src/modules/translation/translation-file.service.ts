import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  Inject,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { lstat, mkdir, open, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Worker } from 'node:worker_threads';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import unzipper from 'unzipper';
import { Permission } from '@bookorbit/types';
import { storageConfig } from '../../config/config';
import type { ConfigType } from '@nestjs/config';
import { DB } from '../../db';
import * as schema from '../../db/schema';
import { bookTranslationFiles as files, translationFileGc as gc } from '../../db/schema';
import { BookService } from '../book/book.service';
import { AppSettingsService } from '../app-settings/app-settings.service';
import { PermissionService } from '../../common/services/permission.service';
import type { RequestUser } from '../../common/types/request-user';

const MiB = 1024 * 1024;
const MAX_EXPANDED = 500 * MiB;
const MAX_ENTRIES = 10_000;
const MAX_PARSE_MS = 30_000;
const MAX_PDF_BYTES = 100 * MiB;
const MAX_PDF_PARSE_MS = 5_000;
const MIME = { epub: 'application/epub+zip', pdf: 'application/pdf' } as const;
const FONT_OBFUSCATION = new Set(['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC']);

function invalid(errorCode = 'INVALID_DOCUMENT'): UnprocessableEntityException {
  return new UnprocessableEntityException({ errorCode, message: errorCode });
}

function safeXml(xml: string): Record<string, unknown> {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) throw invalid();
  const parsed = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    processEntities: false,
    removeNSPrefix: true,
    allowBooleanAttributes: false,
    parseTagValue: false,
    trimValues: false,
  }).parse(xml);
  if (!parsed || typeof parsed !== 'object') throw invalid();
  const normalized = normalizeXml(parsed) as Record<string, unknown>;
  const root = Object.values(normalized);
  if (root.length !== 1) throw invalid();
  return normalized;
}

function normalizeXml(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeXml);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key, child]) => key !== '?xml' && !(key === '#text' && typeof child === 'string' && child.trim() === ''))
      .map(([key, child]) => [key, normalizeXml(child)]),
  );
}

function onlyOne<T>(value: T | T[] | undefined): T | undefined {
  return Array.isArray(value) ? (value.length === 1 ? value[0] : undefined) : value;
}

function xmlAttribute(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function isNestedArchive(header: Buffer, name: string) {
  const zip =
    header.length >= 4 &&
    header[0] === 0x50 &&
    header[1] === 0x4b &&
    [
      [0x03, 0x04],
      [0x05, 0x06],
      [0x07, 0x08],
    ].some(([a, b]) => header[2] === a && header[3] === b);
  const gzip = header.length >= 2 && header[0] === 0x1f && header[1] === 0x8b;
  const sevenZip = header.subarray(0, 6).equals(Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]));
  const rar =
    header.subarray(0, 7).equals(Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x00])) ||
    header.subarray(0, 8).equals(Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00]));
  const tar = header.length >= 262 && header.subarray(257, 262).toString() === 'ustar';
  return zip || gzip || sevenZip || rar || tar || /\.(?:zip|epub|gz|tgz|tar|7z|rar)$/i.test(name);
}

function safeZipRelativePath(name: string): string {
  const normalized = name.replaceAll('\\', '/');
  if (!normalized || normalized.startsWith('/') || /^[a-z]:/i.test(normalized) || normalized.includes('\0')) throw invalid();
  const segments = normalized.split('/');
  if (segments.some((segment) => segment === '..' || segment === '.')) throw invalid();
  return normalized;
}

function safeFilename(value: string) {
  return basename(value)
    .split('')
    .map((character) =>
      character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127 || character === '"' || character === '\\' || character === '/'
        ? '_'
        : character,
    )
    .join('')
    .slice(0, 255);
}
@Injectable()
export class TranslationFileService {
  private readonly root: string;
  private readonly activeUploads = new Set<string>();
  constructor(
    @Inject(DB) private readonly db: NodePgDatabase<typeof schema>,
    private readonly books: BookService,
    private readonly permission: PermissionService,
    private readonly settings: AppSettingsService,
    @Inject(storageConfig.KEY) storage: ConfigType<typeof storageConfig>,
  ) {
    this.root = join(storage.appDataPath, 'translation-files');
  }
  private async limit() {
    return Math.min(await this.settings.getMaxUploadSizeMb(), 100) * MiB;
  }
  private async access(bookId: number, user: RequestUser) {
    await this.books.verifyBookAccess(bookId, user);
  }
  private view(row: typeof files.$inferSelect, user: RequestUser) {
    return {
      id: row.id,
      bookId: row.bookId,
      language: row.language,
      label: row.label,
      originalName: row.originalName,
      format: row.format,
      sizeBytes: row.sizeBytes,
      createdAt: row.createdAt.toISOString(),
      canDownload: this.permission.userHas(user, Permission.LibraryDownload),
      canDelete: this.permission.userHas(user, Permission.LibraryDeleteBooks),
    };
  }
  async list(bookId: number, user: RequestUser) {
    await this.access(bookId, user);
    const rows = await this.db.select().from(files).where(eq(files.bookId, bookId)).orderBy(files.language, files.createdAt);
    return {
      items: rows.map((row) => this.view(row, user)),
      canUpload: this.permission.userHas(user, Permission.LibraryUpload),
      maxBytes: await this.limit(),
    };
  }
  private async validatePdf(path: string, options: { timeoutMs?: number; workerFactory?: (data: Buffer) => Worker } = {}) {
    const fd = await open(path, 'r');
    const sig = Buffer.alloc(8);
    await fd.read(sig, 0, 8, 0);
    await fd.close();
    if (sig.subarray(0, 5).toString() !== '%PDF-') throw new UnsupportedMediaTypeException({ errorCode: 'FORMAT_MISMATCH' });
    const fileInfo = await stat(path);
    if (fileInfo.size > MAX_PDF_BYTES) throw invalid();
    const data = await readFile(path);
    const worker = (
      options.workerFactory ??
      ((workerData) =>
        new Worker(
          `const { parentPort, workerData } = require('node:worker_threads');\nconst { PDFDocument } = require('pdf-lib');\n(async () => { try { const pdf = await PDFDocument.load(Buffer.from(workerData), { ignoreEncryption: false }); parentPort.postMessage({ ok: pdf.getPageCount() > 0 }); } catch (error) { const message = String(error && error.name) + ' ' + String(error && error.message); parentPort.postMessage({ protected: /encrypted|password/i.test(message) }); } })();`,
          { eval: true, workerData, resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 } },
        ))
    )(data);
    try {
      const result = await new Promise<{ ok?: boolean; protected?: boolean }>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('PDF parser timeout')), options.timeoutMs ?? MAX_PDF_PARSE_MS);
        worker.once('message', (value: { ok?: boolean; protected?: boolean }) => {
          clearTimeout(timer);
          resolve(value);
        });
        worker.once('error', (error) => {
          clearTimeout(timer);
          const workerError = new Error(error instanceof Error ? error.message : String(error)) as Error & { code?: string };
          const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
          if (typeof code === 'string') workerError.code = code;
          reject(workerError);
        });
        worker.once('exit', (code) => {
          if (code !== 0) {
            clearTimeout(timer);
            const error = new Error(`PDF parser worker exited with code ${code}`) as Error & { code?: string };
            error.code = 'ERR_WORKER_EXIT';
            reject(error);
          }
        });
      });
      if (result.protected) throw invalid('PROTECTED_DOCUMENT');
      if (!result.ok) throw invalid();
    } catch (error) {
      if (error instanceof UnprocessableEntityException) throw error;
      if (
        error instanceof Error &&
        (error.message === 'PDF parser timeout' || (error as Error & { code?: string }).code === 'ERR_WORKER_OUT_OF_MEMORY')
      )
        throw invalid();
      if (error instanceof Error && (error as Error & { code?: string }).code === 'ERR_WORKER_EXIT')
        throw new InternalServerErrorException('PDF parser worker exited unexpectedly', { cause: error });
      throw error;
    } finally {
      await worker.terminate();
    }
  }

  private async validateEpub(path: string, limits: { maxExpanded?: number; maxEntries?: number; timeoutMs?: number } = {}) {
    const maxExpanded = limits.maxExpanded ?? MAX_EXPANDED;
    const maxEntries = limits.maxEntries ?? MAX_ENTRIES;
    const timeoutMs = limits.timeoutMs ?? MAX_PARSE_MS;
    const sig = Buffer.alloc(4);
    const fd = await open(path, 'r');
    await fd.read(sig, 0, 4, 0);
    await fd.close();
    if (sig[0] !== 0x50 || sig[1] !== 0x4b) throw new UnsupportedMediaTypeException({ errorCode: 'FORMAT_MISMATCH' });
    let zip: Awaited<ReturnType<typeof unzipper.Open.file>>;
    let openTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      zip = await Promise.race([
        unzipper.Open.file(path),
        new Promise<never>((_, reject) => {
          openTimer = setTimeout(() => reject(invalid()), MAX_PARSE_MS);
        }),
      ]);
    } catch {
      throw invalid();
    } finally {
      if (openTimer) clearTimeout(openTimer);
    }
    if (zip.files.length > maxEntries) throw invalid();
    const names = new Set<string>();
    const filePaths = new Set<string>();
    const contents = new Map<string, Buffer>();
    let expanded = 0;
    let retainedXmlBytes = 0;
    const active = new Set<NodeJS.ReadableStream>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scan = async () => {
      for (const entry of zip.files) {
        const name = safeZipRelativePath(entry.path);
        const canonical = name.replace(/\/+$/u, '').normalize('NFC').toLocaleLowerCase('en-US');
        const mode = (entry.externalFileAttributes >>> 16) & 0o170000;
        if (names.has(canonical) || mode === 0o120000 || (mode && mode !== 0o100000 && mode !== 0o040000)) throw invalid();
        names.add(canonical);
        if (entry.type === 'Directory' || name.endsWith('/')) continue;
        filePaths.add(canonical);
        const collect =
          name === 'mimetype' ||
          name === 'META-INF/container.xml' ||
          name.toLowerCase() === 'meta-inf/encryption.xml' ||
          name.toLowerCase().endsWith('.opf');
        const parts: Buffer[] = [];
        const headerParts: Buffer[] = [];
        let headerBytes = 0;
        let entryBytes = 0;
        const stream = entry.stream();
        active.add(stream);
        try {
          for await (const raw of stream) {
            const chunk = Buffer.from(raw as Buffer);
            entryBytes += chunk.length;
            expanded += chunk.length;
            if (expanded > maxExpanded) throw invalid();
            if (collect) {
              retainedXmlBytes += chunk.length;
              if (entryBytes > 4 * MiB || retainedXmlBytes > 12 * MiB) throw invalid();
              parts.push(chunk);
            }
            if (headerBytes < 512) {
              const prefix = chunk.subarray(0, 512 - headerBytes);
              headerParts.push(prefix);
              headerBytes += prefix.length;
            }
          }
        } finally {
          active.delete(stream);
        }
        if (entryBytes !== entry.uncompressedSize) throw invalid();
        if (isNestedArchive(Buffer.concat(headerParts, headerBytes), name)) throw invalid();
        if (collect) contents.set(name, Buffer.concat(parts));
      }
    };
    try {
      await Promise.race([
        scan(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            for (const stream of active)
              (stream as NodeJS.ReadableStream & { destroy?: (error: Error) => void }).destroy?.(new Error('EPUB parser timeout'));
            reject(invalid());
          }, timeoutMs);
        }),
      ]);
    } catch (error) {
      if (error instanceof UnprocessableEntityException) throw error;
      throw invalid();
    } finally {
      if (timer) clearTimeout(timer);
    }

    const mimetype = contents.get('mimetype');
    const container = contents.get('META-INF/container.xml');
    if (
      !mimetype ||
      !container ||
      zip.files[0]?.path !== 'mimetype' ||
      zip.files[0]?.compressionMethod !== 0 ||
      mimetype.toString('utf8') !== 'application/epub+zip'
    )
      throw invalid();
    const encryption = [...contents].find(([name]) => name.toLowerCase() === 'meta-inf/encryption.xml')?.[1];
    if (encryption) {
      const parsed = safeXml(encryption.toString('utf8'));
      const encryptionNode = parsed.encryption as Record<string, unknown> | undefined;
      const entries = encryptionNode?.EncryptedData;
      const encryptionRows = (Array.isArray(entries) ? entries : entries ? [entries] : []) as Array<Record<string, unknown>>;
      if (!encryptionNode || Object.keys(encryptionNode).some((key) => key !== 'EncryptedData') || !encryptionRows.length)
        throw invalid('PROTECTED_DOCUMENT');
      for (const row of encryptionRows) {
        if (Object.keys(row).some((key) => !['EncryptionMethod', 'CipherData'].includes(key))) throw invalid('PROTECTED_DOCUMENT');
        const method = row.EncryptionMethod as Record<string, unknown> | undefined;
        const ref = row.CipherData as Record<string, unknown> | undefined;
        const algorithm = xmlAttribute(method?.['@_Algorithm']);
        const cipherRef = ref?.CipherReference as Record<string, unknown> | undefined;
        const uri = xmlAttribute(cipherRef?.['@_URI']);
        let fontPath: string;
        try {
          if (/^[a-z][a-z\d+.-]*:/i.test(uri) || uri.startsWith('//') || uri.includes('?') || uri.includes('#')) throw invalid('PROTECTED_DOCUMENT');
          fontPath = safeZipRelativePath(decodeURIComponent(uri));
        } catch {
          throw invalid('PROTECTED_DOCUMENT');
        }
        if (
          !method ||
          !cipherRef ||
          Object.keys(ref ?? {}).some((key) => key !== 'CipherReference') ||
          Object.keys(cipherRef).some((key) => key !== '@_URI') ||
          !FONT_OBFUSCATION.has(algorithm) ||
          !/\.(?:otf|ttf)$/i.test(fontPath) ||
          !filePaths.has(fontPath.normalize('NFC').toLocaleLowerCase('en-US'))
        )
          throw invalid('PROTECTED_DOCUMENT');
      }
    }
    const containerDoc = safeXml(container.toString('utf8'));
    const rootfiles = ((containerDoc.container as Record<string, unknown> | undefined)?.rootfiles as Record<string, unknown> | undefined)?.rootfile;
    const rootfile = onlyOne(rootfiles as Record<string, unknown> | Record<string, unknown>[] | undefined);
    const rootPath = typeof rootfile?.['@_full-path'] === 'string' ? safeZipRelativePath(rootfile['@_full-path'] as string) : '';
    if (!rootPath || rootfile?.['@_media-type'] !== 'application/oebps-package+xml') throw invalid();
    const opfContent = contents.get(rootPath);
    if (!opfContent) throw invalid();
    const opfDoc = safeXml(opfContent.toString('utf8'));
    const pkg = opfDoc.package as Record<string, unknown> | undefined;
    const manifest = pkg?.manifest as Record<string, unknown> | undefined;
    const spine = pkg?.spine as Record<string, unknown> | undefined;
    if (!pkg || !manifest || !spine) throw invalid();
    const itemNodes = manifest.item;
    const items = (Array.isArray(itemNodes) ? itemNodes : itemNodes ? [itemNodes] : []) as Array<Record<string, unknown>>;
    const itemrefsRaw = spine.itemref;
    const itemrefs = (Array.isArray(itemrefsRaw) ? itemrefsRaw : itemrefsRaw ? [itemrefsRaw] : []) as Array<Record<string, unknown>>;
    const itemById = new Map(items.map((item) => [xmlAttribute(item['@_id']), item]));
    if (!itemrefs.length) throw invalid();
    const opfDir = rootPath.includes('/') ? rootPath.slice(0, rootPath.lastIndexOf('/') + 1) : '';
    for (const ref of itemrefs) {
      const item = itemById.get(xmlAttribute(ref['@_idref']));
      if (!item || typeof item['@_href'] !== 'string') throw invalid();
      let href: string;
      try {
        href = decodeURIComponent((item['@_href'] as string).split(/[?#]/u, 1)[0]);
      } catch {
        throw invalid();
      }
      if (!href || !filePaths.has(safeZipRelativePath(`${opfDir}${href}`).normalize('NFC').toLocaleLowerCase('en-US'))) throw invalid();
    }
  }

  private async validate(path: string, format: 'epub' | 'pdf') {
    if (format === 'pdf') return this.validatePdf(path);
    return this.validateEpub(path);
  }
  async upload(
    bookId: number,
    user: RequestUser,
    filename: string,
    contentType: string,
    language: string,
    label: string | undefined,
    stream: NodeJS.ReadableStream,
  ) {
    await this.access(bookId, user);
    if (language.trim().length > 35 || (label !== undefined && label.trim().length > 160)) throw new BadRequestException({ code: 'INVALID_FIELDS' });
    let locale: string;
    try {
      locale = new Intl.Locale(language.trim()).toString();
    } catch {
      throw new BadRequestException({ code: 'INVALID_LANGUAGE' });
    }
    const format = extname(filename).slice(1).toLowerCase();
    if (format !== 'epub' && format !== 'pdf') throw new UnsupportedMediaTypeException({ errorCode: 'FORMAT_MISMATCH' });
    if (contentType !== 'application/octet-stream' && contentType !== MIME[format])
      throw new UnsupportedMediaTypeException({ errorCode: 'FORMAT_MISMATCH', message: 'Declared MIME type does not match the file extension' });
    const [bookRow] = await this.db
      .select({ allowedFormats: schema.libraries.allowedFormats })
      .from(schema.books)
      .innerJoin(schema.libraries, eq(schema.books.libraryId, schema.libraries.id))
      .where(eq(schema.books.id, bookId))
      .limit(1);
    const allowedFormats = (bookRow?.allowedFormats ?? []).map((item) => item.trim().toLowerCase()).filter(Boolean);
    if (allowedFormats.length && !allowedFormats.includes(format)) throw new UnsupportedMediaTypeException({ errorCode: 'FORMAT_MISMATCH' });
    await mkdir(this.root, { recursive: true, mode: 0o750 });
    const rootInfo = await lstat(this.root);
    if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new BadRequestException('Invalid translation storage root');
    const dir = join(this.root, String(bookId));
    await mkdir(dir, { recursive: true, mode: 0o750 });
    const dirInfo = await lstat(dir);
    if (!dirInfo.isDirectory() || dirInfo.isSymbolicLink()) throw new BadRequestException('Invalid translation storage directory');
    const stage = join(dir, `.${randomUUID()}.upload`);
    this.activeUploads.add(stage);
    const hash = createHash('sha256');
    let bytes = 0;
    const max = await this.limit();
    const meter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        bytes += chunk.length;
        if (bytes > max) return callback(new PayloadTooLargeException({ errorCode: 'TOO_LARGE' }));
        hash.update(chunk);
        callback(null, chunk);
      },
    });
    try {
      await pipeline(stream, meter, createWriteStream(stage, { flags: 'wx', mode: 0o640 }));
      if ((stream as NodeJS.ReadableStream & { truncated?: boolean }).truncated) throw new PayloadTooLargeException({ errorCode: 'TOO_LARGE' });
      if (!bytes) throw new BadRequestException('Empty file');
      await this.validate(stage, format);
      await this.access(bookId, user);
      const sha256 = hash.digest('hex');
      const dup = await this.db
        .select({ id: files.id })
        .from(files)
        .where(and(eq(files.bookId, bookId), eq(files.sha256, sha256)))
        .limit(1);
      if (dup.length) throw new ConflictException({ errorCode: 'DUPLICATE' });
      const id = randomUUID();
      const key = `${id}.${format}`;
      const finalPath = join(dir, key);
      this.activeUploads.add(finalPath);
      let moved = false;
      try {
        const row = await this.db.transaction(async (tx) => {
          const [inserted] = await tx
            .insert(files)
            .values({
              id,
              bookId,
              uploadedBy: user.id,
              language: locale,
              label: label?.trim() || null,
              originalName: safeFilename(filename),
              format,
              sizeBytes: bytes,
              sha256,
              storageKey: key,
            })
            .returning();
          await rename(stage, finalPath);
          moved = true;
          return inserted;
        });
        return this.view(row, user);
      } catch (error) {
        // A connection can fail after PostgreSQL committed. Only remove the renamed file when
        // a fresh read proves the row is absent; on a second DB failure leave it for the GC sweep.
        let committed: typeof files.$inferSelect | undefined;
        try {
          [committed] = await this.db
            .select()
            .from(files)
            .where(and(eq(files.id, id), eq(files.bookId, bookId)))
            .limit(1);
        } catch {
          committed = undefined;
          if (moved) throw error;
        }
        if (committed) return this.view(committed, user);
        if (moved) await rm(finalPath, { force: true });
        if ((error as { code?: string }).code === '23505') throw new ConflictException({ errorCode: 'DUPLICATE' });
        throw error;
      } finally {
        this.activeUploads.delete(finalPath);
      }
    } catch (error) {
      await rm(stage, { force: true });
      throw error;
    } finally {
      this.activeUploads.delete(stage);
    }
  }
  async resolve(bookId: number, id: string, user: RequestUser) {
    await this.access(bookId, user);
    const [row] = await this.db
      .select()
      .from(files)
      .where(and(eq(files.id, id), eq(files.bookId, bookId)));
    if (!row || !/^[0-9a-f-]{36}\.(epub|pdf)$/.test(row.storageKey)) throw new NotFoundException();
    const path = join(this.root, String(bookId), row.storageKey);
    const info = await lstat(path).catch(() => null);
    if (!info?.isFile() || info.isSymbolicLink()) throw new NotFoundException();
    return { row, path, size: info.size, mime: MIME[row.format as 'epub' | 'pdf'] };
  }
  async remove(bookId: number, id: string, user: RequestUser) {
    await this.access(bookId, user);
    const result = await this.db
      .delete(files)
      .where(and(eq(files.id, id), eq(files.bookId, bookId)))
      .returning({ id: files.id });
    if (!result.length) throw new NotFoundException();
  }
  async collectGarbage() {
    const items = await this.db
      .select()
      .from(gc)
      .where(sql`${gc.availableAt} <= now()`)
      .orderBy(gc.id)
      .limit(100);
    for (const item of items) {
      try {
        const target = this.gcPath(item.storageKey);
        const rootInfo = await lstat(this.root);
        const parentInfo = await lstat(join(this.root, item.storageKey.split('/')[0]));
        if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink() || !parentInfo.isDirectory() || parentInfo.isSymbolicLink())
          throw new Error('Translation GC directory is unsafe');
        await rm(target, { force: true });
        await this.db.delete(gc).where(eq(gc.id, item.id));
      } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
          await this.db.delete(gc).where(eq(gc.id, item.id));
          continue;
        }
        await this.db
          .update(gc)
          .set({ attempts: sql`${gc.attempts} + 1`, availableAt: new Date(Date.now() + Math.min(3600, 2 ** item.attempts) * 1000) })
          .where(eq(gc.id, item.id));
      }
    }
  }

  private gcPath(storageKey: string) {
    const normalized = storageKey.replaceAll('\\', '/');
    const parts = normalized.split('/');
    if (parts.length !== 2 || !/^\d+$/.test(parts[0]) || !/^[0-9a-f-]{36}\.(?:epub|pdf)$/.test(parts[1]))
      throw new Error('Invalid translation GC storage key');
    const target = resolve(this.root, parts[0], parts[1]);
    const rel = relative(this.root, target);
    if (isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`)) throw new Error('Translation GC path escaped storage root');
    return target;
  }

  /** Remove stale stages and DB-orphaned files. The 24-hour age guard avoids racing uploads on other instances. */
  async collectOrphans(now = Date.now()) {
    const referenced = await this.db.select({ bookId: files.bookId, storageKey: files.storageKey }).from(files);
    const live = new Set(referenced.map((item) => `${item.bookId}/${item.storageKey}`));
    const staleBefore = now - 24 * 60 * 60 * 1000;
    const books = await readdir(this.root, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) =>
      error.code === 'ENOENT' ? [] : Promise.reject(error),
    );
    for (const bookDir of books) {
      if (!bookDir.isDirectory() || !/^\d+$/.test(bookDir.name)) continue;
      const dir = join(this.root, bookDir.name);
      const entries = await readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const path = join(dir, entry.name);
        if (this.activeUploads.has(path)) continue;
        const info = await lstat(path).catch(() => null);
        if (!info?.isFile() || info.mtimeMs > staleBefore) continue;
        const key = `${bookDir.name}/${entry.name}`;
        if (entry.name.startsWith('.') && entry.name.endsWith('.upload')) {
          await rm(path, { force: true });
        } else if (/^[0-9a-f-]{36}\.(?:epub|pdf)$/.test(entry.name) && !live.has(key)) {
          await rm(path, { force: true });
        }
      }
    }
  }
}
