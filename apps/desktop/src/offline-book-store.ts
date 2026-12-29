import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, rename, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { isBookChapterCheckpoint } from './protocol';

export type OfflineBookOwner = { origin: string; account: string };

type ChapterEntry = { href: string; publicationTitle: string; chapterTitle: string };
type ChapterRecord = { entry: ChapterEntry; manifest: unknown; checksum: string };
type StoredChapter = ChapterRecord & { modified: number; instance: string };
type Scope = { directory: string; owner: OfflineBookOwner };

const maximumChapters = 8;
const maximumDocumentBytes = 2 * 1024 * 1024;
const maximumEncodedBytes = Math.ceil(maximumDocumentBytes / 3) * 4;
const maximumFileBytes = 3 * 1024 * 1024;
const hostedId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const digest = /^[0-9a-f]{64}$/u;
const pendingWrites = new Map<string, Promise<void>>();

export class OfflineBookStore {
  private readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
  }

  async read(owner: OfflineBookOwner, href: string): Promise<unknown | null> {
    return (await this.find(this.scope(owner), href))?.manifest ?? null;
  }

  /** Keep the last authority check and the selected record in the same queue as replacement and removal. */
  async inspect(owner: OfflineBookOwner, href: string, current: () => Promise<boolean>) {
    const scope = this.scope(owner);
    return inOrder(scope, async () => {
      const copy = await this.find(scope, href);
      if (!(await current())) return;
      return copy ? { chapter: copy.entry, instance: copy.instance } : null;
    });
  }

  private async find(scope: Scope, href: string) {
    requireExactHref(href);
    if (!(await this.available(scope))) return null;
    for (const path of slots(scope)) {
      const chapter = await readSlot(scope, path);
      if (chapter?.entry.href === href) return chapter;
    }
    return null;
  }

  async list(owner: OfflineBookOwner): Promise<{ chapters: ChapterEntry[] }> {
    const scope = this.scope(owner);
    const chapters: Pick<StoredChapter, 'entry' | 'modified'>[] = [];
    if (await this.available(scope)) {
      for (const path of slots(scope)) {
        const chapter = await readSlot(scope, path);
        if (chapter) chapters.push({ entry: chapter.entry, modified: chapter.modified });
      }
    }
    chapters.sort((first, second) => second.modified - first.modified);
    return { chapters: chapters.map(({ entry }) => entry) };
  }

  async store(
    owner: OfflineBookOwner,
    href: string,
    manifest: unknown,
    beforeCommit?: () => Promise<void>,
  ): Promise<void> {
    const scope = this.scope(owner);
    requireExactHref(href);
    const payload = JSON.stringify({ owner: scope.owner, href, manifest });
    const record = JSON.stringify({ version: 1, checksum: sha256(payload), payload: JSON.parse(payload) });
    if (Buffer.byteLength(record) > maximumFileBytes || !decodeRecord(scope, record))
      throw new TypeError('Invalid offline chapter.');

    await inOrder(scope, async () => {
      await mkdir(this.root, { recursive: true, mode: 0o700 });
      if (!(await fileInfo(this.root))?.isDirectory()) throw new Error('The offline chapter store is unavailable.');
      await mkdir(scope.directory, { recursive: true, mode: 0o700 });
      if (!(await this.available(scope))) throw new Error('The offline chapter store is unavailable.');

      let available: string | undefined;
      for (const path of slots(scope)) {
        const previous = await readSlot(scope, path);
        if (previous?.entry.href === href) {
          await replaceFile(scope, path, record, beforeCommit);
          return;
        }
        if (previous === null && !available) {
          const info = await fileInfo(path);
          if (!info || info.isFile()) available = path;
        }
      }
      if (!available) throw new RangeError('The offline chapter library is full.');
      await replaceFile(scope, available, record, beforeCommit);
    });
  }

  async remove(owner: OfflineBookOwner, href: string, beforeCommit?: () => Promise<void>): Promise<void> {
    const scope = this.scope(owner);
    requireExactHref(href);
    await inOrder(scope, async () => {
      if (!(await this.available(scope))) return;
      for (const path of slots(scope)) {
        if ((await readSlot(scope, path))?.entry.href === href) {
          await beforeCommit?.();
          await unlink(path).catch(ignoreMissing);
          return;
        }
      }
    });
  }

  private scope({ origin, account }: OfflineBookOwner): Scope {
    const url = URL.parse(origin);
    if (!url || url.origin !== origin || (url.protocol !== 'https:' && url.protocol !== 'http:'))
      throw new TypeError('Invalid offline chapter origin.');
    if (account !== 'anonymous' && (typeof account !== 'string' || !digest.test(account)))
      throw new TypeError('Invalid offline chapter account.');
    return {
      directory: join(this.root, sha256(JSON.stringify([origin, account]))),
      owner: { origin, account },
    };
  }

  private async available({ directory }: Scope): Promise<boolean> {
    if (!(await fileInfo(this.root))?.isDirectory()) return false;
    return (await fileInfo(directory))?.isDirectory() ?? false;
  }
}

