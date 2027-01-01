import { parseText } from '../../../../packages/search-text/src/index.ts';
import { usesQueryTextOperators } from './query-text-operators';
import {
  bookCharacterFilter,
  parseFilter,
  readBookCharacterBands,
  readBookCharacterSearch,
  readGameGenreFilter,
} from '@rezics/filter';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import { LIBRARY_PAGE_LIMIT } from '../library/read-query';
import { problemCode } from './refinement/request';
import { searchFilterWithScope } from './advanced-scope';
import type { DiscoveryRequest } from './discovery';
import type { SearchLoaderDeps } from './search-params';
import type { KernelClient } from '@rezics/client';

type SearchBody = NonNullable<Parameters<KernelClient['subjects']['$search']['post']>[0]>;
type SubjectSearchRequest = Extract<SearchBody, { representation?: never; geoClusters?: never }>;
export type SearchPageRequest = Extract<SearchBody, { representation?: 'discovery-v1'; geoClusters?: never }>;

export type SearchRequestPage = { sort?: string; cursor?: string; kindCursor?: string };
export type SearchResponsePage = { status: number; error?: unknown };

/** Read one result page, restarting exactly once when a native generation or Top rated cursor is no longer compatible. */
export async function readSearchPage<Response extends SearchResponsePage, Request extends SearchRequestPage>(
  request: Request,
  send: (request: Request | Omit<Request, 'cursor' | 'kindCursor'>) => Promise<Response>,
): Promise<{ response: Response; restarted: boolean }> {
  const response = await send(request);
  if (
    response.status !== 409 ||
    (!request.kindCursor && !request.cursor) ||
    (!request.kindCursor && request.sort !== 'rating' && problemCode(response.error) !== 'search_restart_required')
  )
    return { response, restarted: false };
  const { cursor: _cursor, kindCursor: _kindCursor, ...firstPage } = request;
  return { response: await send(firstPage), restarted: true };
}

const bookCatalogueTypes = new Set<string>(BOOK_CATALOGUE_TYPES);
const softwareWorks = new Set(['schema:VideoGame', 'schema:SoftwareApplication']);

/** Browse, the family recovery and portable links can all express the same single Type predicate.
 * Leave conjunctions, exact result kinds and every other restriction to Discovery. */
function singleTypePredicate(params: SearchLoaderDeps): readonly string[] | undefined {
  if (
    params.invalidInput ||
    params.resourceScope ||
    params.ratingPopulation ||
    params.geo ||
    params.kinds?.length ||
    params.sort !== undefined ||
    Object.keys(params.ranges ?? {}).length ||
    Object.keys(params.facets).some((key) => key !== 'type')
  )
    return;
  const selectors = [params.type, params.facets.type, params.condition, params.filter].filter(Boolean);
  if (selectors.length !== 1) return;
  let values: readonly string[] | undefined;
  if (params.type) values = [params.type];
  else if (params.facets.type) values = params.facets.type;
  else if (params.condition && 'type' in params.condition) values = params.condition.type.in;
  else if (params.filter) {
    try {
      const filter = parseFilter(JSON.parse(params.filter));
      if ('type' in filter) values = filter.type.in;
    } catch {
      return;
    }
  }
  if (values?.length && new Set(values).size === values.length) return values;
}

export function bookCatalogueSelection(params: SearchLoaderDeps) {
  const types = singleTypePredicate(params);
  if (types?.every((type) => bookCatalogueTypes.has(type))) return types;
}

/** A plain Book and one complete length group can use the catalogue reader. Never strip a
 * sibling constraint to qualify. A shared link can carry the entire search in one document. */
