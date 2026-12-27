import { countDocumentText, documentText, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import type { ManuscriptView } from './manuscript-contract';
import { manuscriptCopy } from './manuscript-editor-copy';
import { exportCopy } from './manuscript-export-copy';

export type ExportOptions = {
  byline: string;
  language: string | null;
  range: { first: number; last: number } | null;
};

export type ExportSection = {
  title: string;
  number: number;
  depth: number;
  text: string;
  language: string | null;
  licence: string;
  revision: string;
  older: boolean;
  media: boolean;
  words: number;
};

export type ExportRow = ExportSection | { part: string; depth: number };
export type BlockedChapter = {
  number: number;
  title: string;
  issue: 'missing' | 'post' | 'translation' | 'unsupported';
};
export type ReviewRow = ExportRow | BlockedChapter;
export type ExportIssue =
  | 'unavailable'
  | 'missing'
  | 'post'
  | 'translation'
  | 'stale'
  | 'denied'
  | 'range'
  | 'limit'
  | 'unsupported';

export class ExportStopped extends Error {
  constructor(readonly issue: ExportIssue) {
    super(issue);
  }
}

// Keep the document package's visible-text rules, including inert mentions. Mark scene breaks,
// readings and note definitions which are not themselves paragraphs in its search projection.
function manuscriptText(body: DocumentSnapshot, locale: Locale) {
  let media = false;
  function project(node: DocumentNode): DocumentNode {
    const { attrs, type } = node;
    const paragraph = (text: string): DocumentNode => ({
      type: 'paragraph',
      attrs: { id: attrs!.id! },
      content: [{ type: 'text', text }],
    });
    switch (type) {
      case 'horizontalRule':
        return paragraph('* * *');
      case 'media':
      case 'image': {
        media = true;
        const label = attrs?.alt || attrs?.caption || attrs?.title;
        return paragraph('[' + exportCopy[locale].attachment + ']' + (label ? ' ' + label : ''));
      }
      case 'extensionBlock':
      case 'extensionInline':
        // A fallback can omit passages, choices or other material inside a component.
        throw new ExportStopped('unsupported');
      case 'ruby':
        return { type: 'text', text: (node.content ?? []).map((child) => child.text).join('') + '(' + attrs?.rt + ')' };
      case 'footnoteDefinition':
        return {
          ...node,
          content: [
            {
              type: 'paragraph',
              attrs: { id: crypto.randomUUID() },
              content: [{ type: 'text', text: '[^' + attrs?.label + ']' }],
            },
            ...(node.content ?? []).map(project),
          ],
        };
      default:
        return node.content ? { ...node, content: node.content.map(project) } : node;
    }
  }
  try {
    const text = documentText({ ...body, doc: project(body.doc) });
    if (!text.trim() || (media && !documentText(body).trim()) || !text.isWellFormed() || text.includes('\0'))
      throw new ExportStopped('unsupported');
    const counts = countDocumentText(text);
    let words = counts.runs;
    if (counts.needsSegmentation && typeof Intl.Segmenter === 'function') {
      words = 0;
      for (const item of new Intl.Segmenter(locale, { granularity: 'word' }).segment(text))
        if (item.isWordLike) words++;
    }
    return { text, media, words };
  } catch {
    throw new ExportStopped('unsupported');
  }
}

export function exportSection(
  view: ManuscriptView,
  title: string,
  number: number,
  depth: number,
  language: string | null,
  locale: Locale,
): ExportSection {
  if (!title.trim() || !title.isWellFormed() || !view.licence.isWellFormed()) throw new ExportStopped('missing');
  return {
    title,
    number,
    depth,
    language,
    licence: view.licence,
    revision: view.revisionId,
    older: view.headRevisionId !== view.revisionId,
    ...manuscriptText(view.body, locale),
  };
}

export function copyScope(options: ExportOptions, locale: Locale) {
  const { range } = options;
  if (!range) return exportCopy[locale].whole;
  if (range.first === range.last) return m.book_reader_chapter({}, { locale }) + ' ' + range.first;
  return m.book_contents_chapters({}, { locale }) + ' ' + range.first + '–' + range.last;
}

export function sectionName(row: ReviewRow, locale: Locale) {
  if ('part' in row) return m.book_reader_part({}, { locale }) + ' · ' + row.part;
  return row.number
    ? row.number + '. ' + (row.title || m.studio_book_history_chapter_unavailable({}, { locale }))
    : manuscriptCopy[locale].opening;
}

/** Numbers are positions in this one verified outline. Repeated titles and pins stay independent.
 * For a subset, emit each ancestor once, only when its first included descendant is reached. */
export function selectManuscript(rows: ReviewRow[], excluded: ReadonlySet<number>) {
  const selected: ExportRow[] = [];
  const parents: Extract<ExportRow, { part: string }>[] = [];
  let emitted = 0;
  let blocked: BlockedChapter | undefined;
  const runs: { first: number; last: number }[] = [];
  const older: number[] = [];
  let chapters = 0;
  let words = 0;
  for (const row of rows) {
    if ('part' in row) {
      if (!excluded.size) selected.push(row);
      else {
        parents.length = row.depth;
        parents.push(row);
        emitted = Math.min(emitted, row.depth);
      }
      continue;
    }
    if (row.number && excluded.has(row.number)) continue;
    if ('issue' in row) {
      blocked ??= row;
      continue;
    }
    // The next chapter can leave a nested part without a new part heading.
    if (excluded.size) {
      parents.length = row.depth;
      emitted = Math.min(emitted, row.depth);
    }
    while (emitted < parents.length) selected.push(parents[emitted++]!);
    selected.push(row);
    if (row.number) {
      chapters++;
      if (row.older) older.push(row.number);
      const previous = runs.at(-1);
      if (previous && row.number === previous.last + 1) previous.last = row.number;
      else runs.push({ first: row.number, last: row.number });
    }
    words += row.words;
  }
  const ranges = runs.map(({ first, last }) => (first === last ? String(first) : first + '–' + last));
  return { selected, blocked, chapters, words, older, ranges, subset: excluded.size > 0 };
}

export const copyBytes = 32 * 1024 * 1024;

/** One complete UTF-8 file. Keep source notes after the prose so the writer can edit uninterrupted. */
export function manuscriptFile(
  selection: ReturnType<typeof selectManuscript>,
  title: string,
  outline: string,
  options: ExportOptions,
  locale: Locale,
) {
  const labels = exportCopy[locale];
  const { selected: rows, blocked, subset, chapters: count } = selection;
  if (blocked) throw new ExportStopped(blocked.issue);
  if (subset && !count) throw new ExportStopped('range');
  const scope = subset ? labels.selected + ' · ' + selection.ranges.join(', ') : copyScope(options, locale);
  const contents = [[title, options.byline, scope].filter(Boolean).join('\n') + '\n'];
  const notes = [labels.credits, m.studio_book_structure_version({}, { locale }) + ' · ' + outline];
  for (const row of rows) {
    const name = sectionName(row, locale);
    if ('part' in row) {
      contents.push('\n\n' + '  '.repeat(row.depth) + name + '\n');
      continue;
    }
    contents.push('\n\n' + name + '\n\n', row.text, '\n');
    notes.push(
      [name, row.language ?? m.book_reader_language_unknown({}, { locale }), row.licence, row.revision].join(' · '),
    );
  }
  contents.push('\n\n' + notes.join('\n') + '\n');
  if (contents.some((part) => !part.isWellFormed() || part.includes('\0'))) throw new ExportStopped('unsupported');
  const blob = new Blob(contents, { type: 'text/plain;charset=utf-8' });
  if (blob.size > copyBytes) throw new ExportStopped('limit');
  const chapters = subset
    ? '-selection'
    : options.range
      ? '-' + options.range.first + (options.range.first === options.range.last ? '' : '-' + options.range.last)
      : '';
  const language = options.language ? '-' + options.language : '';
  const name = Array.from(title.replace(/[\p{Cc}\p{Cf}<>:"/\\|?*]/gu, '_').trim())
    .slice(0, 32)
    .join('');
  // Preserve every character of the Blob in order. Keep the notes on their own page and
  // bound the mounted preview even for a document made of one very long paragraph.
  const pages: string[] = [];
  let page = '';
  for (const [index, chunk] of contents.entries()) {
    if (page && (index === contents.length - 1 || page.length + chunk.length > 6000)) {
      pages.push(page);
      page = '';
    }
    let start = 0;
    while (start + 6000 < chunk.length) {
      let end = start + 6000;
      if (chunk.charCodeAt(end) >= 0xdc00 && chunk.charCodeAt(end) <= 0xdfff) end--;
      pages.push(chunk.slice(start, end));
      start = end;
    }
    page += chunk.slice(start);
  }
  if (page) pages.push(page);
  return { blob, pages, filename: 'Studio-' + name + chapters + language + '-' + outline.slice(-8) + '.txt' };
}
