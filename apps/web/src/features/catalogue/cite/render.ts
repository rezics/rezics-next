import type { VideoReference } from '@rezics/document/snapshot';
import { passageLocation, passagePath, validPin, videoSource } from './passage';
import type { Author } from './authors';
import type { Row } from './project';
import type { Source } from './source';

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
  video?: VideoReference,
) {
  if (!validLocation(location) || (video && (!validPin(video) || video.subjectId !== source.id))) return;
  const { title, type, revision, details } = source;
  const pinpoint = passageLocation({ location: line(location), video });
  const url = new URL(passagePath(source.path, video), origin).href;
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

/** Always number the full list, including passages outside a sentence selection. */
export function inlineMarkers(rows: readonly Pick<Row, 'id' | 'location' | 'video'>[]) {
  const numbers = new Map<string, number>();
  const sources = rows.flatMap(({ video }) => (video?.sourceId ? [video.sourceId] : []));
  return rows.map(({ id, location, video }) => {
    const number = numbers.get(id) ?? numbers.size + 1;
    numbers.set(id, number);
    const pinpoint = passageLocation({ location: line(location), video }, sources);
    return { number, location: pinpoint, text: pinpoint ? `[${number}, ${pinpoint}]` : `[${number}]` };
  });
}

/** One accepted reading per ID. A second location never changes an item's identity or metadata. */
export function renderBibliography(rows: readonly Row[], labels: CitationLabels, origin: string, numbered: boolean) {
  if (!rows.length) return;
  const entries: string[] = [];
  let shortened = false;
  const unique = new Map<string, { source: Source; authors?: Author[]; positions: number[]; number: number }>();
  const markers: { source: Source; location: string; text: string }[] = [];
  const inline = inlineMarkers(rows);
  const references: string[] = [];
  let referencesShortened = false;
  for (const [index, { id, revision, source, review, location, authors, video }] of rows.entries()) {
    if (!source || review || source.id !== id || source.revision !== revision) return;
    if (authors && !needsAuthors(source)) return;
    if (video && !videoSource(source.subjectType)) return;
    const entry = renderCitation(source, location, labels, origin, authors, video);
    if (!entry) return;
    shortened ||= entry.shortened;
    entries.push((numbered ? index + 1 + '. ' : '') + entry.text);
    const marker = inline[index]!;
    let item = unique.get(id);
    if (!item) {
      const reference = renderCitation(source, '', labels, origin, authors);
      if (!reference) return;
      item = { source, ...(authors && { authors }), positions: [], number: marker.number };
      unique.set(id, item);
      referencesShortened ||= reference.shortened;
      const evidence = new URL(source.sourcesHref, origin).href;
      references.push(`[${item.number}] ${reference.text}\n${labels.sources} · ${evidence}`);
    }
    item.positions.push(index + 1);
    markers.push({ source, location: marker.location, text: marker.text });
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
