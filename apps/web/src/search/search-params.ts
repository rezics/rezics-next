import type { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import {
  isSearchResourceScope,
  parseSearchResourceScope,
  removeSearchResourceScope,
  searchFilterWithScope,
  type SearchResourceScope,
} from './advanced-scope';
import {
  searchInputDependency,
  searchInputFingerprint,
  searchLoaderDepsFromIntake,
  searchUrlIntake,
} from './search-input/intake';
import type { FilterDocument, FilterRange } from '@rezics/filter';
import type { GeoSearchCriteria } from '@rezics/geo-contract';
import { RATING_POPULATION_FIELD } from './rating-population';
import * as v from 'valibot';

/** Keep the Search host while its controls change. The visit checks the admitted scope separately. */
export const searchReadingFields = /^(?:(?:cursor|sort|filter|condition|type)$|[fr]\.)/;

/** The route boundary retains raw JSON and repeated shapes for local admission. */
export const searchParams = v.record(v.string(), v.unknown());

export type SearchParams = v.InferOutput<typeof searchParams>;
export type SearchFacetValues = Record<string, string[]>;
export type InvalidSearchInput = { key: string; value: string };

export type SearchLoaderDeps = {
  query: string;
  syntax?: 'advanced' | undefined;
  type: string | undefined;
  facets: SearchFacetValues;
  ranges?: Record<string, FilterRange>;
  condition?: FilterDocument | undefined;
  cursor: string | undefined;
  sort: 'rating' | 'distance' | undefined;
  geo?: GeoSearchCriteria | undefined;
  kinds?: string[] | undefined;
  languages?: string[] | undefined;
  filter?: string | undefined;
  resourceScope?: SearchResourceScope | undefined;
  ratingPopulation?: string | undefined;
  invalidInput?: InvalidSearchInput | undefined;
};

export type { SearchInputIssue, SearchInputIssueReason, SearchUrlIntake } from './search-input/intake';
export {
  SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT,
  searchInputDependency,
  searchInputFingerprint,
  searchUrlIntake,
} from './search-input/intake';

export function searchLoaderDeps(search: Record<string, unknown>): SearchLoaderDeps {
  return searchLoaderDepsFromIntake(searchUrlIntake(search));
}

/** A Realm page owns the shelf cursor; Search reads its independent opaque token from searchCursor. */
export function realmCatalogueSearchLoaderDeps(search: Record<string, unknown>, realmId?: string): SearchLoaderDeps {
  const authored = searchLoaderDeps({ ...search, cursor: search.searchCursor });
  if (!realmId) return authored;
  const resourceScope: SearchResourceScope = { kind: 'realm', id: realmId.toLowerCase() };
  return {
    ...authored,
    resourceScope,
    filter: authored.invalidInput ? authored.filter : searchFilterWithScope(authored.filter, resourceScope),
  };
}

export { facetValuesFromSearch, rangeValuesFromSearch } from './search-input/intake';

/** Carry URL inputs through the header's ordinary GET form without parsing away an invalid predicate. */
export function searchFormFields(search: Record<string, unknown>): [string, string][] {
  const fields: [string, string][] = [];
  const append = (key: string, value: unknown) => {
    if (typeof value === 'string') fields.push([key, value]);
    else if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
      for (const item of value) fields.push([key, item]);
    }
  };

  if (search.syntax === 'advanced') append('syntax', search.syntax);
  if (search.type !== '') append('type', search.type);
  if (search.sort === 'rating' || search.sort === 'distance') append('sort', search.sort);
  append('geo', search.geo);
  if (typeof search[RATING_POPULATION_FIELD] === 'string' && search[RATING_POPULATION_FIELD] !== '')
    append(RATING_POPULATION_FIELD, search[RATING_POPULATION_FIELD]);
  const scope = isSearchResourceScope(search.resourceScope)
    ? search.resourceScope
    : typeof search.filter === 'string'
      ? parseSearchResourceScope(search.filter).scope
      : undefined;
  const filter =
    search.filter === undefined || typeof search.filter === 'string'
      ? searchFilterWithScope(search.filter, scope)
      : search.filter;
  if (filter !== undefined && filter !== '') append('filter', filter);
  else if (Array.isArray(search.filter)) append('filter', search.filter);
  append('condition', search.condition);
  for (const [key, value] of Object.entries(search)) {
    if (key.startsWith('r.')) append(key, value);
  }
  append('kinds', search.kinds);
  append('language', search.language);
  for (const [key, value] of Object.entries(search)) {
    if (key.startsWith('f.') && key.length > 2) append(key, value);
  }
  return fields;
}

