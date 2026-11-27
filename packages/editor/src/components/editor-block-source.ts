import { fromMarkdown, type DocumentProfile } from '@rezics/document';
import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import type { Node } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { editorSnapshot, maxSnapshotBytes } from './rich-text-editor-snapshot.ts';

const inlineMarks = new Set(['bold', 'italic', 'code']);
const oneLine = /^[^\n\r\0]*$/u;
const openingFence = /^(`{3,}|~{3,})([A-Za-z0-9_.+#-]{0,64})$/u;
const possibleClosingFence = /^ {0,3}(`+|~+)[ \t]*$/u;
const codeLanguage = /^[A-Za-z0-9_.+#-]{0,64}$/u;

const literalPairs = [
  ['$$', '$$'],
  ['$', '$'],
  ['\\(', '\\)'],
  ['\\[', '\\]'],
  ['[[', ']]'],
  ['<sup>', '</sup>'],
  ['<sub>', '</sub>'],
  ['^', '^'],
  ['~', '~'],
] as const;

function unescapedMarker(source: string, marker: string, from: number): number {
  for (let at = source.indexOf(marker, from); at !== -1; at = source.indexOf(marker, at + marker.length)) {
    let start = at;
    while (start > 0 && source[start - 1] === '\\') start--;
    if (marker[0] === '\\' ? start === at : (at - start) % 2 === 0) return at;
  }
  return -1;
}

/** A complete unsupported notation span may be literal text, but never lose its spelling to inline Markdown. */
function preservesLiteralNotation(source: string, plain: string): boolean {
  for (const [open, close] of literalPairs) {
    let input = 0;
    let output = 0;
    for (;;) {
      const start = unescapedMarker(source, open, input);
      if (start === -1) break;
      const end = unescapedMarker(source, close, start + open.length);
      if (end === -1) break;
      input = end + close.length;
      const span = source.slice(start, input);
      const found = plain.indexOf(span, output);
      if (found === -1) return false;
      output = found + span.length;
    }
  }
  return true;
}

function fenceLength(text: string, marker: '`' | '~', minimum: number): number {
  const runs = text.matchAll(marker === '`' ? /`+/g : /~+/g);
  let length = minimum;
  for (const [run] of runs) length = Math.max(length, run.length + 1);
  return length;
}

function inlineSource(block: Node, escape: boolean): string | null {
  const output: string[] = [];
  for (let index = 0; index < block.childCount; index++) {
    const node = block.child(index);
    const raw = node.text;
    if (!raw || !oneLine.test(raw) || node.marks.some((mark) => !inlineMarks.has(mark.type.name))) return null;
    if (node.marks.some((mark) => mark.type.name === 'code')) {
      if (node.marks.length !== 1) return null;
      const fence = '`'.repeat(fenceLength(raw, '`', 1));
      // CommonMark removes one surrounding space unless every character is a space.
      const value = /^ +$/u.test(raw) ? raw : ' ' + raw + ' ';
      output.push(fence + value + fence);
      continue;
    }
    const marks = node.marks.reduce((count, mark) => count + (mark.type.name === 'bold' ? 2 : 1), 0);
    const fence = '*'.repeat(marks);
    // Fall back to ASCII escapes only when ordinary source would change the native node.
    const value = escape ? raw.replace(/[!-/:-@[-`{-~]/gu, '\\$&') : raw;
    output.push(fence + value + fence);
  }
  return output.join('');
}

function codeSource(block: Node): string | null {
  const raw = block.textContent;
  const language = block.attrs.language ?? '';
  if (/[\0\r]/u.test(raw) || !codeLanguage.test(language) || block.childCount !== (raw ? 1 : 0)) return null;
  const backticks = fenceLength(raw, '`', 3);
  const tildes = fenceLength(raw, '~', 3);
  const fence = backticks <= tildes ? '`'.repeat(backticks) : '~'.repeat(tildes);
  return [fence + language, ...(raw ? [raw] : []), fence].join('\n');
}

function projectBlock(block: Node, escape: boolean): string | null {
  if (!block.attrs.id || block.marks.length !== 0 || block.content.size > maxSnapshotBytes) return null;
  if (block.type.name === 'codeBlock') return codeSource(block);
  if (block.type.name !== 'paragraph' && block.type.name !== 'heading') return null;
  const source = inlineSource(block, escape);
  if (source === null) return null;
  return block.type.name === 'heading' ? '#'.repeat(block.attrs.level) + ' ' + source : source;
}

function readCodeSource(block: Node, source: string): Node | null {
  const lines = source.split('\n');
  const opening = openingFence.exec(lines[0] ?? '');
  if (!opening || lines.length < 2 || lines.at(-1) !== opening[1]) return null;
  const body = lines.slice(1, -1);
  for (const line of body) {
    const match = possibleClosingFence.exec(line);
    if (match && match[1]![0] === opening[1]![0] && match[1]!.length >= opening[1]!.length) return null;
  }
  const raw = body.join('\n');
  return block.type.createChecked(
    { ...block.attrs, language: opening[2] || null },
    raw ? block.type.schema.text(raw) : undefined,
  );
}

