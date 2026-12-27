import { normalizeDocument, schemaForProfile, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import { hostedImportLimits, readUtf8 } from './hosted-import-archive';
import type { ManuscriptView } from './manuscript-contract';

const encoder = new TextEncoder();
const unsafeLine = /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;
const format = 'REZICS Chapter 1 · ';
const marker = (index: number) => '[' + (index + 1) + ']';

export type ParagraphEdit = {
  index: number;
  before: string;
  after: string;
  target: DocumentNode | null;
};

function plain(node: DocumentNode) {
  if (node.type !== 'paragraph' || !node.attrs?.id) return null;
  if (!node.content?.length) return '';
  const [run] = node.content;
  return node.content.length === 1 && run?.type === 'text' && !run.marks?.length ? (run.text ?? '') : null;
}

/** The fingerprint names an expected source. It grants no access and authenticates no reviewer. */
export async function chapterCopy(
  saved: ManuscriptView,
): Promise<'limit' | 'unsupported' | { header: string; file: Blob; name: string }> {
  const { catalogueId, documentId, revisionId, sha256, title } = saved;
  const blocks = saved.body.doc.content ?? [];
  if (blocks.length > hostedImportLimits.documentNodes) return 'limit';
  if (!blocks.length || !title || unsafeLine.test(title)) return 'unsupported';
  const lines = [];
  for (const [index, node] of blocks.entries()) {
    const text = plain(node);
    if (text === null || unsafeLine.test(text)) return 'unsupported';
    lines.push(marker(index) + (text ? ' ' + text : ''));
  }
  const key = encoder.encode(JSON.stringify([catalogueId, documentId, revisionId, sha256]));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', key));
  const fingerprint = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const header = format + fingerprint;
  const file = new Blob([[header, title, ...lines].join('\n\n') + '\n'], { type: 'text/plain;charset=utf-8' });
  if (file.size > hostedImportLimits.sourceBytes) return 'limit';
  return { header, file, name: 'chapter-' + fingerprint.slice(0, 12) + '.txt' };
}

export async function compareChapter(
  file: File,
  header: string,
  saved: ManuscriptView,
  working: DocumentSnapshot,
): Promise<'limit' | 'invalid' | 'mismatch' | ParagraphEdit[]> {
  if (file.size > hostedImportLimits.sourceBytes) return 'limit';
  if (!/\.txt$/i.test(file.name)) return 'invalid';
  const blocks = saved.body.doc.content!;
  let lines;
  try {
    const text = readUtf8(new Uint8Array(await file.arrayBuffer())).replaceAll('\r\n', '\n');
    const split = text.split('\n', blocks.length * 2 + 5);
    if (split.length >= blocks.length * 2 + 5) return 'invalid';
    lines = split.filter(Boolean);
  } catch {
    return 'invalid';
  }
  if (!lines[0]?.startsWith(format)) return 'invalid';
  if (lines[0] !== header) return 'mismatch';
  if (lines[1] !== saved.title || lines.length !== blocks.length + 2) return 'invalid';

  const schema = schemaForProfile(working.profile);
  const live = new Map(working.doc.content?.map((node) => [node.attrs?.id, node]));
  const changes: ParagraphEdit[] = [];
  for (const [index, block] of blocks.entries()) {
    const prefix = marker(index);
    const line = lines[index + 2]!;
    if (line !== prefix && !line.startsWith(prefix + ' ')) return 'invalid';
    const after = line.slice(prefix.length + 1);
    const before = plain(block);
    if (before === null || unsafeLine.test(after)) return 'invalid';
    if (before === after) continue;
    if (!after.trim()) return 'invalid';
    const current = live.get(block.attrs!.id);
    // A local insertion can shift every paragraph. Never replace a deleted, formatted or edited block.
    const target = current && schema.nodeFromJSON(current).eq(schema.nodeFromJSON(block)) ? current : null;
    changes.push({ index, before, after, target });
  }
  return changes;
}

export function applyParagraphs(body: DocumentSnapshot, changes: ParagraphEdit[], selected: Set<number>) {
  const patches = new Map<DocumentNode, string>();
  for (const change of changes) {
    if (change.target && selected.has(change.index)) patches.set(change.target, change.after);
  }
  if (!patches.size || patches.size !== selected.size) return null;
  const content = body.doc.content!.map((node) => {
    const text = patches.get(node);
    if (!text) return node;
    patches.delete(node);
    return { ...node, content: [{ type: 'text', text }] };
  });
  if (patches.size) return null;
  const result = normalizeDocument({ ...body, doc: { ...body.doc, content } });
  return encoder.encode(JSON.stringify(result)).length <= hostedImportLimits.documentBytes ? result : null;
}
