import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import {
  FilterError,
  parseSubjectFilter,
  readBookCharacterSearch,
  readGameGenreFilter,
  type FilterDocument,
} from '@rezics/filter';
import { parseGeoSearchCriteria } from '@rezics/geo-contract';
import { SEARCH_GLOBAL_CONTEXT as GLOBAL_CONTEXT } from './global-context.ts';
import { ProblemError, type FieldErrorCode } from '../http/problem-error.ts';
import { LIST_CURSOR_BOUNDS } from '../tokens/list-cursor.ts';
import { routeOf } from '../route/route.ts';
import { validateHitOptions, validateSearchLimit, type HitOptions } from './hits.ts';
import { bindTextOperand, admitText, type TextNode } from './text.ts';
import type { AdmittedSearchRequest, SearchFilterDocument, SearchRequest } from './service-contract.ts';

export function invalid(pointer: string, code: FieldErrorCode): never {
  throw new ProblemError('invalid_request', { errors: [{ pointer, code }] });
}

export function unsupported(pointer: string, code: FieldErrorCode = 'unsupported'): never {
  throw new ProblemError('unsupported_query', { errors: [{ pointer, code }] });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const publicBookSearchFields = new Set([
  'filter',
  'text',
  'sort',
  'limit',
  'cursor',
  'languages',
  'descriptions',
  'bookPreviewDay',
]);

/** Strict type-only shape. TypeLists, previews and literal ranking depend on the absence of statements. */
export function hasPublicBookSearchShape(request: { filter?: unknown; sort?: unknown }): boolean {
  if (Object.entries(request).some(([key, value]) => value !== undefined && !publicBookSearchFields.has(key)))
    return false;
  if (request.sort === 'rating' || request.sort === 'collections') return false;
  const filter = request.filter;
  if (!isRecord(filter) || Object.keys(filter).length !== 1 || !isRecord(filter.type)) return false;
  const types: unknown = filter.type.in;
  return (
    Object.keys(filter.type).length === 1 &&
    Array.isArray(types) &&
    types.length > 0 &&
    types.length <= BOOK_CATALOGUE_TYPES.length &&
    types.every((type) => BOOK_CATALOGUE_TYPES.some((catalogueType) => catalogueType === type)) &&
    new Set(types).size === types.length
  );
}

const characterSearchFields = new Set(['filter', 'text', 'limit', 'cursor', 'languages', 'descriptions']);

/** Unscoped Subject hits in default order. Text syntax still goes through the ordinary parser. */
export function hasBookCharacterSearchShape(request: { filter?: unknown }): boolean {
  return (
    isRecord(request.filter) &&
    Array.isArray(request.filter.and) &&
    request.filter.and.length === 2 &&
    Object.entries(request).every(([key, value]) => value === undefined || characterSearchFields.has(key)) &&
    readBookCharacterSearch(request.filter) !== undefined
  );
}

/** Admission and current viewer checks only. Never use this union for type-only execution. */
export function hasPublicCatalogueShape(request: SearchRequest): boolean {
  return hasPublicBookSearchShape(request) || hasBookCharacterSearchShape(request);
}

// After hasPublicBookSearchShape has checked the complete predicate.
export function hasSoleBookType(filter: unknown): boolean {
  return (
    isRecord(filter) &&
    isRecord(filter.type) &&
    Array.isArray(filter.type.in) &&
    filter.type.in.length === 1 &&
    filter.type.in[0] === 'schema:Book'
  );
}

/** Only the opening of an explicit preview can request optional topic facts. */
export function isBookTopicSample(request: object): boolean {
  return isRecord(request) && request.cursor === undefined && isBookPreviewWindow(request);
}

/** The same ordered Book window can continue, without requesting more optional facts. */
export function isBookPreviewWindow(request: object): boolean {
  if (!isRecord(request) || !hasPublicBookSearchShape(request)) return false;
  const { filter, bookPreviewDay, sort, descriptions, languages, text, limit = 20 } = request;
  return (
    typeof bookPreviewDay === 'number' &&
    Number.isInteger(bookPreviewDay) &&
    bookPreviewDay >= 0 &&
    bookPreviewDay <= 100_000_000 &&
    sort === undefined &&
    descriptions === true &&
    text === undefined &&
    Array.isArray(languages) &&
    languages.length === 1 &&
    typeof limit === 'number' &&
    Number.isInteger(limit) &&
    limit >= 1 &&
    limit <= 20 &&
    hasSoleBookType(filter)
  );
}

/** Only the closed descriptor emitted by an installed, name-ordered Book TypeList. */
export function bookTypeListRequest(body: object, cursor?: string): SearchRequest | undefined {
  if (
    !isRecord(body) ||
    body.sort !== 'name' ||
    typeof body.limit !== 'number' ||
    Object.keys(body).some((key) => !['filter', 'sort', 'limit', 'languages'].includes(key)) ||
    !hasPublicBookSearchShape(body) ||
    (cursor !== undefined && cursor.length > LIST_CURSOR_BOUNDS.search.maxTokenLength)
  )
    return;
  const languages = body.languages;
  if (languages !== undefined && (!Array.isArray(languages) || !languages.every((value) => typeof value === 'string')))
    return;
  return {
    filter: body.filter,
    sort: 'name',
    limit: body.limit,
    ...(languages === undefined ? {} : { languages }),
    ...(cursor === undefined ? {} : { cursor }),
  };
}

export function containsRealmPredicate(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (Object.hasOwn(value, 'realm')) return true;
  if ('not' in value && containsRealmPredicate(value.not)) return true;
  return ['and', 'or'].some((key) => Array.isArray(value[key]) && value[key].some(containsRealmPredicate));
}

/** Parse and admit the caller's Search JSON once, before it reaches execution or cursor planning. */
export function admitSearchRequest(request: SearchRequest, cataloguePage = false): AdmittedSearchRequest {
  if (request.bookPreviewDay !== undefined && !isBookPreviewWindow(request)) unsupported('/bookPreviewDay');
  const text = request.text === undefined ? undefined : admitText(request.text);
  let geo: AdmittedSearchRequest['geo'];
  if (request.geo !== undefined) {
    try {
      geo = parseGeoSearchCriteria(request.geo);
    } catch {
      invalid('/geo', 'invalid_format');
    }
  }

  let filter: SearchFilterDocument | undefined;
  let collection: AdmittedSearchRequest['collection'];
  try {
    if (request.filter !== undefined) {
      const parsed = parseSubjectFilter(request.filter);
      if (parsed.kind === 'collection') {
        if (!cataloguePage) unsupported('/filter');
        collection = parsed;
      } else filter = parsed.filter;
    }
  } catch (error) {
    if (error instanceof FilterError)
      throw new ProblemError(error.problem, {
        errors: error.errors.map(({ pointer, code }) => ({ pointer: `/filter${pointer}`, code })),
      });
    throw error;
  }

  const realmFilter = filter !== undefined && containsRealmPredicate(filter);
  const sort = request.sort === undefined ? (realmFilter ? 'name' : text ? 'relevance' : 'name') : request.sort;
  if (
    sort !== 'relevance' &&
    sort !== 'name' &&
    sort !== 'id' &&
    sort !== 'collections' &&
    sort !== 'rating' &&
    sort !== 'distance'
  )
    invalid('/sort', 'invalid_format');
  if (sort === 'relevance' && !text) unsupported('/sort');
  if (collection) {
    if (geo) unsupported('/geo');
    if (request.kindCursor !== undefined) unsupported('/kindCursor');
    if (request.textField !== undefined || request.creditQualifiers !== undefined) unsupported('/textField');
    if (sort !== 'name' && sort !== 'relevance' && sort !== 'rating') unsupported('/sort');
  }
  if (sort === 'distance' && geo?.window.kind !== 'radius') unsupported('/sort');
  if (geo && sort === 'rating') unsupported('/sort');
  if (geo && realmFilter) unsupported('/filter');
  if (geo && request.kindCursor !== undefined) unsupported('/kindCursor');
  let spoilerThreshold: AdmittedSearchRequest['spoilerThreshold'];
  if (request.spoilerThreshold !== undefined) {
    const value = request.spoilerThreshold;
    if (!Number.isSafeInteger(value) || value < 0 || value > 2) invalid('/spoilerThreshold', 'invalid_format');
    spoilerThreshold = value as NonNullable<typeof spoilerThreshold>;
  }
  if (spoilerThreshold !== undefined && !filter && !collection?.residual) unsupported('/spoilerThreshold');
  if (realmFilter && sort !== 'name') unsupported('/sort');
  if (request.population !== undefined) {
    const population = request.population;
    if (
      !population ||
      typeof population !== 'object' ||
      Array.isArray(population) ||
      Object.keys(population).length !== 1 ||
      typeof population.realm !== 'string' ||
      routeOf(population.realm) === null ||
      population.realm === GLOBAL_CONTEXT.id
    )
      invalid('/population', 'invalid_format');
    if (sort !== 'rating') unsupported('/population');
  }
  const limit = validateSearchLimit(request.limit);
  const hitOptions: HitOptions = validateHitOptions(request);

  return {
    ...(collection ? { collection } : {}),
    ...(text === undefined ? {} : { text }),
    ...(filter === undefined ? {} : { filter }),
    ...(geo === undefined ? {} : { geo }),
    sort,
    ...(spoilerThreshold === undefined ? {} : { spoilerThreshold }),
    limit,
    hitOptions,
    // Keep the validated JSON, rather than the compiler's internal representation, in the binding.
    bindingRequest: {
      ...(request.text === undefined ? {} : { text: bindTextOperand(request.text) }),
      ...(collection ? { filter: collection.filter } : {}),
      ...(filter ? { filter } : {}),
      ...(geo === undefined ? {} : { geo }),
      sort,
      ...(request.bookPreviewDay === undefined ? {} : { bookPreviewDay: request.bookPreviewDay }),
      ...(spoilerThreshold !== undefined ? { spoilerThreshold } : {}),
      ...(request.population ? { population: request.population } : {}),
      limit,
      ...(hitOptions.descriptions ? { descriptions: true } : {}),
      ...(hitOptions.languages ? { languages: hitOptions.languages } : {}),
      ...(hitOptions.properties ? { properties: hitOptions.properties } : {}),
    },
  };
}

export function isBasicSearchText(node: TextNode): boolean {
  return (
    node.kind === 'term' ||
    node.kind === 'phrase' ||
    ((node.kind === 'and' || node.kind === 'or') && node.children.every(isBasicSearchText))
  );
}

const gameGenreFields = new Set(['filter', 'text', 'sort', 'limit', 'cursor', 'languages', 'descriptions']);

const gameTypes = new Set(['schema:VideoGame', 'wd:Q20631656', 'schema:SoftwareApplication']);

export function isGameCatalogueTypeList(request: SearchRequest, filter: SearchFilterDocument | undefined) {
  return (
    filter !== undefined &&
    'type' in filter &&
    filter.type.in.length > 0 &&
    filter.type.in.every((type) => gameTypes.has(type)) &&
    Object.entries(request).every(([key, value]) => value === undefined || gameGenreFields.has(key))
  );
}

/** Only the three exact, parsed catalogue selectors receive native Game genre resolution.
 * A general statement, a mixed scope or an extra operand still needs ordinary advanced admission. */
export function readGameGenreSearch(request: SearchRequest, filter: SearchFilterDocument | undefined) {
  if (
    !filter ||
    (request.sort !== undefined && request.sort !== 'name' && request.sort !== 'relevance' && request.sort !== 'id')
  )
    return;
  const genre = readGameGenreFilter(filter as FilterDocument);
  if (!genre) return;
  // A publication date is a display fact on the release itself. No relation expansion is needed.
  for (const [key, value] of Object.entries(request)) {
    if (value === undefined || gameGenreFields.has(key)) continue;
    if (
      key === 'properties' &&
      genre !== 'all' &&
      Array.isArray(value) &&
      value.length === 1 &&
      value[0] === 'schema:datePublished'
    )
      continue;
    return;
  }
  return genre;
}

/** Classify the same bounded parser trees used by execution; never infer syntax from raw text. */
export function classifySubjectSearch(request: SearchRequest) {
  const { text, filter, sort, collection } = admitSearchRequest(request, true);
  const gameGenre = readGameGenreSearch(request, filter);
  const basicFilter = (node: NonNullable<typeof filter>): boolean =>
    'type' in node || ('and' in node && node.and.every(basicFilter)) || ('or' in node && node.or.every(basicFilter));
  const advanced =
    collection !== undefined ||
    sort === 'rating' ||
    sort === 'collections' ||
    (text !== undefined && !isBasicSearchText(text)) ||
    (filter !== undefined && !basicFilter(filter) && !hasBookCharacterSearchShape(request) && !gameGenre);
  return { advanced, gameGenre };
}

export function requiresAdvancedSearch(request: SearchRequest): boolean {
  return classifySubjectSearch(request).advanced;
}

export type SearchRequestPlanner = Readonly<{
  admit: typeof admitSearchRequest;
  requiresAdvanced: typeof requiresAdvancedSearch;
}>;

export function createSearchRequestPlanner(): SearchRequestPlanner {
  return Object.freeze({ admit: admitSearchRequest, requiresAdvanced: requiresAdvancedSearch });
}