function requireExactHref(href: unknown): asserts href is string {
  if (!isBookChapterCheckpoint(href) || href.length > 1024)
    throw new TypeError('An exact offline chapter link is required.');
}

function slots({ directory }: Scope): string[] {
  return Array.from({ length: maximumChapters }, (_, slot) => join(directory, `chapter-${slot}.json`));
}

function inOrder<T>({ directory }: Scope, operation: () => Promise<T>): Promise<T> {
  const result = (pendingWrites.get(directory) ?? Promise.resolve()).then(operation);
  const settled = result.then(
    () => {},
    () => {},
  );
  pendingWrites.set(directory, settled);
  return result.finally(() => {
    if (pendingWrites.get(directory) === settled) pendingWrites.delete(directory);
  });
}

function ignoreMissing(error: unknown): undefined {
  if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'ENOENT') throw error;
  return undefined;
}

function fileInfo(path: string) {
  return lstat(path).catch(ignoreMissing);
}

// An unreadable regular slot may still hold a valid chapter. Scan the other slots and leave that file intact.
async function readSlot(scope: Scope, path: string): Promise<StoredChapter | null | undefined> {
  if (!(await fileInfo(path))?.isFile()) return null;
  try {
    return await readRegularSlot(scope, path);
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error)) throw error;
    if (error.code === 'ENOENT' || error.code === 'ELOOP') return null;
    if (error.code === 'EACCES' || error.code === 'EPERM' || error.code === 'EIO') return;
    throw error;
  }
}

async function readRegularSlot(scope: Scope, path: string): Promise<StoredChapter | null> {
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const info = await file.stat();
    const pathInfo = await fileInfo(path);
    if (
      !info.isFile() ||
      !pathInfo?.isFile() ||
      info.ino !== pathInfo.ino ||
      info.dev !== pathInfo.dev ||
      info.size > maximumFileBytes
    )
      return null;
    const bytes = Buffer.alloc(info.size + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await file.read(bytes, length, bytes.length - length, null);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    if (length !== info.size) return null;
    try {
      const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, length));
      const chapter = decodeRecord(scope, content);
      if (!chapter) return null;
      // Atomic replacement can install the same bytes. Keep native file identity private.
      const instance = JSON.stringify([info.dev, info.ino, info.birthtimeMs, info.ctimeMs, chapter.checksum]);
      return { ...chapter, modified: info.mtimeMs, instance };
    } catch {
      return null;
    }
  } finally {
    await file.close();
  }
}

async function replaceFile(
  scope: Scope,
  path: string,
  record: string,
  beforeCommit?: () => Promise<void>,
): Promise<void> {
  const temporary = join(scope.directory, `.chapter-${randomUUID()}.tmp`);
  const file = await open(temporary, 'wx', 0o600);
  try {
    try {
      await file.writeFile(record, 'utf8');
      await file.sync();
    } finally {
      await file.close();
    }
    await beforeCommit?.();
    await rename(temporary, path);
  } catch (error) {
    await unlink(temporary).catch(ignoreMissing);
    throw error;
  }
}

function decodeRecord(scope: Scope, text: string): ChapterRecord | null {
  const envelope: unknown = JSON.parse(text);
  if (!exactObject(envelope, ['version', 'checksum', 'payload']) || envelope.version !== 1) return null;
  const { payload } = envelope;
  const checksum = sha256(JSON.stringify(payload));
  if (
    !exactObject(payload, ['owner', 'href', 'manifest']) ||
    JSON.stringify(envelope) !== text ||
    checksum !== envelope.checksum
  )
    return null;
  const { owner, href, manifest } = payload;
  if (
    !exactObject(owner, ['origin', 'account']) ||
    owner.origin !== scope.owner.origin ||
    owner.account !== scope.owner.account ||
    !isBookChapterCheckpoint(href) ||
    href.length > 1024
  )
    return null;
  const entry = chapterEntry(href, manifest);
  return entry && { entry, manifest, checksum };
}

