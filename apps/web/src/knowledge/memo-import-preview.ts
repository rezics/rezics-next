import { parseCatalogueJson } from '@rezics/definitions/catalogue';
import {
  documentText,
  documentTextWithoutSpoilers,
  fromPlainText,
  normalizeDocument,
  parseDocument,
  serializeDocument,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import {
  HostedImportError,
  hostedImportLimits as limits,
  openHostedEpubArchive,
  readUtf8,
} from '../studio/hosted-import-archive';
import { admitWriting } from '../threads/portable-writing';
import { memoPortableBytes, memoPortableLimit, memoPortableVersion } from './memo-portable-format';
import { isKnowledgeId } from './private-knowledge';

export const looseFileLimit = 128;
export type ImportIssue = 'invalid' | 'limit' | 'pair' | 'empty';
type Source = {
  name: string;
  created?: string;
  updated?: string;
  attachment?: boolean;
  archived?: boolean;
  reply?: boolean;
  literal?: boolean;
};
export type ImportRow = Source & {
  number: number;
  duplicate?: number;
  repeatedBy?: number;
  preview?: { body: DocumentSnapshot; excerpt: string };
  issue?: ImportIssue;
};
export type ImportReview = { rows: ImportRow[]; incomplete: boolean; metadata: boolean };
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
export function importFailure(error: unknown): ImportIssue {
  return error instanceof HostedImportError && error.code === 'limit' ? 'limit' : 'invalid';
}

function inert(node: DocumentNode, depth = 0): boolean {
  return (
    depth <= limits.documentDepth &&
    node.type !== 'mention' &&
    !node.marks?.some((mark) => mark.type === 'link') &&
    (!node.content || node.content.every((child) => inert(child, depth + 1)))
  );
}

/** A link label, stripped image or swallowed reference definition could hide part of the original.
 * Keep the entire source as inert text when the shared Markdown codec can't carry it faithfully. */
function localBody(source: Source, bytes: Uint8Array<ArrayBuffer>) {
  if (bytes.length > limits.sourceBytes) tooLarge();
  const text = readUtf8(bytes);
  if (text.includes('\0')) invalid();
  if (!text.trim()) return null;
  if (text.split(/\r\n?|\n/u, 10001).length > 10000) tooLarge();
  if (/\.(md|markdown)$/i.test(source.name)) {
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
        )
          return normalizeDocument({ ...result.body, profile: 'text' });
      } catch {
        // This source can still be represented literally, including unsupported Markdown extensions.
      }
    }
    source.literal = true;
  }
  return fromPlainText(text);
}

export function sourceLine(row: ImportRow) {
  return [row.name, row.created].filter(Boolean).join(' · ');
}

