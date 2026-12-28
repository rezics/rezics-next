import {
  normalizeDocument,
  parseDocument,
  serializeDocument,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import type { KnowledgeHistoryBinding, KnowledgeHistoryOperations } from './history';
import { compareIndexedBlocks } from './block-comparison';
import { isKnowledgeId, type KnowledgePrivateHead } from './private-knowledge';
import { admitReferenceManifest } from './reference-model';

const format = 'rezics-note-writing-v1';
const limit = 2 * 1024 * 1024;
const bytes = (value: string) => new TextEncoder().encode(value).length;
const key = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
// An empty ID denotes the title. A third field inserts a paragraph after a saved block (or at the start).
type Edit = [id: string, text: string, after?: string];
export type WritingFile = {
  format: typeof format;
  accountId: string;
  notebookId: string;
  documentId: string;
  revisionId: string;
  sha256: string;
  requireUnshared?: true;
  edits: Edit[];
};

function index(body: DocumentSnapshot) {
  return new Map(body.doc.content!.map((block, i) => [String(block.attrs?.id), { block, position: i + 1 }]));
}

function plain(block?: DocumentNode) {
  if (!block || (block.type !== 'paragraph' && block.type !== 'heading')) return;
  if (!block.content?.length) return '';
  const part = block.content[0]!;
  if (block.content.length === 1 && part.type === 'text' && !part.marks?.length) return part.text;
}

// Capture changed writing only. Never serialize the head, rich nodes, reference targets or a pending command.
export function captureWriting(
  head: KnowledgePrivateHead,
  draft: Pick<KnowledgePrivateHead, 'title' | 'body' | 'language' | 'licence' | 'references' | 'subjectIds'>,
  requireUnshared = false,
) {
  const { accountId, notebookId, documentId, revisionId, sha256 } = head;
  const edits: Edit[] = [];
  if (draft.title !== head.title) edits.push(['', draft.title]);
  const base = index(head.body);
  const local = index(draft.body);
  const { pairs } = compareIndexedBlocks(base, local);
  let partial =
    head.language !== draft.language ||
    head.licence !== draft.licence ||
    JSON.stringify(head.subjectIds) !== JSON.stringify(draft.subjectIds) ||
    JSON.stringify(head.references ?? []) !== JSON.stringify(draft.references ?? []) ||
    pairs.some(({ reordered, right }) => reordered || !right);
  let after = '';
  for (const [id, { block }] of local) {
    const before = base.get(id)?.block;
    if (before) after = id;
    if (before && JSON.stringify(before) === JSON.stringify(block)) continue;
    const text = plain(block);
    if (before && text !== undefined && plain(before) !== undefined && text !== plain(before)) {
      edits.push([id, text]);
      if (before.type !== block.type || JSON.stringify(before.attrs) !== JSON.stringify(block.attrs)) partial = true;
    } else if (!before && block.type === 'paragraph' && text !== undefined) {
      edits.push([id, text, after]);
      if (block.attrs?.textAlign || block.attrs?.lang || block.attrs?.dir) partial = true;
    } else partial = true;
  }
  const json = JSON.stringify({
    format, accountId, notebookId, documentId, revisionId, sha256, edits,
    ...(requireUnshared && { requireUnshared: true }),
  });
  return { json, partial, file: bytes(json) <= limit ? parseWriting(json, head) : null };
}

function parseWriting(json: string, head: KnowledgePrivateHead): WritingFile | null {
  const file = JSON.parse(json);
  if (
    !file ||
    file.format !== format ||
    file.accountId !== head.accountId ||
    file.notebookId !== head.notebookId ||
    file.documentId !== head.documentId ||
    !isKnowledgeId(file.revisionId) ||
    typeof file.sha256 !== 'string' ||
    !/^[0-9a-f]{64}$/.test(file.sha256) ||
    (file.requireUnshared !== undefined && file.requireUnshared !== true) ||
    Object.keys(file).length !== (file.requireUnshared ? 8 : 7) ||
    !Array.isArray(file.edits) ||
    !file.edits.length ||
    file.edits.length > 10000
  )
    return null;
  const seen = new Set<string>();
  for (const entry of file.edits) {
    if (!Array.isArray(entry) || (entry.length !== 2 && entry.length !== 3)) return null;
    const [id, text, after] = entry;
    if (
      seen.has(id) ||
      typeof text !== 'string' ||
      /[\u0000\r\n\uD800-\uDFFF]/u.test(text) ||
      (id === '' ? after !== undefined || text.length > 512 : !key(id)) ||
      (after !== undefined && after !== '' && !key(after))
    )
      return null;
    seen.add(id);
  }
  return file;
}

export async function readWriting(file: File, head: KnowledgePrivateHead) {
  if (file.size > limit) return null;
  return parseWriting(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()), head);
}