export function correctSearchInput<Search extends object>(
  search: Search,
  key: string,
  value: string,
  occurrence?: number,
): Search {
  const next = { ...search } as Record<string, unknown>;
  const current = next[key];
  if (occurrence !== undefined && Array.isArray(current)) {
    const updated = [...current];
    updated[occurrence] = value;
    next[key] = updated;
  } else next[key] = value;
  next.cursor = undefined;
  return next as Search;
}

function isRepeatedListKey(key: string): boolean {
  return key === 'kinds' || key === 'language' || key.startsWith('f.');
}

export function removeSearchInput<Search extends object>(search: Search, key: string, occurrence?: number): Search {
  const next = { ...search, cursor: undefined } as Record<string, unknown>;
  const current = next[key];
  if (occurrence !== undefined && Array.isArray(current)) {
    const remaining = [...current];
    remaining.splice(occurrence, 1);
    if (!remaining.length) delete next[key];
    else next[key] = isRepeatedListKey(key) || remaining.length > 1 ? remaining : remaining[0];
  } else if (key === 'filter' && typeof next.filter === 'string') {
    const remaining = removeSearchResourceScope(next.filter);
    if (remaining !== undefined) next.filter = remaining;
    else delete next.filter;
  } else {
    delete next[key];
    if (key === 'geo' && next.sort === 'distance') delete next.sort;
  }
  return next as Search;
}

/** Native opaque tokens are only encoded for transport, never decoded, trimmed or regenerated. */
export function discoverySearchParams(state: SearchLoaderDeps, cursorParam = 'cursor'): URLSearchParams {
  const params = new URLSearchParams(
    searchFormFields({
      q: state.query,
      syntax: state.syntax,
      type: state.type,
      sort: state.sort,
      geo: state.geo ? JSON.stringify(state.geo) : undefined,
      [RATING_POPULATION_FIELD]: state.ratingPopulation,
      filter: state.filter,
      resourceScope: state.resourceScope,
      condition: state.condition ? JSON.stringify(state.condition) : undefined,
      ...Object.fromEntries(
        Object.entries(state.ranges ?? {}).map(([key, range]) => [`r.${key}`, JSON.stringify(range)]),
      ),
      kinds: state.kinds,
      language: state.languages,
      ...Object.fromEntries(Object.entries(state.facets).map(([key, values]) => [`f.${key}`, values])),
    }),
  );
  if (state.query) params.set('q', state.query);
  if (state.cursor) params.set(cursorParam, state.cursor);
  return params;
}

export function discoverySearchHref(
  locale: string,
  state: SearchLoaderDeps,
  target: Readonly<{ pathname?: string; cursorParam?: string }> = {},
): string {
  const params = discoverySearchParams(state, target.cursorParam);
  return `${target.pathname ?? `/${encodeURIComponent(locale)}/search`}${params.size ? `?${params}` : ''}`;
}

/** Search owns query admission, filtering, native pagination and result rendering. */
export function bookDiscoveryHref(locale: string, type: (typeof BOOK_CATALOGUE_TYPES)[number], query = ''): string {
  return discoverySearchHref(locale, {
    query,
    type,
    facets: {},
    cursor: undefined,
    sort: undefined,
  });
}