export function importBody(row: ImportRow, keepSource: boolean) {
  const body = row.preview!.body;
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
  metadata = false;

  add(source: Source, body: DocumentSnapshot | null, issue?: ImportIssue) {
    const row: ImportRow = { ...source, number: this.rows.length + 1 };
    if (body) {
      const text = documentText(body).trim();
      if (body.profile !== 'text' || !text || text.includes('\0') || !inert(body.doc)) invalid();
      const byteLength = new TextEncoder().encode(serializeDocument(body)).length;
      if (byteLength > limits.documentBytes || this.bytes + byteLength > limits.expandedBytes) tooLarge();
      this.bytes += byteLength;
      const first = this.first.get(text);
      if (first) {
        row.duplicate = first;
        this.rows[first - 1]!.repeatedBy ??= row.number;
      } else this.first.set(text, row.number);
      row.preview = { body, excerpt: documentTextWithoutSpoilers(body).trim().slice(0, 160) };
    } else row.issue = issue ?? 'empty';
    this.rows.push(row);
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
    this.metadata = true;
    const seen = new Set<string>();
    for (const [index, item] of items.entries()) {
      const source = { name: `${name} · ${index + 1}` };
      try {
        if (
          !record(item) ||
          !isKnowledgeId(item.memoId) ||
          seen.has(item.memoId) ||
          !isKnowledgeId(item.versionId) ||
          !isKnowledgeId(item.revisionId) ||
          !timestamp(item.createdAt) ||
          !timestamp(item.savedAt) ||
          typeof item.pinned !== 'boolean' ||
          !Array.isArray(item.tags) ||
          !item.tags.every((value) => typeof value === 'string')
        )
          invalid();
        seen.add(item.memoId);
        this.add({ ...source, created: item.createdAt, updated: item.savedAt }, parseDocument(item.body));
      } catch (error) {
        this.add(source, null, importFailure(error));
      }
    }
  }

  async pair(uid: string, read: Read, signal: AbortSignal) {
    this.metadata = true;
    const source: Source = { name: uid + '.md' };
    try {
      const meta = parseCatalogueJson(await read(uid + '.json'), limits.sourceBytes);
      if (
        !/^[a-zA-Z0-9]([a-zA-Z0-9-]{0,34}[a-zA-Z0-9])?$/.test(uid) ||
        !record(meta) ||
        meta.uid !== uid ||
        meta.contentPath !== 'memos/' + source.name ||
        !timestamp(meta.createTime) ||
        !timestamp(meta.updateTime) ||
        typeof meta.creator !== 'string' ||
        !meta.creator ||
        typeof meta.pinned !== 'boolean' ||
        typeof meta.visibility !== 'string' ||
        typeof meta.state !== 'string' ||
        (meta.attachments !== undefined && !Array.isArray(meta.attachments))
      ) {
        this.add(source, null, 'pair');
        return;
      }
      source.created = meta.createTime;
      source.updated = meta.updateTime;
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

async function archiveReview(file: File, review: Review, signal: AbortSignal) {
  if (file.size > limits.archiveBytes) tooLarge();
  const bytes = await file.arrayBuffer();
  signal.throwIfAborted();
  const archive = openHostedEpubArchive(bytes);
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
    await yieldToReader(review.rows.length, signal);
    if (!archive.has('memos/' + uid + '.md') || !archive.has('memos/' + uid + '.json'))
      review.add({ name: uid }, null, 'pair');
    else await review.pair(uid, read, signal);
  }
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
      if (name.length > 512 || /[\\/\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(name)) invalid();
      if (name.endsWith('.json') && paired.has(name.slice(0, -5))) continue;
      if (name.endsWith('.md') && paired.has(name.slice(0, -3))) {
        await review.pair(name.slice(0, -3), (key) => readFile(byName.get(key)!, limits.sourceBytes), signal);
      } else if (/\.(md|markdown|txt)$/i.test(name)) {
        review.add(source, localBody(source, await readFile(file, limits.sourceBytes)));
      } else if (/\.json$/i.test(name) && files.length === 1) {
        const value = parseCatalogueJson(await readFile(file, memoPortableBytes), memoPortableBytes);
        if (!record(value)) invalid();
        if ('contentPath' in value) review.add(source, null, 'pair');
        else review.portable(name, value);
      } else review.add(source, null, name.endsWith('.json') ? 'pair' : 'invalid');
    } catch (error) {
      signal.throwIfAborted();
      review.add(source, null, importFailure(error));
    }
  }
}

export async function previewMemoImport(files: ArrayLike<File>, signal: AbortSignal): Promise<ImportReview> {
  signal.throwIfAborted();
  if (files.length > looseFileLimit) tooLarge();
  const review = new Review();
  if (files.length === 1 && /\.zip$/i.test(files[0]!.name)) await archiveReview(files[0]!, review, signal);
  else await looseReview(Array.from(files), review, signal);
  signal.throwIfAborted();
  if (!review.rows.length) invalid();
  return { rows: review.rows, incomplete: review.incomplete, metadata: review.metadata };
}
