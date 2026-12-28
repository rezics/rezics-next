import { parseCatalogueJson } from '@rezics/definitions/catalogue';
import {
  documentText,
  documentTextWithoutSpoilers,
  documentVersion,
  fromPlainText,
  normalizeDocument,
  parseDocument,
  serializeDocument,
  type DocumentSnapshot,
} from '@rezics/document';
import { HostedImportError, hostedImportLimits as limits, openMemoArchive } from '../studio/hosted-import-archive';
import { admitWriting } from '../threads/portable-writing';
import { memoTag, validMemoTag, type MemoOrganization } from './memo';
import { flomoEntries, flomoEntry } from './memo-flomo';
import { memoTasks } from './memo-import-tasks';
import { admitMemoBody, inert, readMemoText } from './memo-import-text';
import { memoPortableBytes, memoPortableLimit, memoPortableVersion } from './memo-portable-format';
import { readMemoDocument, type MemoLinks } from './memo-text-file';
import { isKnowledgeId } from './private-knowledge';

export const looseFileLimit = 128;
export type ImportIssue = 'browser' | 'invalid' | 'limit' | 'pair' | 'empty' | 'flomo' | 'flomoLimit' | 'withdrawn';
type Source = {
  name: string;
  created?: string;
  wallClock?: string;
  browser?: { title: string; titleOnly: boolean };
  recorded?: string;
  updated?: string;
  invalidDate?: boolean;
  organization?: MemoOrganization;
  invalidPin?: boolean;
  omittedTags?: { count: number; examples: string[] };
  attachment?: boolean;
  archived?: boolean;
  reply?: boolean;
  literal?: boolean;
  tasks?: { total: number; checked: number; markedText: string };
  orderedMarkers?: boolean;
  links?: MemoLinks;
};
export type ImportRow = Source & {
  number: number;
  duplicate?: number;
  repeatedBy?: number;
  preview?: { body: DocumentSnapshot; excerpt: string };
  issue?: ImportIssue;
};
export type ImportReview = {
  rows: ImportRow[];
  incomplete: boolean;
  flomo?: boolean;
  browser?: boolean;
  archive?: { username: string; exported: string };
};
type Progress = (read: number, total: number) => void;
type Read = (name: string) => Promise<Uint8Array<ArrayBuffer>>;
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const timestamp = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= 40 &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().startsWith(value.slice(0, 19));

function invalid(): never {
  throw new HostedImportError('invalid');
}
function tooLarge(): never {
  throw new HostedImportError('limit');
}

/** Keep optional filing information separate from the file identity and the author's text. */
function metadata(source: Source, item: Record<string, unknown>, format: 'notes' | 'memos') {
  const native = format === 'notes';
  const created = native ? item.createdAt : item.createTime;
  const original = native && item.originalCapturedAt !== undefined ? item.originalCapturedAt : created;
  const updated = native ? item.savedAt : item.updateTime;
  const now = Date.now();
  function usable(value: unknown): value is string {
    return timestamp(value) && !value.startsWith('0000') && Date.parse(value) <= now;
  }
  // A malformed original capture must never turn into the date of a previous import.
  if (usable(original)) source.created = original;
  else source.invalidDate = true;
  if (usable(created)) {
    if (created !== original) source.recorded = created;
  } else source.invalidDate = true;
  if (usable(updated)) source.updated = updated;
  else source.invalidDate = true;

  const labels: unknown[] = Array.isArray(item.tags) ? item.tags : [];
  if (item.tags !== undefined && !Array.isArray(item.tags)) source.omittedTags = { count: 1, examples: [] };
  source.invalidPin = typeof item.pinned !== 'boolean';
  filing(source, labels, item.pinned === true);
}

function filing(source: Source, labels: unknown[], pinned: boolean, count = labels.length) {
  const tags: string[] = [];
  const seen = new Set<string>();
  const examples: string[] = [];
  // Even a file full of junk gets bounded local work and a visible count of everything left out.
  for (const raw of labels.slice(0, 128)) {
    const tag = typeof raw === 'string' && raw.length <= 96 ? memoTag(raw) : '';
    const key = tag.toLowerCase();
    if (tags.length < 12 && validMemoTag(tag) && !seen.has(key)) {
      tags.push(tag);
      seen.add(key);
    } else if (examples.length < 6 && typeof raw === 'string' && raw) {
      examples.push(raw.length > 96 ? raw.slice(0, 96) + '…' : raw);
    }
  }
  if (count > tags.length) source.omittedTags = { count: count - tags.length, examples };
  source.organization = { pinned, tags };
}

class FlomoError extends HostedImportError {}

export function importFailure(error: unknown): ImportIssue {
  if (error instanceof FlomoError) return error.code === 'limit' ? 'flomoLimit' : 'flomo';
  return error instanceof HostedImportError && error.code === 'limit' ? 'limit' : 'invalid';
}

