import { fromMarkdown, type DocumentProfile } from '@rezics/document';
import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Fragment, type Node } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import {
  applyScriptMarks,
  maskScriptDelimiters,
  restoreScriptDelimiters,
  scriptDelimiter,
  type BlockMarkdownDialect,
} from './editor-block-source-scripts.ts';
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
] as const;
const commonmarkLiteralPairs = [...literalPairs, ['^', '^'], ['~', '~']] as const;

function unescapedMarker(source: string, marker: string, from: number): number {
  for (let at = source.indexOf(marker, from); at !== -1; at = source.indexOf(marker, at + marker.length)) {
    let start = at;
    while (start > 0 && source[start - 1] === '\\') start--;
    if (marker[0] === '\\' ? start === at : (at - start) % 2 === 0) return at;
  }
  return -1;
}

function* literalRanges(source: string, open: string, close: string) {
  let input = 0;
  for (;;) {
    const start = unescapedMarker(source, open, input);
    if (start === -1) break;
    const end = unescapedMarker(source, close, start + open.length);
    if (end === -1) break;
    input = end + close.length;
    yield { start, end: input };
  }
}

/** A complete unsupported notation span must retain its spelling through parsing. */
function preservesLiteralNotation(source: string, plain: string, dialect: BlockMarkdownDialect): boolean {
  const pairs = dialect === 'scripts' ? literalPairs : commonmarkLiteralPairs;
  for (const [open, close] of pairs) {
    let output = 0;
    for (const { start, end } of literalRanges(source, open, close)) {
      const found = plain.indexOf(source.slice(start, end), output);
      if (found === -1) return false;
      output = found + end - start;
    }
  }
  return true;
}

function* otherNotation(source: string) {
  for (const [open, close] of literalPairs) yield* literalRanges(source, open, close);
}

function fenceLength(text: string, marker: '`' | '~', minimum: number): number {
  const runs = text.matchAll(marker === '`' ? /`+/g : /~+/g);
  let length = minimum;
  for (const [run] of runs) length = Math.max(length, run.length + 1);
  return length;
}

function inlineSource(block: Node, escape: boolean, dialect: BlockMarkdownDialect): string | null {
  const output: string[] = [];
  let script = '';
  for (let index = 0; index < block.childCount; index++) {
    const node = block.child(index);
    const raw = node.text;
    if (!raw || !oneLine.test(raw)) return null;
    let delimiter = '';
    let emphasis = 0;
    for (const mark of node.marks) {
      const name = mark.type.name;
      if (name === 'bold') emphasis += 2;
      else if (name === 'italic') emphasis++;
      else if (name !== 'code') {
        const marker = dialect === 'scripts' ? scriptDelimiter(name) : '';
        if (!marker || delimiter) return null;
        delimiter = marker;
      }
    }
    if (delimiter !== script) {
      output.push(script, delimiter);
      script = delimiter;
    }
    if (node.marks.some((mark) => mark.type.name === 'code')) {
      if (node.marks.length !== 1) return null;
      const fence = '`'.repeat(fenceLength(raw, '`', 1));
      // CommonMark removes one surrounding space unless every character is a space.
      const value = /^ +$/u.test(raw) ? raw : ' ' + raw + ' ';
      output.push(fence + value + fence);
      continue;
    }
    const fence = '*'.repeat(emphasis);
    // Fall back to ASCII escapes only when ordinary source would change the native node.
    let value = escape ? raw.replace(/[!-/:-@[-`{-~]/gu, '\\$&') : raw;
    if (!escape && dialect === 'scripts' && /[~^]/u.test(raw)) {
      const literals = new Uint8Array(raw.length);
      for (const { start, end } of otherNotation(raw)) literals.fill(1, start, end);
      value = raw.replace(/[~^]/gu, (marker, offset: number) => (literals[offset] ? marker : '\\' + marker));
    }
    // A literal space before the bold closer makes it ineligible to close in CommonMark.
    if (delimiter && emphasis === 2) value = value.replace(/ +$/u, (spaces) => '&#32;'.repeat(spaces.length));
    output.push(fence + value + fence);
  }
  output.push(script);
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

