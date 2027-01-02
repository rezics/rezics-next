import { parseDiscoveryFilter, walkDiscoveryFilter } from '@rezics/filter';
import { parseText, type TextNode } from '../../../../packages/search-text/src/index.ts';
import { bookCatalogueSelection, catalogueCharacterBands, publicCatalogueFilter } from './search-request';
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

/** Only the Book catalogue has a public exception. A Game, application or reviewed genre
 * can use the same Subject request shape while still requiring the current reader's Search grant. */
export function searchUsesSession(state: SearchLoaderDeps): boolean {
  return !(bookCatalogueSelection(state) || catalogueCharacterBands(state)) || advancedText(state);
}

/** A closed optional facet must not retire a basic search. A closed grant for a mandatory
 * predicate invalidates the page as well as its continuation. Kernel decides admission. */
export function searchNeedsAdvanced(state: SearchLoaderDeps): boolean {
  if (publicCatalogueFilter(state)) return advancedText(state);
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

const editionWork = 'schema:exampleOfWork';

/** Only ordinary facet predicates can change in place. Keep the entire authored expression
 * when a private, saved or type selector could change the meaning of its other branches. */
function readingPredicate(input: SearchLoaderDeps['condition'] | string) {
  if (!input) return;
  try {
    const document = typeof input === 'string' ? parseDiscoveryFilter(JSON.parse(input)) : input;
    for (const node of walkDiscoveryFilter(document)) {
      if ('statement' in node) {
        if (node.statement.property === editionWork) return input;
      } else if (!('and' in node || 'or' in node || 'not' in node)) return input;
    }
  } catch {
    return input;
  }
}

/** Portable Book addresses can carry type and character bands together. Match the type
 * exposed by catalogueControls without changing the actual request, reader or address. */
export function searchReadingScope(locale: string, state: SearchLoaderDeps): string {
  const { cursor: _cursor, sort: _sort, ranges: _ranges, type, facets, condition, filter, ...scope } = state;
  const portable =
    condition || filter
      ? (bookCatalogueSelection(state) ?? (catalogueCharacterBands(state) && ['schema:Book']))
      : undefined;
  return JSON.stringify([
    locale,
    scope,
    portable ?? (type ? [type] : facets.type),
    type && facets.type,
    facets[editionWork],
    portable ? undefined : readingPredicate(condition),
    portable ? undefined : readingPredicate(filter),
  ]);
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