function chapterEntry(href: string, manifest: unknown): ChapterEntry | null {
  const { pathname, searchParams } = new URL(href, 'https://chapter.invalid');
  const [, locale, , catalogueId] = pathname.split('/');
  const language = searchParams.get('bodyLanguage');
  const sha = searchParams.get('bodySha256');
  if (
    !exactObject(manifest, ['version', 'permission', 'locale', 'publicationTitle', 'resolution']) ||
    manifest.version !== 1 ||
    manifest.permission !== 'retain-offline' ||
    manifest.locale !== locale ||
    !boundedText(manifest.publicationTitle, 512)
  )
    return null;
  const { resolution } = manifest;
  if (
    !exactObject(
      resolution,
      ['kind', 'catalogueId', 'revisionId', 'sourceRevisionId', 'occurrence', 'document'],
      ['selectedLanguage'],
    ) ||
    resolution.kind !== 'publication' ||
    !catalogueId ||
    resolution.catalogueId !== catalogueId ||
    resolution.revisionId !== searchParams.get('release') ||
    !isHostedId(resolution.sourceRevisionId) ||
    (Object.hasOwn(resolution, 'selectedLanguage') && resolution.selectedLanguage !== language)
  )
    return null;
  const { occurrence, document } = resolution;
  if (
    !exactObject(
      occurrence,
      ['kind', 'availability', 'occurrenceId', 'parentId', 'position', 'title', 'target'],
      ['selectedLanguage'],
    ) ||
    occurrence.kind !== 'chapter' ||
    occurrence.availability !== 'available' ||
    occurrence.occurrenceId !== searchParams.get('occurrence') ||
    (occurrence.parentId !== null && !isHostedId(occurrence.parentId)) ||
    typeof occurrence.position !== 'number' ||
    !Number.isSafeInteger(occurrence.position) ||
    occurrence.position < 0 ||
    !boundedText(occurrence.title, 256) ||
    (occurrence.selectedLanguage ?? null) !== language
  )
    return null;
  const { target } = occurrence;
  if (
    !matchesSource(target, searchParams, catalogueId) ||
    target.revisionId !== searchParams.get('bodyRevision') ||
    target.sha256 !== sha ||
    !exactObject(document, ['encoding', 'canonicalBytes', 'sha256', 'authorId', 'licence'], ['byline']) ||
    (Object.hasOwn(document, 'byline') &&
      (!Object.hasOwn(target, 'documentId') ||
        !exactObject(document.byline, ['label'], ['subjectId']) ||
        !boundedText(document.byline.label, 1024) ||
        (Object.hasOwn(document.byline, 'subjectId') && document.byline.subjectId !== document.authorId))) ||
    document.encoding !== 'base64' ||
    document.licence !== 'CC0-1.0' ||
    !isHostedId(document.authorId) ||
    document.sha256 !== sha ||
    !matchesDocument(document.canonicalBytes, sha)
  )
    return null;
  return { href, publicationTitle: manifest.publicationTitle, chapterTitle: occurrence.title };
}

function matchesSource(
  target: unknown,
  query: URLSearchParams,
  catalogueId: string,
): target is Record<string, unknown> {
  const documentId = query.get('bodyDocument');
  if (documentId !== null)
    return (
      exactObject(target, ['catalogueId', 'documentId', 'revisionId', 'sha256']) &&
      target.catalogueId === catalogueId &&
      target.documentId === documentId
    );
  return (
    exactObject(target, ['threadId', 'postId', 'revisionId', 'sha256']) &&
    isHostedId(target.threadId) &&
    target.postId === query.get('bodyPost')
  );
}

function matchesDocument(encoded: unknown, sha: string | null): boolean {
  if (typeof encoded !== 'string' || encoded.length === 0 || encoded.length > maximumEncodedBytes) return false;
  const bytes = Buffer.from(encoded, 'base64');
  return bytes.length <= maximumDocumentBytes && bytes.toString('base64') === encoded && sha256(bytes) === sha;
}

function sha256(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex');
}

function exactObject(
  input: unknown,
  required: readonly string[],
  optional: readonly string[] = [],
): input is Record<string, unknown> {
  return (
    typeof input === 'object' &&
    input !== null &&
    !Array.isArray(input) &&
    required.every((key) => Object.hasOwn(input, key)) &&
    Object.keys(input).every((key) => required.includes(key) || optional.includes(key))
  );
}

function isHostedId(input: unknown): boolean {
  return typeof input === 'string' && hostedId.test(input);
}

function boundedText(input: unknown, limit: number): input is string {
  return typeof input === 'string' && input.length > 0 && input.length <= limit;
}
