import { isMentionHandle } from '../../kernel/mention-handles';
import { locales } from '../../paraglide/runtime.js';
import { knowledgeExactHref, knowledgeIdPattern, type KnowledgeReadRequest } from '../public-address';
import { sharedAddressLimit, sharedPublicationSources, sharedSourceLimit } from '../public-reference';

export type SeriesSearch = { start?: string; notes?: string; shelf?: string };

// A curator can replace one exact order without redirecting any previous citation.
export function shelfName(value: unknown) {
  if (typeof value !== 'string' || value.length > 194 || !value.startsWith('@')) return null;
  const boundary = value.indexOf('/');
  if (boundary < 2) return null;
  const handle = value.slice(1, boundary);
  const label = value.slice(boundary + 1);
  if (
    !isMentionHandle(handle) ||
    handle !== handle.toLowerCase() ||
    !label.trim() ||
    Array.from(label).length > 64 ||
    /\p{Cc}/u.test(label)
  )
    return null;
  return { handle, label };
}

export function shelfHref(locale: string, shelf: string) {
  return '/' + locale + '/knowledge/series?' + new URLSearchParams({ shelf });
}

export function seriesSearch(input: Record<string, unknown>): SeriesSearch {
  if (!Object.keys(input).length) return {};
  if (Object.keys(input).length === 1) {
    if (typeof input.start === 'string' && input.start.length <= sharedAddressLimit) return { start: input.start };
    if (typeof input.notes === 'string' && input.notes.length <= sharedAddressLimit) return { notes: input.notes };
    if (typeof input.shelf === 'string' && shelfName(input.shelf)) return { shelf: input.shelf };
  }
  return { notes: '' };
}

// The private editor knows the publication pair, but only a fresh public read supplies its source digest.
export function startSeriesHref(locale: string, documentId: string, revisionId: string, publicationId: string) {
  const start = [documentId, revisionId, publicationId].join('|');
  return '/' + locale + '/knowledge/series?' + new URLSearchParams({ start });
}

export function seriesEntries({ start, notes, shelf }: SeriesSearch, locale: string) {
  if (shelf !== undefined) return null;
  if (start !== undefined) {
    const ids = start.split('|');
    if (ids.length !== 3 || !ids.every((id) => knowledgeIdPattern.test(id))) return null;
    return [{ request: { locale, documentId: ids[0]!, revisionId: ids[1]! }, expected: ids[2]! }];
  }
  if (notes === undefined) return [];
  const entries = sharedPublicationSources(notes, locale);
  if (!entries || entries.length < 2 || entries.some((row) => row.citation?.blockId)) return null;
  if (new Set(entries.map((row) => row.documentId)).size !== entries.length) return null;
  return entries.map((request) => ({ request }));
}

export function seriesHref(locale: string, requests: readonly KnowledgeReadRequest[]) {
  if (requests.length < 2 || requests.length > sharedSourceLimit) return null;
  const links = [];
  for (const { documentId, revisionId, citation } of requests) {
    if (!revisionId || !citation?.publicationId || citation.blockId) return null;
    links.push(knowledgeExactHref(locale, documentId, revisionId, citation));
  }
  const notes = [links.length, ...links].join('|');
  if (!seriesEntries({ notes }, locale)) return null;
  return '/' + locale + '/knowledge/series?' + new URLSearchParams({ notes });
}

/** Accept only the complete, localized output of review, before any URL normalization. */
export function reviewedSeries(path: string): { locale: string; requests: KnowledgeReadRequest[] } | null {
  const locale = locales.find((value) => path.startsWith('/' + value + '/knowledge/series?notes='));
  if (!locale) return null;
  const notes = new URLSearchParams(path.slice(path.indexOf('?'))).get('notes');
  if (!notes) return null;
  const requests = seriesEntries({ notes }, locale)?.map((entry) => entry.request);
  return requests && seriesHref(locale, requests) === path ? { locale, requests } : null;
}

export type ReadingPosition = { index: number; block?: string };

// The query still selects whole publications. A bookmark within one cannot follow a
// replacement that reuses the same block ID. Include length to reject a truncated ID.
export function readingHash(index: number, request: KnowledgeReadRequest, block?: string, named = false) {
  const note = 'note-' + (index + 1);
  if (!block) return named ? [note, request.citation!.publicationId, request.revisionId].join('/') : note;
  const token = btoa(String.fromCharCode(...new TextEncoder().encode(block)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
  return [note, request.citation!.publicationId, request.revisionId, block.length, token].join('/');
}

export function readingPosition(
  hash: string,
  notes: readonly { request: KnowledgeReadRequest }[],
  named = false,
): ReadingPosition | null {
  // At most 256 UTF-16 units encoded as UTF-8, then base64url, plus the two UUIDs.
  if (hash.length > 1120) return null;
  const parts = hash.split('/');
  const index = notes.findIndex((_, i) => parts[0] === 'note-' + (i + 1));
  if (index === -1) return null;
  if (parts.length === 1 && !named) return { index };
  if (named && parts.length === 3 && readingHash(index, notes[index]!.request, undefined, true) === hash)
    return { index };
  if (parts.length !== 5 || !parts[4]) return null;
  try {
    const bytes = atob(parts[4].replaceAll('-', '+').replaceAll('_', '/'));
    const block = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      Uint8Array.from(bytes, (char) => char.charCodeAt(0)),
    );
    if (block.length <= 256 && readingHash(index, notes[index]!.request, block) === hash) return { index, block };
  } catch {
    return null;
  }
  return null;
}
