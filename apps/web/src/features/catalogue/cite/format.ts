import type { Author } from './authors';
import type { Row } from './project';
import type { Source } from './source';
import { m } from '../../../paraglide/messages.js';
import { baseLocale, type Locale } from '../../../paraglide/runtime.js';

export const locationLimit = 256;
// HTML counts UTF-16 units. Leave room for one extra full code point so overflow stays visible.
export const inputLimit = 2 * (locationLimit + 1);
export const validLocation = (value: string) => value.isWellFormed() && Array.from(value).length <= locationLimit;
export const line = (text: string) => text.replace(/[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu, ' ').trim();
const encoder = new TextEncoder();
export const fits = (text: string, limit = 8192) => text.length <= limit && encoder.encode(text).byteLength <= limit;

/** Edition exports always use the same locale, independent of the reader's interface. */
export function citationPath(id: string, locale: string = baseLocale) {
  return `/${encodeURIComponent(locale)}/subjects/${encodeURIComponent(id)}`;
}

export type CitationIdentity = { id: string; title: string; type: string; revision: number; path: string };
export type CitationText = CitationIdentity & { details: string | null };

export function authorNames(authors: Author[]) {
  return authors.map((a) => ('literal' in a ? a.literal : `${a.family}, ${a.given}`)).join(' · ');
}

export function needsAuthors(source: Source) {
  return source.csl?.type === 'book' && !source.csl.author?.length;
}

export function formatCitation(
  source: CitationText,
  location: string,
  locale: string,
  origin: string,
  authors?: Author[],
) {
  if (!validLocation(location)) return;
  const o = { locale: locale as Locale };
  const { title, type, revision, details } = source;
  const pinpoint = line(location);
  const url = new URL(source.path, origin).href;
  const compose = (extra: string) =>
    [
      type ? `${title} (${type})` : title,
      authors?.length && `${m.cite_author_label({}, o)} — ${authorNames(authors)}`,
      extra,
      pinpoint && `${m.subject_citation_reader({}, o)} · ${pinpoint}`,
      `REZICS · ${m.changes_revision({ revision: String(revision) }, o)}`,
      url,
    ]
      .filter(Boolean)
      .join('\n');
  const full = compose(details ?? '');
  if (fits(full)) return { text: full, shortened: details === null };
  const basic = compose('');
  if (details && fits(basic)) return { text: basic, shortened: true };
}

/** One accepted reading per ID. A second location never changes an item's identity or metadata. */
export function formatBibliography(rows: readonly Row[], locale: Locale, origin: string, numbered: boolean) {
  if (!rows.length) return;
  const entries: string[] = [];
  let shortened = false;
  const unique = new Map<string, { source: Source; authors?: Author[]; positions: number[]; number: number }>();
  const markers: { source: Source; location: string; text: string }[] = [];
  const references: string[] = [];
  let referencesShortened = false;
  for (const [index, { id, revision, source, review, location, authors }] of rows.entries()) {
    if (!source || review || source.id !== id || source.revision !== revision) return;
    if (authors && !needsAuthors(source)) return;
    const entry = formatCitation(source, location, locale, origin, authors);
    if (!entry) return;
    shortened ||= entry.shortened;
    entries.push((numbered ? index + 1 + '. ' : '') + entry.text);
    // Number the complete checked list before choosing the passages for a particular sentence.
    let item = unique.get(id);
    if (!item) {
      const reference = formatCitation(source, '', locale, origin, authors);
      if (!reference) return;
      item = { source, ...(authors && { authors }), positions: [], number: unique.size + 1 };
      unique.set(id, item);
      referencesShortened ||= reference.shortened;
      const evidence = new URL(source.sourcesHref, origin).href;
      references.push(`[${item.number}] ${reference.text}\n${m.subject_sources({}, { locale })} · ${evidence}`);
    }
    item.positions.push(index + 1);
    const pinpoint = line(location);
    markers.push({ source, location: pinpoint, text: pinpoint ? `[${item.number}, ${pinpoint}]` : `[${item.number}]` });
  }
  return {
    text: entries.join('\n\n'),
    shortened,
    sources: [...unique.values()],
    inline: { markers, text: references.join('\n\n'), shortened: referencesShortened },
  };
}

export type BibliographySources = NonNullable<ReturnType<typeof formatBibliography>>['sources'];

/** CSL item arrays describe sources. Pinpoints belong to in-document citations, never item pages. */
export function formatCsl(sources: BibliographySources, origin: string) {
  const items = [];
  for (const { source, positions, authors } of sources) {
    const { id, revision, title, path, subjectType, csl } = source;
    if (!csl) return { oversized: positions[0]! };
    items.push({
      id,
      title,
      ...csl,
      ...(authors && { author: authors }),
      URL: new URL(path, origin).href,
      source: 'REZICS',
      custom: {
        rezics: {
          ...(csl.type === 'book' && csl.custom.rezics),
          subjectType,
          revision,
          ...(authors && { readerFields: ['author'] }),
        },
      },
    });
  }
  return { text: JSON.stringify(items, null, 2) + '\n' };
}