export function catalogueCharacterBands(params: SearchLoaderDeps) {
  if (
    params.invalidInput ||
    params.resourceScope ||
    params.ratingPopulation ||
    params.geo ||
    params.sort ||
    params.kinds?.length ||
    (params.syntax && usesQueryTextOperators(params.query))
  )
    return;
  const keys = Object.keys(params.ranges ?? {});
  const { condition, filter, ranges, ...base } = params;
  if (keys.length) {
    if (keys.length !== 1 || !ranges?.['rezics:characterCount']) return;
    const types = bookCatalogueSelection({ ...base, condition, filter });
    if (types?.length !== 1 || types[0] !== 'schema:Book') return;
    return readBookCharacterBands({
      statement: { property: 'rezics:characterCount', range: ranges['rezics:characterCount'] },
    });
  }
  if (Boolean(condition) === Boolean(filter)) return;
  let expression: unknown = condition;
  if (filter) {
    try {
      expression = JSON.parse(filter);
    } catch {
      return;
    }
  }
  if (!params.type && !Object.keys(params.facets).length) return readBookCharacterSearch(expression);
  const types = bookCatalogueSelection(base);
  if (types?.length === 1 && types[0] === 'schema:Book') return readBookCharacterBands(expression);
}

export function isBookCatalogueSearch(params: SearchLoaderDeps): boolean {
  return bookCatalogueSelection(params) !== undefined || catalogueCharacterBands(params) !== undefined;
}

/** Native mixed Book cards already supply their released facts for these ordinary refinements. */
export function isFilteredBookSearch(params: SearchLoaderDeps): boolean {
  const facets = Object.entries(params.facets).filter(([, values]) => values.length > 0);
  const ranges = Object.entries(params.ranges ?? {});
  return (
    params.type === 'schema:Book' &&
    !!params.query.trim() &&
    !params.syntax &&
    !params.condition &&
    !params.filter &&
    !params.resourceScope &&
    !params.ratingPopulation &&
    !params.geo &&
    !params.kinds?.length &&
    params.sort === undefined &&
    facets.length === 1 &&
    facets[0]?.[0] === 'schema:keywords' &&
    ranges.length === 1 &&
    ranges[0]?.[0] === 'schema:wordCount'
  );
}

// The header can enable operators even for ordinary titles. Native spelling recovery accepts literal text only.
function searchText({ query, syntax }: SearchLoaderDeps) {
  return syntax && usesQueryTextOperators(query) ? parseText(query) : query;
}

/** One released selector owns the entire predicate. Preserve every other combination for normal admission. */
export function gameGenreSelection(params: SearchLoaderDeps) {
  if (
    params.invalidInput ||
    params.resourceScope ||
    params.ratingPopulation ||
    params.geo ||
    params.type ||
    params.kinds?.length ||
    params.sort ||
    Object.keys(params.ranges ?? {}).length ||
    Object.keys(params.facets).length ||
    Boolean(params.condition) === Boolean(params.filter)
  )
    return undefined;
  try {
    const filter = parseFilter(params.filter ? JSON.parse(params.filter) : params.condition);
    return 'saved' in filter && readGameGenreFilter(filter) ? filter : undefined;
  } catch {
    return undefined;
  }
}

// Subject representation is independent of which reader the route must verify.
// Keep private scopes, other families and extra conditions in normal Discovery admission.
export function publicCatalogueFilter(params: SearchLoaderDeps) {
  const types = singleTypePredicate(params);
  if (types && (types.every((type) => bookCatalogueTypes.has(type)) || types.every((type) => softwareWorks.has(type))))
    return { type: { in: [...types] } };
  const genre = gameGenreSelection(params);
  if (genre) return genre;
  const bands = catalogueCharacterBands(params);
  const group = bands && bookCharacterFilter(bands);
  if (group) return { and: [{ type: { in: ['schema:Book'] } }, group] };
}