/** Only the two revision IDs go to comparison. Never use an address or an access decision from a file. */
export async function verifyWritingBase(
  head: KnowledgePrivateHead,
  file: WritingFile,
  history: KnowledgeHistoryOperations | undefined,
  expected: KnowledgeHistoryBinding,
): Promise<Pick<KnowledgePrivateHead, 'title' | 'body'> | 'invalid' | 'unavailable' | 'retired' | 'signed-out'> {
  if (file.revisionId === head.revisionId) return file.sha256 === head.sha256 ? head : 'invalid';
  if (!history) return 'unavailable';
  const pair = { leftRevisionId: file.revisionId, rightRevisionId: head.revisionId };
  const compared = await history.compare({ notebookId: head.notebookId, documentId: head.documentId }, pair, expected);
  if (compared.state !== 'ready') {
    if (compared.state === 'retired' || compared.state === 'signed-out') return compared.state;
    return 'unavailable';
  }
  const { documentId, left, right } = compared.comparison;
  if (
    documentId !== head.documentId ||
    left.documentId !== documentId ||
    right.documentId !== documentId ||
    left.revisionId !== file.revisionId ||
    right.revisionId !== head.revisionId ||
    left.sha256 !== file.sha256 ||
    right.sha256 !== head.sha256
  )
    return 'invalid';
  return left;
}

export function reviewWriting(
  file: WritingFile,
  base: Pick<KnowledgePrivateHead, 'title' | 'body'>,
  head: KnowledgePrivateHead,
) {
  const old = index(base.body);
  const now = index(head.body);
  return file.edits.map(([id, text, after]) => {
    const before = old.get(id);
    const current = now.get(id);
    const previous = id ? plain(before?.block) : base.title;
    const saved = id ? plain(current?.block) : head.title;
    if (after === undefined ? previous === undefined || previous === text : before || (after && !old.has(after)))
      throw new Error('Invalid writing base');
    const position = after === undefined ? current?.position : after === '' ? 0 : now.get(after)?.position;
    const same = saved === text;
    const available =
      after === undefined
        ? saved !== undefined && before?.block.type === current?.block.type
        : !current && position !== undefined;
    return {
      id,
      text,
      saved,
      position,
      insert: after !== undefined,
      same,
      available,
      conflict: available && !same && previous !== saved,
    };
  });
}

export function applyWriting(file: WritingFile, head: KnowledgePrivateHead, selected: Set<string>) {
  let title = head.title;
  const replacements = new Map<string, string>();
  const additions = new Map<string, DocumentNode[]>();
  for (const [id, text, after] of file.edits) {
    if (!selected.has(id)) continue;
    if (!id) title = text;
    else if (after === undefined) replacements.set(id, text);
    else {
      const group = additions.get(after) ?? [];
      group.push({ type: 'paragraph', attrs: { id }, ...(text && { content: [{ type: 'text', text }] }) });
      additions.set(after, group);
    }
  }
  const content = [...(additions.get('') ?? [])];
  for (const block of head.body.doc.content!) {
    const id = String(block.attrs?.id);
    const text = replacements.get(id);
    content.push(text === undefined ? block : { ...block, content: text ? [{ type: 'text', text }] : [] });
    for (const addition of additions.get(id) ?? []) content.push(addition);
  }
  const body = normalizeDocument(parseDocument({ ...head.body, doc: { ...head.body.doc, content } }));
  if (bytes(serializeDocument(body)) > limit || !admitReferenceManifest(body, head.references ?? [])) return null;
  return { title, body };
}
