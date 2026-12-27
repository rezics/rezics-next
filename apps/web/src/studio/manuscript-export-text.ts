import { documentText, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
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
  text: string;
  language: string | null;
  licence: string;
  revision: string;
  older: boolean;
  media: boolean;
};

export type ExportRow = ExportSection | { part: string; depth: number };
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
    return { text, media };
  } catch {
    throw new ExportStopped('unsupported');
  }
}

export function exportSection(
  view: ManuscriptView,
  title: string,
  number: number,
  language: string | null,
  locale: Locale,
): ExportSection {
  if (!title.trim() || !title.isWellFormed() || !view.licence.isWellFormed()) throw new ExportStopped('missing');
  return {
    title,
    number,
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

export function sectionName(row: ExportRow, locale: Locale) {
  if ('part' in row) return m.book_reader_part({}, { locale }) + ' · ' + row.part;
  return row.number ? row.number + '. ' + row.title : manuscriptCopy[locale].opening;
}

export const copyBytes = 32 * 1024 * 1024;

/** One complete UTF-8 file. Keep source notes after the prose so the writer can edit uninterrupted. */
export function manuscriptFile(
  rows: ExportRow[],
  title: string,
  outline: string,
  options: ExportOptions,
  locale: Locale,
) {
  const labels = exportCopy[locale];
  const scope = copyScope(options, locale);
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
  const chapters = options.range
    ? '-' + options.range.first + (options.range.first === options.range.last ? '' : '-' + options.range.last)
    : '';
  const language = options.language ? '-' + options.language : '';
  const name = Array.from(title.replace(/[\p{Cc}\p{Cf}<>:"/\\|?*]/gu, '_').trim())
    .slice(0, 32)
    .join('');
  return { blob, filename: 'Studio-' + name + chapters + language + '-' + outline.slice(-8) + '.txt' };
}
