import { knowledgeExactHref, knowledgeIdPattern, type KnowledgeReadRequest } from '../public-address';
import { sharedAddressLimit, sharedPublicationSources, sharedSourceLimit } from '../public-reference';

export type SeriesSearch = { start?: string; notes?: string };

export function seriesSearch(input: Record<string, unknown>): SeriesSearch {
  if (!Object.keys(input).length) return {};
  if (Object.keys(input).length === 1) {
    if (typeof input.start === 'string' && input.start.length <= sharedAddressLimit) return { start: input.start };
    if (typeof input.notes === 'string' && input.notes.length <= sharedAddressLimit) return { notes: input.notes };
  }
  return { notes: '' };
}

// The private editor knows the publication pair, but only a fresh public read supplies its source digest.
export function startSeriesHref(locale: string, documentId: string, revisionId: string, publicationId: string) {
  const start = [documentId, revisionId, publicationId].join('|');
  return '/' + locale + '/knowledge/series?' + new URLSearchParams({ start });
}

export function seriesEntries({ start, notes }: SeriesSearch, locale: string) {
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
