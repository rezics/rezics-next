import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Fragment, type Node, type Schema } from '@tiptap/pm/model';
import { validLanguageTag } from './editor-domain-commands.ts';
import { editorSnapshot } from './rich-text-editor-snapshot.ts';

const maxPasteBytes = 32 * 1024;
const maxRows = 100;
export const maxGlossaryLocaleLength = 64;
const maxTermLength = 256;
const entryIdPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const controlCharacter = /[\x00-\x1f\x7f]/;

export type GlossaryPasteFormat = 'terms' | 'identified';

export interface GlossaryTerm {
  source: string;
  reading: string;
  translation: string;
  sourceLocale: string;
  translationLocale: string;
}

interface GlossaryEntry extends GlossaryTerm {
  line: number;
  id: string | null;
  match: null | 'same' | 'inspect' | GlossaryTerm;
}

interface GlossaryPreview {
  document: Node;
  entries: GlossaryEntry[];
}

type PreviewResult =
  | { preview: GlossaryPreview }
  | { error: 'tooLarge' | 'tooManyRows' | 'empty' | 'invalidLocales' }
  | { error: 'invalidRow' | 'duplicateId'; line: number };

export function glossaryPasteFits(input: string): boolean {
  return input.length <= maxPasteBytes && new TextEncoder().encode(input).length <= maxPasteBytes;
}

function blockId(entryId: string): string {
  return `glossary:${entryId}`;
}

function validLocale(value: unknown): value is string {
  return typeof value === 'string' && !!value && value.length <= maxGlossaryLocaleLength && validLanguageTag(value);
}

function validTerm({ source, reading, translation }: GlossaryTerm): boolean {
  return (
    [source, reading, translation].every(
      (term) => term.length <= 2 * maxTermLength && [...term].length <= maxTermLength && !controlCharacter.test(term),
    ) &&
    !!source.trim() &&
    !!translation.trim()
  );
}

function glossaryBlock(schema: Schema, id: string, term: GlossaryTerm): Node {
  const language = (lang: string) => schema.marks.language!.create({ lang, dir: 'auto' });
  const source = schema.text(term.source, [language(term.sourceLocale)]);
  const original = term.reading
    ? schema.nodes.ruby!.create({ rt: term.reading, lang: term.sourceLocale }, source)
    : source;
  return schema.nodes.paragraph!.create({ id }, [
    original,
    schema.nodes.hardBreak!.create(),
    schema.text(term.translation, [language(term.translationLocale)]),
  ]);
}

function termLocale(node: Node): string | null {
  const [mark] = node.marks;
  if (!node.isText || node.marks.length !== 1 || mark?.type.name !== 'language') return null;
  return validLocale(mark.attrs.lang) ? mark.attrs.lang : null;
}

function compareBlock(node: Node, entry: GlossaryEntry): GlossaryEntry['match'] {
  // Never flatten a user-edited block. Even a single text node can carry a spoiler.
  if (node.type.name !== 'paragraph' || node.marks.length || node.childCount !== 3) return 'inspect';
  const original = node.child(0);
  const translation = node.child(2);
  const ruby = original.type.name === 'ruby' ? original : null;
  if (ruby && (ruby.marks.length || ruby.childCount !== 1)) return 'inspect';
  const source = ruby ? ruby.child(0) : original;
  const sourceLocale = termLocale(source);
  const translationLocale = termLocale(translation);
  if (!sourceLocale || !translationLocale || sourceLocale.toLowerCase() === translationLocale.toLowerCase()) {
    return 'inspect';
  }
  const reading = ruby ? ruby.attrs.rt : '';
  if (typeof reading !== 'string') return 'inspect';
  const draft = { source: source.text!, reading, translation: translation.text!, sourceLocale, translationLocale };
  // Round-trip through the writer to require the exact break, marks, direction and default attributes.
  if (!validTerm(draft) || !node.eq(glossaryBlock(node.type.schema, node.attrs.id, draft))) return 'inspect';
  return draft.source === entry.source &&
    draft.reading === entry.reading &&
    draft.translation === entry.translation &&
    sourceLocale === entry.sourceLocale &&
    translationLocale === entry.translationLocale
    ? 'same'
    : draft;
}

