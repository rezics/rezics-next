import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Fragment, type Node } from '@tiptap/pm/model';
import { validLanguageTag } from './editor-domain-commands.ts';
import { editorSnapshot } from './rich-text-editor-snapshot.ts';

const maxPasteBytes = 32 * 1024;
const maxRows = 100;
export const maxGlossaryLocaleLength = 64;
const maxTermLength = 256;
const entryIdPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const controlCharacter = /[\x00-\x1f\x7f]/;

export type GlossaryPasteFormat = 'terms' | 'identified';

interface GlossaryEntry {
  line: number;
  id: string | null;
  source: string;
  reading: string;
  translation: string;
  exists: boolean;
}

interface GlossaryPreview {
  document: Node;
  sourceLocale: string;
  translationLocale: string;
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

export function previewGlossaryPaste(
  document: Node,
  input: string,
  format: GlossaryPasteFormat,
  sourceLocale: string,
  translationLocale: string,
): PreviewResult {
  if (!glossaryPasteFits(input)) return { error: 'tooLarge' };
  if (
    !sourceLocale ||
    !translationLocale ||
    sourceLocale.length > maxGlossaryLocaleLength ||
    translationLocale.length > maxGlossaryLocaleLength ||
    !validLanguageTag(sourceLocale) ||
    !validLanguageTag(translationLocale) ||
    sourceLocale.toLowerCase() === translationLocale.toLowerCase()
  ) {
    return { error: 'invalidLocales' };
  }

  const entries: GlossaryEntry[] = [];
  const byBlockId = new Map<string, GlossaryEntry>();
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
    if (
      (id !== null && !entryIdPattern.test(id)) ||
      !source.trim() ||
      !translation.trim() ||
      [source, reading, translation].some((term) => [...term].length > maxTermLength || controlCharacter.test(term))
    ) {
      return { error: 'invalidRow', line };
    }
    const entry = { line, id, source, reading, translation, exists: false };
    if (id !== null) {
      const identity = blockId(id);
      if (byBlockId.has(identity)) return { error: 'duplicateId', line };
      byBlockId.set(identity, entry);
    }
    entries.push(entry);
  }
  if (!entries.length) return { error: 'empty' };

  if (byBlockId.size) {
    document.descendants((node) => {
      const entry = byBlockId.get(node.attrs.id);
      if (entry) entry.exists = true;
    });
  }
  return { preview: { document, sourceLocale, translationLocale, entries } };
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
  const entries = preview.entries.filter((entry) => !entry.exists && selected.has(entry.line));
  if (!entries.length) return 'invalid';

  const { schema, doc, tr } = editor.state;
  const sourceLanguage = schema.marks.language!.create({ lang: preview.sourceLocale, dir: 'auto' });
  const translationLanguage = schema.marks.language!.create({ lang: preview.translationLocale, dir: 'auto' });
  const blocks = entries.map((entry) => {
    const id = entry.id === null ? crypto.randomUUID() : blockId(entry.id);
    const source = schema.text(entry.source, [sourceLanguage]);
    const original = entry.reading
      ? schema.nodes.ruby!.create({ rt: entry.reading, lang: preview.sourceLocale }, source)
      : source;
    return schema.nodes.paragraph!.create({ id }, [
      original,
      schema.nodes.hardBreak!.create(),
      schema.text(entry.translation, [translationLanguage]),
    ]);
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
