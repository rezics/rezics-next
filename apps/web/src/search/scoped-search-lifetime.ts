import { parseDiscoveryFilter, walkDiscoveryFilter } from '@rezics/filter';
import { parseText, type TextNode } from '../../../../packages/search-text/src/index.ts';
import { isBookCatalogueSearch } from './search-request';
import { usesQueryTextOperators } from './query-text-operators';
import type { SearchLoaderDeps } from './search-params';

/** Private predicates, resource membership, Realm rating and Geo bind output to the current server reader. */
export function searchRequiresCurrentReader(
  state: Pick<SearchLoaderDeps, 'resourceScope' | 'ratingPopulation' | 'filter' | 'condition' | 'geo'>,
): boolean {
  if (state.resourceScope !== undefined || state.ratingPopulation !== undefined || state.geo !== undefined) return true;
  for (const input of [state.condition, state.filter]) {
    if (input === undefined || input === '') continue;
    try {
      const filter = parseDiscoveryFilter(typeof input === 'string' ? JSON.parse(input) : input);
      for (const node of walkDiscoveryFilter(filter)) if ('owner' in node) return true;
    } catch {
      // Invalid authored input remains the existing admission/repair path; this selects no authority.
    }
  }
  return false;
}

function negated(node: TextNode): boolean {
  return node.kind === 'not' || ('children' in node && node.children.some(negated));
}

function advancedText(state: SearchLoaderDeps): boolean {
  if (!state.syntax || !usesQueryTextOperators(state.query)) return false;
  try {
    return negated(parseText(state.query));
  } catch {
    return true;
  }
}

/** Only basic native Books results bypass the Search gates. A shareable predicate can still
 * require an account grant. Kinds and property facets always use the observed session. */
export function searchUsesSession(state: SearchLoaderDeps): boolean {
  return !isBookCatalogueSearch(state) || advancedText(state);
}

/** A closed optional facet must not retire a basic search. A closed grant for a mandatory
 * predicate invalidates the page as well as its continuation. Kernel decides admission. */
export function searchNeedsAdvanced(state: SearchLoaderDeps): boolean {
  if (isBookCatalogueSearch(state)) return advancedText(state);
  if (
    state.resourceScope ||
    state.geo ||
    state.ratingPopulation ||
    state.sort === 'rating' ||
    Object.keys(state.ranges ?? {}).length ||
    Object.keys(state.facets).some((key) => key !== 'type') ||
    advancedText(state)
  )
    return true;
  for (const input of [state.condition, state.filter]) {
    if (!input) continue;
    try {
      const filter = parseDiscoveryFilter(typeof input === 'string' ? JSON.parse(input) : input);
      for (const node of walkDiscoveryFilter(filter))
        if (!('type' in node || 'kind' in node || 'and' in node || 'or' in node)) return true;
    } catch {
      return true;
    }
  }
  return false;
}

/** A browser owner is only a cache hint; the server resolves and compares the current session. */
export function searchSessionLifetime(locale: string, state: SearchLoaderDeps, reader?: string): string {
  const sessionBound = searchUsesSession(state);
  return JSON.stringify([
    'search-session-v1',
    sessionBound ? 'personal' : 'public-anonymous',
    locale,
    sessionBound ? (reader ?? 'unverified') : 'anonymous',
    state,
  ]);
}
