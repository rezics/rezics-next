import { parseText } from '../../../../packages/search-text/src/index.ts';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/release-contract';
import { problemCode } from './refinement/request';
import { quickWorkTypes } from './work-filter-roles';
import { searchFilterWithScope } from './advanced-scope';
import type { DiscoveryRequest } from './discovery';
import type { SearchLoaderDeps } from './search-params';
import type { KernelClient } from '@rezics/client';

type SubjectSearchRequest = Parameters<KernelClient['subjects']['$search']['post']>[0];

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
const workCatalogueTypes = new Set<string>([...BOOK_CATALOGUE_TYPES, ...quickWorkTypes]);

export function isBookCatalogueType(type: string | undefined): boolean {
  return type !== undefined && bookCatalogueTypes.has(type);
}

/** Only a positive work-type selection can be read as a plain catalogue page. */
export function workCatalogueSelection(params: SearchLoaderDeps): readonly string[] | undefined {
  if (
    params.invalidInput ||
    params.filter ||
    params.resourceScope ||
    params.ratingPopulation ||
    params.kinds?.length ||
    Object.keys(params.facets).length ||
    Object.keys(params.ranges ?? {}).length ||
    params.sort
  )
    return;
  if (params.condition && !('type' in params.condition)) return;
  const zone = params.condition?.type.in;
  if (zone && (!zone.length || !zone.every((type) => workCatalogueTypes.has(type)))) return;
  if (!params.type) return zone;
  if (!workCatalogueTypes.has(params.type) || (zone && !zone.includes(params.type))) return;
  return [params.type];
}

export function isBookCatalogueSearch(params: SearchLoaderDeps): params is SearchLoaderDeps & { type: string } {
  return isBookCatalogueType(params.type) && !params.condition && Boolean(workCatalogueSelection(params));
}

export function workCatalogueSearchRequest(params: SearchLoaderDeps, languages: string[]): SubjectSearchRequest | null {
  const types = workCatalogueSelection(params);
  if (!types) return null;
  return {
    filter: { type: { in: [...types] } },
    languages: params.languages ?? languages,
    descriptions: true,
    limit: 20,
    ...(params.query ? { text: params.syntax ? parseText(params.query) : params.query } : {}),
    ...(params.cursor ? { cursor: params.cursor } : {}),
  };
}

export function bookCatalogueSearchRequest(params: SearchLoaderDeps, languages: string[]): SubjectSearchRequest | null {
  return isBookCatalogueType(params.type) && !params.condition ? workCatalogueSearchRequest(params, languages) : null;
}

/** Preserve every submitted predicate. Native admission owns unsupported fields and kinds. */
export function discoveryRequest(params: SearchLoaderDeps, languages: string[]): DiscoveryRequest {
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
  if (params.kinds?.length) clauses.push({ kind: { in: params.kinds } });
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
    descriptions: true,
    languages: params.languages ?? languages,
    ...(params.query ? { text: params.syntax ? parseText(params.query) : params.query } : {}),
    ...(params.cursor ? { cursor: params.cursor } : {}),
    ...(params.sort ? { sort: params.sort } : {}),
    ...(clauses.length ? { filter: { and: clauses } } : {}),
    ...(kindCountLeaf !== undefined ? { kindCountLeaf } : {}),
    ...(emptyRecoveryActions.length ? { emptyRecoveryActions } : {}),
    kindPage: { limit: 8 },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sameStrings(value: unknown, expected: readonly string[]): boolean {
  return (
    Array.isArray(value) && value.length === expected.length && value.every((entry, index) => entry === expected[index])
  );
}

/** Native Search evaluates the shared kind selection through its released Subject type predicate. */
function nativeKindFilter(value: unknown, selected: readonly string[]): unknown {
  if (Array.isArray(value)) return value.map((entry) => nativeKindFilter(entry, selected));
  if (!isRecord(value)) return value;
  if (
    Object.keys(value).length === 1 &&
    isRecord(value.kind) &&
    Object.keys(value.kind).length === 1 &&
    sameStrings(value.kind.in, selected)
  )
    return { type: { in: [...selected] } };
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, nativeKindFilter(entry, selected)]));
}

/** Build the native Search request used by a Realm catalogue, without Discovery-only fields. */
export function realmSearchRequest(params: SearchLoaderDeps, languages: string[]): SubjectSearchRequest {
  const {
    representation: _representation,
    kindPage: _kindPage,
    kindCountLeaf: _kindCountLeaf,
    emptyRecoveryActions: _emptyRecoveryActions,
    ...request
  } = discoveryRequest(params, languages);
  request.limit = 20;
  if (!params.kinds?.length || request.filter === undefined) return request;
  return { ...request, filter: nativeKindFilter(request.filter, params.kinds) as typeof request.filter };
}
