import { countDocumentText, documentText, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import type { HostedDocumentTarget } from './hosted-contract';
import type { ManuscriptView } from './manuscript-document';

// The file format has an English default. Studio supplies its active translations at the edge.
export const englishManuscriptFormat = {
  locale: 'en',
  titleInFilename: true,
  opening: 'Book opening',
  whole: 'Full draft outline',
  selected: 'Selected chapters',
  chapter: 'Chapter',
  chapters: 'Chapters',
  part: 'Part',
  missingChapter: 'Chapter unavailable',
  attachment: 'Media omitted',
  credits: 'Versions and licences',
  structure: 'Structure version',
  unknownLanguage: 'Language unspecified',
};
export type ManuscriptFormat = Readonly<typeof englishManuscriptFormat>;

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
function manuscriptText(body: DocumentSnapshot, format: ManuscriptFormat) {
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
      case 'video':
      case 'media':
      case 'image': {
        media = true;
        const label = attrs?.alt || attrs?.caption || attrs?.title;
        return paragraph('[' + format.attachment + ']' + (label ? ' ' + label : ''));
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
      for (const item of new Intl.Segmenter(format.locale, { granularity: 'word' }).segment(text))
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
  format: ManuscriptFormat,
): ExportSection & Pick<HostedDocumentTarget, 'documentId' | 'sha256'> {
  if (!title.trim() || !title.isWellFormed() || !view.licence.isWellFormed()) throw new ExportStopped('missing');
  return {
    title,
    number,
    depth,
    language,
    documentId: view.documentId,
    sha256: view.sha256,
    licence: view.licence,
    revision: view.revisionId,
    older: view.headRevisionId !== view.revisionId,
    ...manuscriptText(view.body, format),
  };
}

export function copyScope(options: ExportOptions, format: ManuscriptFormat) {
  const { range } = options;
  if (!range) return format.whole;
  if (range.first === range.last) return format.chapter + ' ' + range.first;
  return format.chapters + ' ' + range.first + '–' + range.last;
}

export function sectionName(row: ReviewRow, format: ManuscriptFormat) {
  if ('part' in row) return format.part + ' · ' + row.part;
  return row.number ? row.number + '. ' + (row.title || format.missingChapter) : format.opening;
}

/** Numbers are positions in this one verified outline. Repeated titles and pins stay independent.
 * For a subset, emit each ancestor once, only when its first included descendant is reached. */
export function selectManuscript(rows: readonly ReviewRow[], excluded: ReadonlySet<number>, order?: readonly number[]) {
  // A custom sequence has no parent tree. Validate an exact permutation of the
  // checked placements before flattening. The opening cannot move or repeat.
  if (order) {
    const opening = rows[0];
    const checked = new Map<number, Exclude<ReviewRow, { part: string }>>();
    for (const row of rows)
      if ('number' in row && row.number && !excluded.has(row.number)) checked.set(row.number, row);
    if (!opening || !('text' in opening) || opening.number !== 0 || checked.size !== order.length)
      throw new ExportStopped('range');
    const chapters = order.map((number) => {
      const row = checked.get(number);
      if (!row || !checked.delete(number)) throw new ExportStopped('range');
      return 'issue' in row ? row : { ...row, depth: 0 };
    });
    rows = [opening, ...chapters];
  }
  const selected: ExportRow[] = [];
  const parents: Extract<ExportRow, { part: string }>[] = [];
  let emitted = 0;
  let blocked: BlockedChapter | undefined;
  const runs: { first: number; last: number }[] = [];
  const older: number[] = [];
  let chapters = 0;
  let words = 0;
  let chapterWords = 0;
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
      chapterWords += row.words;
      if (row.older) older.push(row.number);
      const previous = runs.at(-1);
      if (previous && row.number === previous.last + 1) previous.last = row.number;
      else runs.push({ first: row.number, last: row.number });
    }
    words += row.words;
  }
  const ranges = runs.map(({ first, last }) => (first === last ? String(first) : first + '–' + last));
  return { selected, blocked, chapters, words, chapterWords, older, ranges, subset: !!order || excluded.size > 0 };
}

export const copyBytes = 32 * 1024 * 1024;
export type ManuscriptTextKind = 'manuscript' | 'sample';

/** One complete UTF-8 file. Keep source notes after the prose so the writer can edit uninterrupted. */
export function manuscriptFile(
  selection: ReturnType<typeof selectManuscript>,
  title: string,
  outline: string,
  options: ExportOptions,
  labels: ManuscriptFormat = englishManuscriptFormat,
  kind: ManuscriptTextKind = 'manuscript',
) {
  const { selected: rows, blocked, subset, chapters: count } = selection;
  if (blocked) throw new ExportStopped(blocked.issue);
  if ((subset || kind === 'sample') && !count) throw new ExportStopped('range');
  const chapters = subset
    ? '-selection'
    : options.range
      ? '-' + options.range.first + (options.range.first === options.range.last ? '' : '-' + options.range.last)
      : '';
  const language = options.language ? '-' + options.language : '';
  if (kind === 'sample') {
    const contents: string[] = [];
    for (const row of rows) {
      if ('part' in row || !row.number) continue;
      if (contents.length) contents.push('\n\n');
      contents.push(row.text);
    }
    return textPreview(contents, 'Studio-sample' + chapters + language + '.txt', kind, selection.chapterWords);
  }
  if (kind !== 'manuscript') throw new ExportStopped('unsupported');
  const scope = subset ? labels.selected + ' · ' + selection.ranges.join(', ') : copyScope(options, labels);
  const contents = [[title, options.byline, scope].filter(Boolean).join('\n') + '\n'];
  const notes = [labels.credits, labels.structure + ' · ' + outline];
  for (const row of rows) {
    const name = sectionName(row, labels);
    if ('part' in row) {
      contents.push('\n\n' + '  '.repeat(row.depth) + name + '\n');
      continue;
    }
    contents.push('\n\n' + name + '\n\n', row.text, '\n');
    notes.push([name, row.language ?? labels.unknownLanguage, row.licence, row.revision].join(' · '));
  }
  contents.push('\n\n' + notes.join('\n') + '\n');
  const name = Array.from(title.replace(/[\p{Cc}\p{Cf}<>:"/\\|?*]/gu, '_').trim())
    .slice(0, 32)
    .join('');
  const filename =
    (labels.titleInFilename ? 'Studio-' + name + chapters + language : 'Studio-manuscript' + chapters) +
    '-' +
    outline.slice(-8) +
    '.txt';
  return textPreview(contents, filename, kind, selection.words);
}

function textPreview(contents: string[], filename: string, kind: ManuscriptTextKind, words: number) {
  if (contents.some((part) => !part.isWellFormed() || part.includes('\0'))) throw new ExportStopped('unsupported');
  const blob = new Blob(contents, { type: 'text/plain;charset=utf-8' });
  if (blob.size > copyBytes) throw new ExportStopped('limit');
  // Preserve every character of the Blob in order. Keep the notes on their own page and
  // bound the mounted preview even for a document made of one very long paragraph.
  const pages: string[] = [];
  let page = '';
  for (const [index, chunk] of contents.entries()) {
    if (page && ((kind === 'manuscript' && index === contents.length - 1) || page.length + chunk.length > 6000)) {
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
  return Object.freeze({ kind, words, blob, pages: Object.freeze(pages), filename });
}
