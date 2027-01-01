import { serializeDocument, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import * as v from 'valibot';
import { admitWriting, exportWriting, portableWritingLimits } from '../threads/portable-writing';
import { hostedImportLimits, readUtf8 } from './hosted-import-archive';
import type { ManuscriptSelection } from './manuscript-editor-visit';
import type { ManuscriptView } from './manuscript-contract';
import { portableProse, proseNode } from './manuscript-prose';

const hash = v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/));
const checkpoint = v.strictObject({
  format: v.literal('rezics-chapter-1'),
  target: hash,
  base: v.nullable(hash),
  created: v.pipe(v.string(), v.isoTimestamp()),
  title: v.pipe(
    v.string(),
    v.maxLength(512),
    v.check((s) => s.isWellFormed() && !s.includes('\0')),
  ),
  body: v.string(),
  checksum: hash,
});
type Writing = { title: string; body: DocumentSnapshot };
type Base = { target: string; base: string | null };
const encoder = new TextEncoder();

async function fingerprint(values: unknown[]) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify(values)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function chapterCoordinates(
  accountId: string,
  { catalogueId, placement }: Extract<ManuscriptSelection, { kind: 'chapter' }>,
  saved: ManuscriptView | null,
) {
  return [
    'chapter',
    accountId,
    catalogueId,
    saved?.documentId ?? null,
    placement?.occurrenceId ?? null,
    placement?.language ?? null,
    placement?.translation ?? false,
  ];
}

/** Stable across sign-ins. A fingerprint compares the open destination, never identifies a read address. */
export async function chapterBasis(
  accountId: string,
  selection: Extract<ManuscriptSelection, { kind: 'chapter' }>,
  saved: ManuscriptView | null,
): Promise<Base> {
  const target = await fingerprint(chapterCoordinates(accountId, selection, saved));
  return { target, base: saved ? await fingerprint([target, saved.revisionId, saved.sha256]) : null };
}

function checksum({ target, base, created, title, body }: Omit<v.InferOutput<typeof checkpoint>, 'checksum'>) {
  return fingerprint([target, base, created, title, body]);
}

function prose(node: DocumentNode, accept = portableProse): boolean {
  return accept(node) && (node.content?.every((child) => prose(child, accept)) ?? true);
}

/** Accept only a lossless round trip. No external targets, attachment reads or component payloads. */
function decode(source: string, accept = portableProse) {
  const { body, nodes, repairs } = admitWriting(source, 'json');
  if (
    nodes > hostedImportLimits.documentNodes ||
    Object.values(repairs).some(Boolean) ||
    !prose(body.doc, accept) ||
    serializeDocument(body) !== source
  )
    return null;
  return body;
}

/** In the exact same chapter a portable, unchanged link can keep its destination. */
export function tabProse(source: string) {
  return decode(source, proseNode);
}

export async function chapterBackup(basis: Base, working: Writing) {
  const exported = exportWriting(working.body, 'json');
  if (exported.byteLength > portableWritingLimits.fileBytes) return 'limit';
  if (Object.values(exported.repairs).some(Boolean) || !prose(working.body.doc) || !decode(exported.content))
    return 'unsupported';
  const created = new Date().toISOString();
  const payload = {
    format: 'rezics-chapter-1' as const,
    ...basis,
    created,
    title: working.title,
    body: exported.content,
  };
  const file = v.parse(checkpoint, { ...payload, checksum: await checksum(payload) });
  const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
  if (blob.size > portableWritingLimits.fileBytes) return 'limit';
  return { blob, name: 'chapter-' + created.replace(/[:.]/g, '-') + '.json' };
}

export type ChapterReview = { writing: Writing; created: string; base: string | null; matches: boolean };

export async function readChapterBackup(
  file: File,
  basis: Base,
): Promise<ChapterReview | 'limit' | 'invalid' | 'wrong'> {
  if (file.size > portableWritingLimits.fileBytes) return 'limit';
  if (!/\.json$/i.test(file.name) || (file.type && file.type !== 'application/json')) return 'invalid';
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!bytes.length || bytes.byteLength !== file.size) return 'invalid';
    const data = v.parse(checkpoint, JSON.parse(readUtf8(bytes)));
    if (data.checksum !== (await checksum(data)) || !Number.isFinite(Date.parse(data.created))) return 'invalid';
    if (data.target !== basis.target || !!data.base !== !!basis.base) return 'wrong';
    const body = decode(data.body);
    if (!body) return 'invalid';
    return {
      writing: { body, title: data.title },
      created: data.created,
      base: data.base,
      matches: data.base === basis.base,
    };
  } catch {
    return 'invalid';
  }
}