/** A link label, stripped image or swallowed reference definition could hide part of the original.
 * Keep the entire source as inert text when the shared Markdown codec can't carry it faithfully. */
function localBody(source: Source, bytes: Uint8Array<ArrayBuffer>) {
  if (!/\.(md|markdown)$/i.test(source.name)) return readMemoText(bytes);
  return readMemoText(bytes, (text) => {
    const embedded = /!\[|<(?:img|video|audio|source|iframe)\b/iu.test(text);
    if (embedded) source.attachment = true;
    if (
      bytes.length <= 65536 &&
      !embedded &&
      !/(^---\s*\r?\n|^ {0,3}\[[^\]\n]+\]:|<\/?[a-z]|\]\(|\]\[|\|.*\|)/imu.test(text)
    ) {
      try {
        const result = admitWriting(text, 'markdown');
        if (
          result.text.trim() &&
          !result.repairs.links &&
          !result.repairs.attachments &&
          result.nodes <= limits.documentNodes &&
          inert(result.body.doc)
        ) {
          const tasks = memoTasks(text);
          if (tasks?.orderedMarkers) source.orderedMarkers = true;
          if (tasks?.total) {
            source.tasks = { total: tasks.total, checked: tasks.checked, markedText: result.text };
            return tasks.body;
          }
          return normalizeDocument({ ...result.body, profile: 'text' });
        }
      } catch {
        // This source can still be represented literally, including unsupported Markdown extensions.
      }
    }
    source.literal = true;
    return undefined;
  });
}

export function sourceLine(row: ImportRow) {
  return [row.name, row.created ?? row.wallClock].filter(Boolean).join(' · ');
}

/** Variants a previous import could have written. A matching opening is only a candidate. */
export function copyTexts(row: ImportRow, text: string) {
  if (row.browser) return row.browser.title ? [text, row.browser.title + '\n' + text] : [text];
  const suffix = '\n' + sourceLine(row);
  // Earlier imports kept [x] and [ ] in the paragraph, optionally with a source line.
  if (row.tasks) return [text, text + suffix, row.tasks.markedText, row.tasks.markedText + suffix];
  return [text, text + suffix];
}

export function importBody(row: ImportRow, keepSource: boolean, keepLinks = false, titles = true) {
  const body = keepLinks && row.links ? row.links.body : row.preview!.body;
  if (row.browser) {
    if (!titles || !row.browser.title) return body;
    const copy = fromPlainText(row.browser.title + '\n' + documentText(body));
    admitMemoBody(copy, 0);
    return copy;
  }
  if (!keepSource) return body;
  const content = [...(body.doc.content ?? []), ...fromPlainText(sourceLine(row)).doc.content!];
  const copy = normalizeDocument({ ...body, doc: { ...body.doc, content } });
  if (new TextEncoder().encode(serializeDocument(copy)).length > limits.documentBytes) tooLarge();
  return copy;
}

/** One in-memory review. File metadata is descriptive only. None of it grants an identity or destination. */
class Review {
  readonly rows: ImportRow[] = [];
  private readonly first = new Map<string, number>();
  private bytes = 0;
  incomplete = false;
  archive?: { username: string; exported: string };

  add(source: Source, body: DocumentSnapshot | null, issue?: ImportIssue) {
    const row: ImportRow = { ...source, number: this.rows.length + 1 };
    if (body) {
      const { text: original, byteLength } = admitMemoBody(body, this.bytes);
      const variants = source.browser
        ? copyTexts(row, original)
        : source.tasks
          ? [original, source.tasks.markedText]
          : [original];
      const keys = variants.map((text) => text.trim());
      this.bytes += byteLength;
      const first = keys.map((key) => this.first.get(key)).find(Boolean);
      if (first) {
        row.duplicate = first;
        this.rows[first - 1]!.repeatedBy ??= row.number;
      }
      for (const key of keys) if (!this.first.has(key)) this.first.set(key, row.number);
      row.preview = { body, excerpt: documentTextWithoutSpoilers(body).trim().slice(0, 160) };
    } else row.issue = issue ?? 'empty';
    this.rows.push(row);
  }

