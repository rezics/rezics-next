import { normalizeDocument, schemaForProfile, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import type { Locale } from '../paraglide/runtime.js';
import { graphemes } from '../threads/prose-prefix';
import { hostedImportLimits, readUtf8 } from './hosted-import-archive';
import type { ManuscriptView } from './manuscript-contract';
import { returnCopy } from './manuscript-return-copy';

const encoder = new TextEncoder();
const unsafeLine = /[\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;
const reserved = /[⟦⟧]/u;
const emphasis = new Set(['bold', 'italic', 'underline', 'strike']);
const omitted = '⟦—⟧';
const marker = (index: number) => ('[' + (index + 1) + ']') as `[${number}]`;
const instructions = (copy: typeof returnCopy.en) => copy.guide + ' ' + copy.protected;

type Part = { before: string; after: string; locked: boolean };
export type ParagraphEdit = {
  index: number;
  parts: Part[];
  target: DocumentNode | null;
};

// The file inserts delimiters between runs. Check the actual text without those
// delimiters too, so a combining mark cannot change the adjacent protected glyph.
function separate(texts: string[]) {
  const text = texts.join('');
  if (text.length > 8192) return false;
  const boundaries = graphemes.segment(text);
  let offset = 0;
  for (const part of texts) {
    if (boundaries.containing(offset)?.index !== offset) return false;
    offset += part.length;
  }
  return true;
}

function paragraph(node: DocumentNode, mixed: boolean) {
  if (node.type !== 'paragraph' || !node.attrs?.id) return null;
  const runs = node.content ?? [];
  if (!runs.length) return [{ before: '', locked: false }];
  if (
    runs.length > 32 ||
    runs.some(
      (run) =>
        run.type !== 'text' ||
        !run.text ||
        unsafeLine.test(run.text) ||
        run.marks?.some((mark) => !emphasis.has(mark.type)),
    )
  )
    return null;
  if (mixed && runs.some((run) => reserved.test(run.text!))) return null;
  if (runs.length === 1 && !runs[0]!.marks?.length) return [{ before: runs[0]!.text!, locked: false }];
  if (
    runs.some((run, i) => i && !run.marks?.length && !runs[i - 1]!.marks?.length) ||
    !separate(runs.map((run) => run.text!))
  )
    return null;

  let ordinal = 0;
  return runs.map((run) =>
    run.marks?.length
      ? { before: '⟦' + ++ordinal + ' ' + run.text + '⟧', locked: true }
      : { before: run.text!, locked: false },
  );
}

export function reviewLines(saved: ManuscriptView) {
  const blocks = saved.body.doc.content ?? [];
  if (blocks.length > hostedImportLimits.documentNodes) return 'limit' as const;
  if (!saved.title || unsafeLine.test(saved.title)) return 'unsupported' as const;
  // Preserve the original numbered format for existing plain chapters, including literal brackets.
  const mixed = blocks.some(
    (block) =>
      block.type !== 'paragraph' ||
      !block.attrs?.id ||
      block.content?.some((run) => run.type !== 'text' || run.marks?.length || unsafeLine.test(run.text ?? '')),
  );
  const lines = [];
  let editable = 0;
  let example: string | undefined;
  let withheld = 0;
  for (const [index, block] of blocks.entries()) {
    const parts = paragraph(block, mixed);
    const text = parts ? parts.map((part) => part.before).join('') : omitted;
    const line = marker(index) + (text ? ' ' + text : '');
    lines.push(line);
    if (!parts) withheld++;
    else {
      if (parts.some((part) => !part.locked)) editable++;
      if (parts.some((part) => part.locked)) example ??= line;
    }
  }
  if (!editable) return 'unsupported' as const;
  return { lines, editable, example, withheld, mixed: !!example || !!withheld };
}

/** The fingerprint names an expected source. It grants no access and authenticates no reviewer. */
export async function chapterCopy(saved: ManuscriptView, locale: Locale = 'en') {
  const source = reviewLines(saved);
  if (typeof source === 'string') return source;
  const { catalogueId, documentId, revisionId, sha256, title } = saved;
  const key = encoder.encode(JSON.stringify([catalogueId, documentId, revisionId, sha256]));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', key));
  const fingerprint = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const header = (source.mixed ? 'REZICS Chapter 2 · ' : 'REZICS Chapter 1 · ') + fingerprint;
  const preface = source.mixed ? [header, title, instructions(returnCopy[locale])] : [header, title];
  const file = new Blob([[...preface, ...source.lines].join('\n\n') + '\n'], { type: 'text/plain;charset=utf-8' });
  if (file.size > hostedImportLimits.sourceBytes) return 'limit' as const;
  return { header, file, name: 'chapter-' + fingerprint.slice(0, 12) + '.txt' };
}

// Consume the exact saved runs in order. There is no editable gap before,
// between or after marked runs unless the saved paragraph already had one.
function readParts(block: DocumentNode, text: string, mixed: boolean): Part[] | null {
  const parts = paragraph(block, mixed);
  if (!parts || unsafeLine.test(text)) return null;
  const edits: Part[] = [];
  let cursor = 0;
  for (const [i, part] of parts.entries()) {
    if (part.locked) {
      if (!text.startsWith(part.before, cursor)) return null;
      cursor += part.before.length;
      edits.push({ ...part, after: part.before });
    } else {
      const end = i + 1 === parts.length ? text.length : text.indexOf('⟦', cursor);
      if (end < 0) return null;
      const after = text.slice(cursor, end);
      if ((mixed && reserved.test(after)) || (after !== part.before && !after.trim())) return null;
      edits.push({ ...part, after });
      cursor = end;
    }
  }
  if (cursor !== text.length || !edits.some((part) => part.before !== part.after)) return null;
  if (parts.length > 1 && !separate(edits.map((part, i) => (part.locked ? block.content![i]!.text! : part.after))))
    return null;
  return edits;
}

export async function compareChapter(
  file: File,
  header: string,
  saved: ManuscriptView,
  working: DocumentSnapshot,
): Promise<'limit' | 'invalid' | 'mismatch' | `[${number}]` | ParagraphEdit[]> {
  if (file.size > hostedImportLimits.sourceBytes) return 'limit';
  if (!/\.txt$/i.test(file.name)) return 'invalid';
  const source = reviewLines(saved);
  if (typeof source === 'string') return 'invalid';
  const offset = source.mixed ? 3 : 2;
  const count = source.lines.length + offset;
  let lines;
  try {
    const text = readUtf8(new Uint8Array(await file.arrayBuffer())).replaceAll('\r\n', '\n');
    const split = text.split('\n', count * 2 + 1);
    if (split.length > count * 2) return 'invalid';
    lines = split.filter(Boolean);
  } catch {
    return 'invalid';
  }
  if (!/^REZICS Chapter [12] · /.test(lines[0] ?? '')) return 'invalid';
  if (lines[0] !== header) return 'mismatch';
  if (lines[1] !== saved.title || lines.length !== count) return 'invalid';
  if (source.mixed && !Object.values(returnCopy).some((copy) => instructions(copy) === lines[2])) return 'invalid';

  const schema = schemaForProfile(working.profile);
  const live = new Map(working.doc.content?.map((node) => [node.attrs?.id, node]));
  const changes: ParagraphEdit[] = [];
  for (const [index, block] of saved.body.doc.content!.entries()) {
    const line = lines[index + offset]!;
    if (line === source.lines[index]) continue;
    const prefix = marker(index);
    if (!line.startsWith(prefix + ' ')) return prefix;
    const parts = readParts(block, line.slice(prefix.length + 1), source.mixed);
    if (!parts) return prefix;
    const current = live.get(block.attrs!.id);
    // A local insertion can shift every paragraph. Never replace a deleted, formatted or edited block.
    const target = current && schema.nodeFromJSON(current).eq(schema.nodeFromJSON(block)) ? current : null;
    changes.push({ index, parts, target });
  }
  return changes;
}

export function applyParagraphs(body: DocumentSnapshot, changes: ParagraphEdit[], selected: Set<number>) {
  const patches = new Map<DocumentNode, Part[]>();
  for (const change of changes) {
    if (change.target && selected.has(change.index)) patches.set(change.target, change.parts);
  }
  if (!patches.size || patches.size !== selected.size) return null;
  const content = body.doc.content!.map((node) => {
    const parts = patches.get(node);
    if (!parts) return node;
    patches.delete(node);
    return {
      ...node,
      content: parts.map((part, i) => (part.locked ? node.content![i]! : { type: 'text', text: part.after })),
    };
  });
  if (patches.size) return null;
  const result = normalizeDocument({ ...body, doc: { ...body.doc, content } });
  return encoder.encode(JSON.stringify(result)).length <= hostedImportLimits.documentBytes ? result : null;
}
