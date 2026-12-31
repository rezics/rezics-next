import {
  isCatalogueHit,
  readDiscovery,
  type CatalogueSearchPage,
  type DiscoveryHit,
  type DiscoverySender,
} from './discovery';
import { publicCatalogueSearchRequest, discoveryRequest } from './search-request';
import { readSearchOutcome } from './search-recovery';
import type { SearchLoaderDeps } from './search-params';

export type BookPreviewFacts = CatalogueSearchPage['subjects'][number]['facts'];

/** Topic and ranked previews use Discovery with the public spoiler threshold. */
export function readFilteredBookPreview(state: SearchLoaderDeps, locale: string, send: DiscoverySender) {
  const request = discoveryRequest(state, [locale]);
  return readDiscovery({ ...request, spoilerThreshold: 0 }, send);
}

export function bookPreviewHit(hit: DiscoveryHit) {
  if (
    !isCatalogueHit(hit) ||
    hit.key.kind !== 'schema:Book' ||
    hit.key.id !== hit.summary.value.id ||
    hit.summary.value.type !== 'schema:Book'
  )
    return;
  return hit;
}

/** The opaque cursor continues the opening order for this visit. Literal searches keep native relevance. */
export function readBookCataloguePreview(
  state: SearchLoaderDeps,
  locale: string,
  cursor: string | undefined,
  query: { kind: 'all'; bookPreviewDay: number } | { kind: 'text' },
  send: Parameters<typeof readSearchOutcome>[1],
  signal: AbortSignal,
) {
  const request = publicCatalogueSearchRequest({ ...state, cursor }, [locale])!;
  return readSearchOutcome(
    query.kind === 'all' && 'type' in request.filter ? { ...request, bookPreviewDay: query.bookPreviewDay } : request,
    send,
    signal,
  );
}