  // Browser exports exactly two fields per note. Reject a foreign shape before admitting any rows.
  browserNotes(name: string, value: Record<string, unknown>, bytes: number) {
    if (bytes > 2 * 1024 ** 2) tooLarge();
    const items = value.notes;
    if (Object.keys(value).length !== 2 || !Array.isArray(items) || !items.length || items.length > 128) invalid();
    const notes = items.map((item: unknown) => {
      if (!record(item) || Object.keys(item).length !== 2) invalid();
      const { name: title, body } = item;
      if (
        typeof title !== 'string' ||
        typeof body !== 'string' ||
        title.trim() !== title ||
        title.length > 160 ||
        /[\r\n\uD800-\uDFFF]/u.test(title) ||
        /[\uD800-\uDFFF]/u.test(body) ||
        (!title && !body.trim())
      )
        invalid();
      return { title, body };
    });
    for (const { title, body } of notes) {
      const titleOnly = !body.trim();
      const source = { name, browser: { title: titleOnly ? '' : title, titleOnly } };
      try {
        if (title.includes('\0')) invalid();
        const text = titleOnly ? title + (body ? '\n' + body : '') : body;
        // A leading U+FEFF inside a JSON string is authored text.
        const bytes = new TextEncoder().encode(text);
        if (bytes.length > limits.sourceBytes || text.split(/\r\n?|\n/u, 10001).length > 10000) tooLarge();
        this.add(source, fromPlainText(text));
      } catch (error) {
        this.add(source, null, importFailure(error) === 'limit' ? 'limit' : 'browser');
      }
    }
  }

  portable(name: string, value: Record<string, unknown>) {
    const items = value.memos;
    if (
      value.version !== memoPortableVersion ||
      !Array.isArray(items) ||
      !items.length ||
      items.length > memoPortableLimit
    )
      invalid();
    const seen = new Set<string>();
    for (const item of items) {
      const source = { name };
      try {
        if (
          !record(item) ||
          !isKnowledgeId(item.memoId) ||
          seen.has(item.memoId) ||
          !isKnowledgeId(item.versionId) ||
          !isKnowledgeId(item.revisionId)
        )
          invalid();
        seen.add(item.memoId);
        metadata(source, item, 'notes');
        this.add(source, parseDocument(item.body));
      } catch (error) {
        this.add(source, null, importFailure(error));
      }
    }
  }

  async pair(uid: string, read: Read, signal: AbortSignal) {
    const source: Source = { name: uid + '.md' };
    try {
      const meta = parseCatalogueJson(await read(uid + '.json'), limits.sourceBytes);
      if (
        !/^[a-zA-Z0-9]([a-zA-Z0-9-]{0,34}[a-zA-Z0-9])?$/.test(uid) ||
        !record(meta) ||
        meta.uid !== uid ||
        meta.contentPath !== 'memos/' + source.name ||
        typeof meta.creator !== 'string' ||
        !meta.creator ||
        typeof meta.visibility !== 'string' ||
        typeof meta.state !== 'string' ||
        (meta.attachments !== undefined && !Array.isArray(meta.attachments))
      ) {
        this.add(source, null, 'pair');
        return;
      }
      metadata(source, meta, 'memos');
      source.archived = meta.state === 'ARCHIVED';
      source.attachment = !!meta.attachments?.length;
      source.reply = !!meta.parent;
      // The untrusted path has matched the same UID exactly. No attachment or external URL is dereferenced.
      const content = await read(meta.contentPath.slice('memos/'.length));
      this.add(source, localBody(source, content));
    } catch (error) {
      signal.throwIfAborted();
      this.add(source, null, importFailure(error));
    }
  }
}

async function yieldToReader(index: number, signal: AbortSignal) {
  if (index % 8 === 0) await new Promise<void>((resolve) => setTimeout(resolve, 0));
  signal.throwIfAborted();
}

async function archiveReview(file: File, review: Review, signal: AbortSignal, progress?: Progress) {
  if (file.size > limits.archiveBytes) tooLarge();
  const bytes = await file.arrayBuffer();
  signal.throwIfAborted();
  const archive = openMemoArchive(bytes);
  const manifest = parseCatalogueJson(await archive.read('manifest.json', signal), limits.sourceBytes);
  if (
    !record(manifest) ||
    (manifest.format !== 'memos-export' && manifest.format !== 'memos-archive') ||
    typeof manifest.formatVersion !== 'string' ||
    !/^1\.\d+$/.test(manifest.formatVersion) ||
    !record(manifest.scope) ||
    manifest.scope.kind !== 'USER' ||
    !record(manifest.scope.user) ||
    typeof manifest.scope.user.username !== 'string' ||
    !manifest.scope.user.username ||
    !record(manifest.generator) ||
    !timestamp(manifest.exportTime)
  )
    invalid();
  const username = manifest.scope.user.username;
  if (username.length <= 96 && !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(username))
    review.archive = { username, exported: manifest.exportTime };
  const ids = new Set<string>();
  for (const name of archive.names()) {
    if (name.includes(':')) invalid();
    const match = /^memos\/([^/]+)\.(?:json|md)$/.exec(name);
    if (match) ids.add(match[1]!);
  }
  if (!ids.size) invalid();
  if (record(manifest.counts) && manifest.counts.memos !== undefined)
    review.incomplete = manifest.counts.memos !== ids.size;
  const read: Read = (name) => archive.read('memos/' + name, signal);
  for (const uid of ids) {
    if (review.rows.length % 32 === 0) progress?.(review.rows.length, ids.size);
    await yieldToReader(review.rows.length, signal);
    if (!archive.has('memos/' + uid + '.md') || !archive.has('memos/' + uid + '.json'))
      review.add({ name: uid }, null, 'pair');
    else await review.pair(uid, read, signal);
  }
}