function projectBlock(block: Node, escape: boolean, dialect: BlockMarkdownDialect): string | null {
  if (!block.attrs.id || block.marks.length !== 0 || block.content.size > maxSnapshotBytes) return null;
  if (block.type.name === 'codeBlock') return codeSource(block);
  if (block.type.name !== 'paragraph' && block.type.name !== 'heading') return null;
  const source = inlineSource(block, escape, dialect);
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
function readBlock(block: Node, source: string, profile: DocumentProfile, dialect: BlockMarkdownDialect): Node | null {
  if (source.length > maxSnapshotBytes || /[\0\r]/u.test(source)) return null;
  try {
    if (block.type.name === 'codeBlock') return readCodeSource(block, source);
    if (!oneLine.test(source) || (!source.trim() && source !== '')) return null;
    const parse = (markdown: string) => {
      const parsed = fromMarkdown(markdown, profile).doc.content;
      const entry = parsed?.[0];
      if (parsed?.length !== 1 || entry?.type !== block.type.name) return null;
      if (
        entry.content?.some((node) => node.type !== 'text' || node.marks?.some((mark) => !inlineMarks.has(mark.type)))
      )
        return null;
      return entry;
    };
    const entry = parse(source);
    if (!entry) return null;
    // A nonempty line such as a standalone CommonMark reference definition can be consumed without a block.
    if (
      (!entry.content?.length && source !== '' && block.type.name === 'paragraph') ||
      (block.type.name === 'heading' && !/^#{1,6}(?: |$)/u.test(source))
    )
      return null;
    const plain = entry.content?.map((node) => node.text ?? '').join('') ?? '';
    if (!preservesLiteralNotation(source, plain, dialect)) return null;
    const schema = block.type.schema;
    let nodes = entry.content?.map((node) => schema.nodeFromJSON(node)) ?? [];
    const masked = dialect === 'scripts' ? maskScriptDelimiters(source, plain, otherNotation(source)) : null;
    if (masked) {
      const alternative = parse(masked.source);
      if (!alternative || alternative.attrs?.level !== entry.attrs?.level) return null;
      const candidates = alternative.content?.map((node) => schema.nodeFromJSON(node)) ?? [];
      const restored = candidates.map((node) =>
        schema.text(restoreScriptDelimiters(node.text!, masked.markers), node.marks),
      );
      // Keep CommonMark's interpretation of everything other than the opted-in script delimiters.
      if (!Fragment.fromArray(restored).eq(Fragment.fromArray(nodes))) return null;
      nodes = applyScriptMarks(candidates, masked.markers);
    }
    return block.type.createChecked(
      {
        ...block.attrs,
        ...(entry.type === 'heading' ? { level: entry.attrs?.level } : {}),
      },
      nodes,
    );
  } catch {
    return null;
  }
}

/** Compare inserted source with the same restricted projection used for a single block. */
export function matchesBlockMarkdown(block: Node, source: string): boolean {
  if (!['paragraph', 'heading', 'codeBlock'].includes(block.type.name)) return false;
  if (block.type.name !== 'codeBlock' && /[<>]/u.test(source) && source.replace(/^#{1,6} /u, '') !== block.textContent)
    return false;
  return readBlock(block, source, 'blocks', 'commonmark')?.eq(block) === true;
}

/** Only expose a projection when it reconstructs the exact original native node. */
export function editableBlockMarkdown(
  block: Node,
  profile: DocumentProfile,
  dialect: BlockMarkdownDialect = 'commonmark',
): string | null {
  const source = projectBlock(block, false, dialect);
  if (source === null) return null;
  if (readBlock(block, source, profile, dialect)?.eq(block)) return source;
  if (block.type.name === 'codeBlock') return null;
  const escaped = projectBlock(block, true, dialect);
  return escaped !== null && escaped !== source && readBlock(block, escaped, profile, dialect)?.eq(block)
    ? escaped
    : null;
}

export type BlockMarkdownTarget = Readonly<{
  doc: Node;
  block: Node;
  position: number;
  anchor: number;
  head: number;
  profile: DocumentProfile;
  dialect: BlockMarkdownDialect;
  source: string;
}>;

export function captureBlockMarkdown(
  editor: Editor,
  profile: DocumentProfile,
  dialect: BlockMarkdownDialect = 'commonmark',
): BlockMarkdownTarget | null {
  if (editor.isDestroyed || !editor.isEditable || editor.view.composing) return null;
  const { selection, doc } = editor.state;
  if (!(selection instanceof TextSelection)) return null;
  const { $from, $to } = selection;
  if ($from.depth !== 1 || $to.depth !== 1 || $from.before(1) !== $to.before(1)) return null;
  const block = $from.parent;
  const source = editableBlockMarkdown(block, profile, dialect);
  if (source === null) return null;
  const position = $from.before(1);
  return {
    doc,
    block,
    position,
    anchor: selection.anchor - position - 1,
    head: selection.head - position - 1,
    profile,
    dialect,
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
  const replacement = readBlock(target.block, source, target.profile, target.dialect);
  if (!replacement || editableBlockMarkdown(replacement, target.profile, target.dialect) === null) return 'invalid';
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
