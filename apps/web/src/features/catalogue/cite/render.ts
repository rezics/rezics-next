import type { Author } from './authors';
import type { Row } from './project';

export type CitationLabels = {
  authors: string;
  location: string;
  revision: (revision: number) => string;
  sources: string;
};

export const locationLimit = 256;
// HTML counts UTF-16 units. Leave room for one extra full code point so overflow stays visible.
export const inputLimit = 2 * (locationLimit + 1);
export const validLocation = (value: string) => value.isWellFormed() && Array.from(value).length <= locationLimit;
export const line = (text: string) => text.replace(/[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu, ' ').trim();
const encoder = new TextEncoder();
export const fits = (text: string, limit = 8192) => text.length <= limit && encoder.encode(text).byteLength <= limit;

export type CitationIdentity = { id: string; title: string; type: string; revision: number; path: string };
export type CitationText = CitationIdentity & { details: string | null };

type Credits = { literal: string }[];
type Published = { issued?: { 'date-parts': number[][] } | undefined };
type Book = Published & {
  type: 'book';
  author?: Credits | undefined;
  translator?: Credits | undefined;
  illustrator?: Credits | undefined;
  editor?: Credits | undefined;
  contributor?: Credits | undefined;
  publisher?: string | undefined;
  language?: string | undefined;
  ISBN?: string | undefined;
  'number-of-pages'?: string | undefined;
  source?: string;
  custom: {
    rezics: {
      context: string;
      revision: number;
      release: string;
      catalogueRelease: string;
      languageEvidence?: { tag: string; statement: string; rank: string }[];
    };
  };
};

/** Only the current, anonymous Global projection is eligible for export. */
export type Source = CitationText & {
  isbn?: string;
  csl?:
    | Book
    | (Published & { type: 'song'; performer?: Credits | undefined })
    | { type: 'webpage'; 'container-title': string };
  subjectType: string;
  sourcesHref: string;
  missing: { name: string; label: string }[];
  evidence: { label: string; supported: number; total: number }[];
};

export const fitsSource = (source: object) => fits(JSON.stringify(source), 32768);

export function authorNames(authors: Author[]) {
  return authors.map((a) => ('literal' in a ? a.literal : `${a.family}, ${a.given}`)).join(' · ');
}

export function needsAuthors(source: Source) {
  return source.csl?.type === 'book' && !source.csl.author?.length;
}

export function renderCitation(
  source: CitationText,
  location: string,
  labels: CitationLabels,
  origin: string,
  authors?: Author[],
) {
  if (!validLocation(location)) return;
  const { title, type, revision, details } = source;
  const pinpoint = line(location);
  const url = new URL(source.path, origin).href;
  const compose = (extra: string) =>
    [
      type ? `${title} (${type})` : title,
      authors?.length && `${labels.authors} — ${authorNames(authors)}`,
      extra,
      pinpoint && `${labels.location} · ${pinpoint}`,
      `REZICS · ${labels.revision(revision)}`,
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
export function renderBibliography(rows: readonly Row[], labels: CitationLabels, origin: string, numbered: boolean) {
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
    const entry = renderCitation(source, location, labels, origin, authors);
    if (!entry) return;
    shortened ||= entry.shortened;
    entries.push((numbered ? index + 1 + '. ' : '') + entry.text);
    // Number the complete checked list before choosing the passages for a particular sentence.
    let item = unique.get(id);
    if (!item) {
      const reference = renderCitation(source, '', labels, origin, authors);
      if (!reference) return;
      item = { source, ...(authors && { authors }), positions: [], number: unique.size + 1 };
      unique.set(id, item);
      referencesShortened ||= reference.shortened;
      const evidence = new URL(source.sourcesHref, origin).href;
      references.push(`[${item.number}] ${reference.text}\n${labels.sources} · ${evidence}`);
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

export type BibliographySources = NonNullable<ReturnType<typeof renderBibliography>>['sources'];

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