async function flomoReview(file: File, review: Review, signal: AbortSignal, progress?: Progress) {
  const entries = await flomoEntries(file, signal);
  for (const [index, entry] of entries.entries()) {
    if (index % 32 === 0) progress?.(index, entries.length);
    await yieldToReader(index, signal);
    const source: Source = { name: file.name };
    try {
      const memo = flomoEntry(entry);
      if (!memo) {
        review.add(source, null, 'withdrawn');
        continue;
      }
      if (memo.time) source.wallClock = memo.time;
      else source.invalidDate = true;
      source.attachment = memo.attachment;
      filing(source, memo.tags, false, memo.count);
      review.add(source, readMemoText(new TextEncoder().encode(memo.text)));
    } catch (error) {
      review.add(source, null, importFailure(error) === 'limit' ? 'limit' : 'flomo');
    }
  }
}

function validName(name: string) {
  return name.length <= 512 && !/[\\/\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(name);
}

async function looseReview(files: readonly File[], review: Review, signal: AbortSignal) {
  if (files.reduce((sum, file) => sum + file.size, 0) > limits.expandedBytes) tooLarge();
  const byName = new Map(files.map((file) => [file.name, file]));
  const readFile = async (file: File, limit: number) => {
    if (file.size > limit) tooLarge();
    const bytes = new Uint8Array(await file.arrayBuffer());
    signal.throwIfAborted();
    return bytes;
  };
  const paired = new Set<string>();
  for (const file of files) {
    if (file.name.endsWith('.json') && byName.has(file.name.slice(0, -5) + '.md')) {
      if (byName.size !== files.length) invalid();
      paired.add(file.name.slice(0, -5));
    }
  }
  for (const [index, file] of files.entries()) {
    await yieldToReader(index, signal);
    const name = file.name;
    const source: Source = { name };
    try {
      if (!validName(name)) invalid();
      if (name.endsWith('.json') && paired.has(name.slice(0, -5))) continue;
      if (name.endsWith('.md') && paired.has(name.slice(0, -3))) {
        await review.pair(name.slice(0, -3), (key) => readFile(byName.get(key)!, limits.sourceBytes), signal);
      } else if (/\.(md|markdown|txt)$/i.test(name)) {
        review.add(source, localBody(source, await readFile(file, limits.sourceBytes)));
      } else if (/\.json$/i.test(name) && files.length === 1) {
        const bytes = await readFile(file, memoPortableBytes);
        const value = parseCatalogueJson(bytes, memoPortableBytes);
        if (!record(value)) invalid();
        if (value.format === 'rezics-browser-notes-v1') {
          try {
            review.browserNotes(name, value, bytes.length);
          } catch {
            review.add(source, null, 'browser');
          }
        } else if ('contentPath' in value) review.add(source, null, 'pair');
        else if (value.version === documentVersion) {
          const { preview, links } = readMemoDocument(value, bytes.length);
          review.add(links ? { name, links } : source, preview);
        } else review.portable(name, value);
      } else review.add(source, null, name.endsWith('.json') ? 'pair' : 'invalid');
    } catch (error) {
      signal.throwIfAborted();
      review.add(source, null, importFailure(error));
    }
  }
}

export async function previewMemoImport(
  files: ArrayLike<File>,
  signal: AbortSignal,
  progress?: Progress,
): Promise<ImportReview> {
  signal.throwIfAborted();
  if (files.length > looseFileLimit) tooLarge();
  const review = new Review();
  if (files.length === 1 && /\.zip$/i.test(files[0]!.name)) await archiveReview(files[0]!, review, signal, progress);
  else if (Array.from(files).some((file) => /\.html$/i.test(file.name))) {
    try {
      if (files.length !== 1 || !validName(files[0]!.name)) invalid();
      await flomoReview(files[0]!, review, signal, progress);
    } catch (error) {
      signal.throwIfAborted();
      throw new FlomoError(importFailure(error) === 'limit' ? 'limit' : 'invalid');
    }
    signal.throwIfAborted();
    return { rows: review.rows, incomplete: false, flomo: true };
  } else await looseReview(Array.from(files), review, signal);
  signal.throwIfAborted();
  if (!review.rows.length) invalid();
  return {
    rows: review.rows,
    incomplete: review.incomplete,
    ...(review.rows[0]?.browser && { browser: true }),
    ...(review.archive && { archive: review.archive }),
  };
}