export function publicCatalogueSearchRequest(params: SearchLoaderDeps, languages: string[]) {
  const filter = publicCatalogueFilter(params);
  if (!filter) return null;
  const genre = 'saved' in filter && readGameGenreFilter(filter);
  return {
    filter,
    ...('type' in filter &&
      filter.type.in.some((type) => softwareWorks.has(type)) && {
        properties: ['schema:datePublished', 'wdt:P178', 'schema:gamePlatform', 'schema:genre'],
      }),
    ...((genre === 'releases' || genre === 'before-2000') && { properties: ['schema:datePublished'] }),
    languages: params.languages ?? languages,
    descriptions: true,
    limit: 20,
    ...(params.query ? { text: searchText(params) } : {}),
    ...(params.cursor ? { cursor: params.cursor } : {}),
  } satisfies SubjectSearchRequest;
}

function searchPredicates(params: SearchLoaderDeps, languages: string[], catalogue = false) {
  const clauses: unknown[] = [];
  if (params.condition) clauses.push(params.condition);
  const filter = searchFilterWithScope(params.filter, params.resourceScope);
  if (filter !== undefined) clauses.push(JSON.parse(filter));
  if (params.type) clauses.push({ type: { in: [params.type] } });
  for (const [property, values] of Object.entries(params.facets))
    if (values.length)
      clauses.push(property === 'type' ? { type: { in: values } } : { statement: { property, in: values } });
  for (const [property, range] of Object.entries(params.ranges ?? {})) clauses.push({ statement: { property, range } });
  const kindCountLeaf = params.kinds?.length ? clauses.length : undefined;
  // Project only the exact result selector. Never rewrite authored leaves inside another predicate.
  if (params.kinds?.length) clauses.push(catalogue ? { type: { in: params.kinds } } : { kind: { in: params.kinds } });
  return {
    descriptions: true,
    languages: params.languages ?? languages,
    ...(params.query ? { text: searchText(params) } : {}),
    ...(params.cursor ? { cursor: params.cursor } : {}),
    ...(params.sort ? { sort: params.sort } : {}),
    ...(clauses.length ? { filter: { and: clauses } } : {}),
    ...(kindCountLeaf !== undefined ? { kindCountLeaf } : {}),
  };
}

/** Preserve every submitted predicate. Native admission owns unsupported fields and kinds. */
export function discoveryRequest(params: SearchLoaderDeps, languages: string[]): DiscoveryRequest {
  const emptyRecoveryActions: NonNullable<DiscoveryRequest['emptyRecoveryActions']> = [];
  const addAction = (action: NonNullable<DiscoveryRequest['emptyRecoveryActions']>[number]) => {
    const strings = Object.values(action).filter((value): value is string => typeof value === 'string');
    if (emptyRecoveryActions.length < 8 && strings.every((value) => [...value].length <= 128))
      emptyRecoveryActions.push(action);
  };
  if (params.query.trim()) addAction({ kind: 'edit-query' });
  if (params.type) addAction({ kind: 'remove-type' });
  for (const value of params.kinds ?? []) addAction({ kind: 'remove-kind', value });
  for (const [property, values] of Object.entries(params.facets))
    for (const value of values) addAction({ kind: 'remove-facet', property, value });
  for (const property of Object.keys(params.ranges ?? {})) addAction({ kind: 'remove-range', property });
  return {
    representation: 'discovery-v1',
    // Each hit needs current native facts and disclosure checks within the interactive deadline.
    limit: 10,
    ...searchPredicates(params, languages),
    ...(emptyRecoveryActions.length ? { emptyRecoveryActions } : {}),
    kindPage: { limit: 8 },
  };
}

/** Build the native Search request for scoped or ranked Subjects, without Discovery-only fields. */
export function realmSearchRequest(params: SearchLoaderDeps, languages: string[]): SubjectSearchRequest {
  const { kindCountLeaf: _kindCountLeaf, ...request } = searchPredicates(params, languages, true);
  return {
    ...request,
    // Collection results use the same full window as the original list. Render every returned Subject.
    limit: params.resourceScope?.kind === 'collection' ? LIBRARY_PAGE_LIMIT : 20,
    ...(params.sort === 'rating' && params.ratingPopulation ? { population: { realm: params.ratingPopulation } } : {}),
    ...(params.geo ? { geo: params.geo } : {}),
  };
}