/** Decode one block, reattaching transport-independent block metadata only to that same block. */
function readBlock(block: Node, source: string, profile: DocumentProfile): Node | null {
  if (source.length > maxSnapshotBytes || /[\0\r]/u.test(source)) return null;
  try {
    if (block.type.name === 'codeBlock') return readCodeSource(block, source);
    if (!oneLine.test(source) || (!source.trim() && source !== '')) return null;
    const parsed = fromMarkdown(source, profile).doc.content;
    const entry = parsed?.[0];
    if (parsed?.length !== 1 || entry?.type !== block.type.name) return null;
    if (entry.content?.some((node) => node.type !== 'text' || node.marks?.some((mark) => !inlineMarks.has(mark.type))))
      return null;
    // A nonempty line such as a standalone CommonMark reference definition can be consumed without a block.
    if (
      (!entry.content?.length && source !== '' && block.type.name === 'paragraph') ||
      (block.type.name === 'heading' && !/^#{1,6}(?: |$)/u.test(source))
    )
      return null;
    const plain = entry.content?.map((node) => node.text ?? '').join('') ?? '';
    if (!preservesLiteralNotation(source, plain)) return null;
    return block.type.createChecked(
      {
        ...block.attrs,
        ...(entry.type === 'heading' ? { level: entry.attrs?.level } : {}),
      },
      entry.content?.map((node) => block.type.schema.nodeFromJSON(node)),
    );
  } catch {
    return null;
  }
}

/** Only expose a projection when it reconstructs the exact original native node. */
export function editableBlockMarkdown(block: Node, profile: DocumentProfile): string | null {
  const source = projectBlock(block, false);
  if (source === null) return null;
  if (readBlock(block, source, profile)?.eq(block)) return source;
  if (block.type.name === 'codeBlock') return null;
  const escaped = projectBlock(block, true);
  return escaped !== null && escaped !== source && readBlock(block, escaped, profile)?.eq(block) ? escaped : null;
}

export type BlockMarkdownTarget = Readonly<{
  doc: Node;
  block: Node;
  position: number;
  anchor: number;
  head: number;
  profile: DocumentProfile;
  source: string;
}>;

export function captureBlockMarkdown(editor: Editor, profile: DocumentProfile): BlockMarkdownTarget | null {
  if (editor.isDestroyed || !editor.isEditable || editor.view.composing) return null;
  const { selection, doc } = editor.state;
  if (!(selection instanceof TextSelection)) return null;
  const { $from, $to } = selection;
  if ($from.depth !== 1 || $to.depth !== 1 || $from.before(1) !== $to.before(1)) return null;
  const block = $from.parent;
  const source = editableBlockMarkdown(block, profile);
  if (source === null) return null;
  const position = $from.before(1);
  return {
    doc,
    block,
    position,
    anchor: selection.anchor - position - 1,
    head: selection.head - position - 1,
    profile,
    source,
  };
}

export type BlockMarkdownResult = 'applied' | 'unchanged' | 'stale' | 'invalid';

/** Apply to the captured visit/document in one native history transaction. */
export function applyBlockMarkdown(
  editor: Editor,
  target: BlockMarkdownTarget,
  source: string,
  isCurrent: () => boolean,
): BlockMarkdownResult {
  const current = () =>
    isCurrent() &&
    !editor.isDestroyed &&
    editor.isEditable &&
    !editor.view.composing &&
    editor.state.doc === target.doc;
  if (!current()) return 'stale';
  if (source === target.source) return 'unchanged';
  const replacement = readBlock(target.block, source, target.profile);
  if (!replacement || editableBlockMarkdown(replacement, target.profile) === null) return 'invalid';
  if (replacement.eq(target.block)) return 'unchanged';
  const { position, block } = target;
  const transaction = closeHistory(editor.state.tr);
  if (!replacement.sameMarkup(block)) transaction.setNodeMarkup(position, undefined, replacement.attrs);
  if (!replacement.content.eq(block.content))
    transaction.replaceWith(position + 1, position + block.nodeSize - 1, replacement.content);
  const selectionPos = (offset: number) => position + 1 + Math.min(offset, replacement.content.size);
  transaction.setSelection(
    TextSelection.create(transaction.doc, selectionPos(target.anchor), selectionPos(target.head)),
  );
  // Keep literal Markdown text literal; an appended input-link heuristic does not belong to an explicit replacement.
  transaction.setMeta('documentAutoLink', true);
  try {
    editorSnapshot(transaction.doc, target.profile);
  } catch {
    return 'invalid';
  }
  if (!current()) return 'stale';
  editor.view.dispatch(transaction.scrollIntoView());
  return editor.state.doc === target.doc ? 'invalid' : 'applied';
}