export function previewGlossaryPaste(
  document: Node,
  input: string,
  format: GlossaryPasteFormat,
  sourceLocale: string,
  translationLocale: string,
): PreviewResult {
  if (!glossaryPasteFits(input)) return { error: 'tooLarge' };
  if (
    !validLocale(sourceLocale) ||
    !validLocale(translationLocale) ||
    sourceLocale.toLowerCase() === translationLocale.toLowerCase()
  ) {
    return { error: 'invalidLocales' };
  }

  const entries: GlossaryEntry[] = [];
  const byBlockId = new Map<string, Node | 'inspect' | null>();
  const identified = format === 'identified';
  for (const [index, row] of input.split(/\r\n?|\n/).entries()) {
    if (row === '') continue;
    if (entries.length === maxRows) return { error: 'tooManyRows' };
    const columns = row.split('\t');
    const line = index + 1;
    if (columns.length !== 3 && !(identified && columns.length === 4)) return { error: 'invalidRow', line };

    const [first = '', second = '', third = '', fourth] = columns;
    const id = identified ? first : null;
    const source = identified ? second : first;
    const hasReading = !identified || fourth !== undefined;
    const reading = hasReading ? (columns.at(-2) ?? '') : '';
    const translation = fourth ?? third;
    const entry: GlossaryEntry = {
      line,
      id,
      source,
      reading,
      translation,
      sourceLocale,
      translationLocale,
      match: null,
    };
    if ((id !== null && !entryIdPattern.test(id)) || !validTerm(entry)) {
      return { error: 'invalidRow', line };
    }
    if (id !== null) {
      const identity = blockId(id);
      if (byBlockId.has(identity)) return { error: 'duplicateId', line };
      byBlockId.set(identity, null);
    }
    entries.push(entry);
  }
  if (!entries.length) return { error: 'empty' };

  if (byBlockId.size) {
    document.descendants((node, _position, parent) => {
      const previous = byBlockId.get(node.attrs.id);
      if (previous === undefined) return;
      byBlockId.set(node.attrs.id, previous === null && parent === document ? node : 'inspect');
    });
    for (const entry of entries) {
      if (entry.id === null) continue;
      const block = byBlockId.get(blockId(entry.id));
      if (block) entry.match = block === 'inspect' ? block : compareBlock(block, entry);
    }
  }
  return { preview: { document, entries } };
}

export function applyGlossaryPaste(
  editor: Editor,
  preview: GlossaryPreview,
  selected: ReadonlySet<number>,
  isCurrent: () => boolean,
): 'applied' | 'stale' | 'invalid' {
  const current = () =>
    isCurrent() &&
    !editor.isDestroyed &&
    editor.isEditable &&
    !editor.view.composing &&
    editor.state.doc === preview.document;
  if (!current()) return 'stale';
  const entries = preview.entries.filter((entry) => entry.match === null && selected.has(entry.line));
  if (!entries.length) return 'invalid';

  const { schema, doc, tr } = editor.state;
  const blocks = entries.map((entry) => {
    const id = entry.id === null ? crypto.randomUUID() : blockId(entry.id);
    return glossaryBlock(schema, id, entry);
  });
  const transaction = closeHistory(tr.insert(doc.content.size, Fragment.fromArray(blocks)));
  // Imported terms stay literal, including when a cell looks like a URL.
  transaction.setMeta('documentAutoLink', true);
  try {
    editorSnapshot(transaction.doc, 'blocks');
  } catch {
    return 'invalid';
  }
  if (!current()) return 'stale';
  editor.view.dispatch(transaction);
  return editor.state.doc === doc ? 'invalid' : 'applied';
}
