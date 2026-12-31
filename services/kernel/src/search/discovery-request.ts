import {
  admitDiscoveryFilter,
  FilterError,
  parseDiscoveryFilter,
  positiveDiscoveryFilter,
  workEditionSelection,
  type DiscoveryFilterDocument,
  type FilterRelease,
} from '@rezics/filter';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { LIST_CURSOR_BOUNDS } from '../tokens/list-cursor.ts';
import type { CollectionDirectorySelection, DiscoveryOwnerRegistry, DiscoveryRegistry } from './discovery.ts';
import type { DiscoveryReadContext, DiscoveryRequest } from './discovery-api.ts';
import { bookShelfFacet } from './book-filter-predicate.ts';
import { discoveryKindDirectory } from './discovery-registry.ts';
import { CREDIT_SEARCH_LIMITS } from './credit-search.ts';
import type { CreditQualifierOperand } from './credit-search-query.ts';
import { admitProperties, validateHitOptions, validateSearchLimit } from './hits.ts';
import { taggedWorkRemainingHasConcept } from './tagged-work-plan.ts';
import { bindTextOperand, admitText, positiveText, conjunctiveSeparators } from './text.ts';

export type MixedDiscoveryRequest = DiscoveryRequest & {
  kindPage?: { limit: number; cursor?: string };
  kindCountLeaf?: number;
};

/** Presentation priority only. Never turn a submitted bound into a displayed quantity. */
export function bookCardOptions(
  { descriptions, properties: requested, filter, realmId, collectionDirectory, textField }: MixedDiscoveryRequest,
  context?: Pick<DiscoveryReadContext, 'feedWindow' | 'publishedHomeOrder' | 'feedIntroductions' | 'bookStockRank'>,
) {
  if (!descriptions || requested !== undefined) return;
  const properties = new Set<string>();
  const options: { bookChoices?: 'catalogue' | 'workEditions' } = {};
  // Stock openings have their own publication profile. Only live unscoped searches can opt in.
  const live =
    context &&
    !context.feedWindow &&
    !context.publishedHomeOrder &&
    !context.feedIntroductions &&
    !context.bookStockRank &&
    !realmId &&
    !collectionDirectory;
  function visit(node: DiscoveryFilterDocument, direct = true) {
    if ('and' in node) node.and.forEach((child) => visit(child, direct));
    else if ('or' in node) node.or.forEach((child) => visit(child, false));
    else if ('not' in node) visit(node.not, false);
    else if (
      live &&
      direct &&
      'type' in node &&
      node.type.in.length === 1 &&
      (node.type.in[0] === 'schema:Book' || node.type.in[0] === 'bf:Instance')
    )
      options.bookChoices = 'catalogue';
    else if ('statement' in node && 'range' in node.statement) properties.add(node.statement.property);
  }
  if (filter !== undefined) {
    const parsed = parseDiscoveryFilter(filter);
    visit(parsed);
    if (live && !textField && workEditionSelection(parsed)) options.bookChoices = 'workEditions';
  }
  return { bookCounts: [...properties], ...options };
}

/** Scope lives on the admitted reader, outside the retained engine filter. */
export function bookShelfSelection(
  request: MixedDiscoveryRequest,
  context: Pick<DiscoveryReadContext, 'feedWindow' | 'publishedHomeOrder' | 'feedIntroductions' | 'bookStockRank'>,
  admittedFilter: DiscoveryFilterDocument | undefined,
) {
  if (
    request.representation !== 'discovery-v1' ||
    request.filter === undefined ||
    request.text !== undefined ||
    request.textField !== undefined ||
    request.creditQualifiers !== undefined ||
    request.kindCountLeaf !== undefined ||
    request.realmId !== undefined ||
    request.collectionDirectory !== undefined ||
    (request.sort !== undefined && request.sort !== 'name') ||
    context.feedWindow ||
    context.publishedHomeOrder ||
    context.feedIntroductions ||
    context.bookStockRank
  )
    return;
  return bookShelfFacet(admittedFilter);
}

/** The independent view covers only the positive Book filter defined by Semantic Source. */
export function isBookViewRequest(request: MixedDiscoveryRequest): boolean {
  if (
    request.text === undefined ||
    request.filter === undefined ||
    request.textField !== undefined ||
    request.creditQualifiers !== undefined ||
    request.kindCountLeaf !== undefined ||
    request.realmId !== undefined ||
    request.collectionDirectory !== undefined ||
    (request.sort !== undefined && request.sort !== 'relevance')
  )
    return false;
  try {
    const text = admitText(request.text);
    if (
      text.kind !== 'term' &&
      !(
        text.kind === 'and' &&
        text.children.length >= 2 &&
        text.children.length <= 64 &&
        text.children.every((child) => child.kind === 'term' && child.value.length > 0) &&
        !conjunctiveSeparators(text.children, false)
      )
    )
      return false;
    const filter = parseDiscoveryFilter(request.filter);
    // The condition editor can wrap the same positive clauses in another conjunction.
    // Inspect the leaves without changing the admitted tree or its cursor binding.
    const leaves: DiscoveryFilterDocument[] = [];
    function collect(node: DiscoveryFilterDocument): boolean {
      if ('and' in node) return node.and.length > 0 && node.and.every(collect);
      leaves.push(node);
      return leaves.length <= 3;
    }
    if (!('and' in filter) || !collect(filter) || leaves.length !== 3) return false;
    return (
      leaves.some((leaf) => 'type' in leaf && leaf.type.in.length === 1 && leaf.type.in[0] === 'schema:Book') &&
      leaves.some(
        (leaf) =>
          'statement' in leaf &&
          leaf.statement.property === 'schema:keywords' &&
          'in' in leaf.statement &&
          leaf.statement.in.length > 0 &&
          leaf.statement.in.length <= 64 &&
          Object.keys(leaf.statement).every((key) => key === 'property' || key === 'in'),
      ) &&
      leaves.some(
        (leaf) =>
          'statement' in leaf &&
          leaf.statement.property === 'schema:wordCount' &&
          'range' in leaf.statement &&
          leaf.statement.range.type === undefined &&
          leaf.statement.range.unit === '1' &&
          Object.keys(leaf.statement).every((key) => key === 'property' || key === 'range') &&
          Object.keys(leaf.statement.range).every((key) => ['unit', 'gte', 'lte'].includes(key)),
      )
    );
  } catch {
    // The established request admission supplies the typed error for malformed caller input.
    return false;
  }
}

const OWNED_FIELDS = [
  'text',
  'filter',
  'sort',
  'limit',
  'cursor',
  'kindCursor',
  'descriptions',
  'languages',
  'properties',
  'kindPage',
  'kindCountLeaf',
  'realmId',
  'collectionDirectory',
  'textField',
  'creditQualifiers',
] as const satisfies readonly (keyof MixedDiscoveryRequest)[];

function collectionDirectorySelection(value: unknown): CollectionDirectorySelection {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !['presentationKind', 'curator', 'subject', 'order'].includes(key))
  )
    return invalid('/collectionDirectory');
  const selection = value as Record<string, unknown>;
  if (
    selection.presentationKind !== undefined &&
    (typeof selection.presentationKind !== 'string' ||
      !selection.presentationKind.length ||
      selection.presentationKind.length > 256 ||
      !selection.presentationKind.isWellFormed())
  )
    return invalid('/collectionDirectory/presentationKind');
  for (const field of ['curator', 'subject'] as const) {
    const identity = selection[field];
    if (
      identity !== undefined &&
      (typeof identity !== 'string' || identity !== identity.toLowerCase() || routeOf(identity) === null)
    )
      return invalid(`/collectionDirectory/${field}`);
  }
  if (selection.order !== 'recent' && selection.order !== 'popular') return invalid('/collectionDirectory/order');
  return {
    ...(selection.presentationKind === undefined ? {} : { presentationKind: selection.presentationKind as string }),
    ...(selection.curator === undefined ? {} : { curator: selection.curator as string }),
    ...(selection.subject === undefined ? {} : { subject: selection.subject as string }),
    order: selection.order,
  };
}

function onlyCollectionKind(filter: DiscoveryFilterDocument | undefined): boolean {
  if (!filter || !('and' in filter) || filter.and.length !== 1) return false;
  const leaf = filter.and[0];
  return !!leaf && 'kind' in leaf && leaf.kind.in.length === 1 && leaf.kind.in[0] === 'collection';
}

export { discoveryCandidateScanBound } from './service-request.ts';

function invalid(pointer: string): never {
  throw new ProblemError('invalid_request', { errors: [{ pointer, code: 'invalid_format' }] });
}
function unsupported(pointer: string): never {
  throw new ProblemError('unsupported_query', { errors: [{ pointer, code: 'unsupported' }] });
}

const WIKIBASE_ITEM_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Same-credit qualifiers name released properties; item values are canonical UUIDs, like statement operands. */
export function admitCreditQualifiers(value: unknown, release: FilterRelease): CreditQualifierOperand[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > CREDIT_SEARCH_LIMITS.qualifiersPerCredit)
    invalid('/creditQualifiers');
  const seen = new Set<string>();
  return value.map((item: unknown, index: number) => {
    const pointer = `/creditQualifiers/${index}`;
    if (
      item === null ||
      typeof item !== 'object' ||
      Array.isArray(item) ||
      Object.keys(item).some((key) => key !== 'property' && key !== 'value')
    )
      invalid(pointer);
    const { property, value: operand } = item as Record<string, unknown>;
    if (typeof property !== 'string' || property.length === 0 || property.length > 256 || !property.isWellFormed())
      invalid(`${pointer}/property`);
    const definition = release.properties[property] as FilterRelease['properties'][string] | undefined;
    if (!definition) unsupported(`${pointer}/property`);
    if (typeof operand !== 'string' || operand.length === 0 || operand.length > 256 || !operand.isWellFormed())
      invalid(`${pointer}/value`);
    if (definition.datatype === 'wikibase-item' && !WIKIBASE_ITEM_UUID.test(operand)) invalid(`${pointer}/value`);
    const identity = `${property}\0${operand}`;
    if (seen.has(identity)) invalid(pointer);
    seen.add(identity);
    return { property, value: operand };
  });
}

/** Copy bounded caller fields before the first await. Omitted keys stay omitted. */
export function ownDiscoveryRequest(request: MixedDiscoveryRequest): MixedDiscoveryRequest {
  const owned: Record<string, unknown> = { representation: request.representation };
  for (const key of OWNED_FIELDS) {
    if (!Object.hasOwn(request, key)) continue;
    const value = request[key];
    owned[key] = value !== null && typeof value === 'object' ? structuredClone(value) : value;
  }
  if (owned.languages === undefined) owned.languages = ['en'];
  return owned as MixedDiscoveryRequest;
}

/** Admission precedes any native enumeration. Saved/private domains remain closed here. */
export function admitDiscoveryRequest(
  request: MixedDiscoveryRequest,
  registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>,
  release: FilterRelease,
  outsideFocus = false,
  filterPointer: '/filter' | '/alternativeFilter' = '/filter',
) {
  if (request.representation !== 'discovery-v1') invalid('/representation');
  if (request.kindCursor !== undefined) invalid('/kindCursor');
  if (request.realmId !== undefined && (typeof request.realmId !== 'string' || routeOf(request.realmId) === null))
    invalid('/realmId');
  for (const [pointer, token] of [
    ['/cursor', request.cursor],
    ['/kindPage/cursor', request.kindPage?.cursor],
  ] as const)
    if (token !== undefined && (typeof token !== 'string' || token.length > LIST_CURSOR_BOUNDS.search.maxTokenLength))
      invalid(pointer);
  const options = validateHitOptions(request);
  if (options.properties) admitProperties(options.properties, release);
  if (
    request.kindPage !== undefined &&
    (typeof request.kindPage !== 'object' ||
      request.kindPage === null ||
      Array.isArray(request.kindPage) ||
      Object.keys(request.kindPage).some((key) => key !== 'limit' && key !== 'cursor'))
  )
    invalid('/kindPage');
  const kindLimit = request.kindPage === undefined ? 8 : request.kindPage.limit;
  if (!Number.isInteger(kindLimit) || kindLimit < 1 || kindLimit > 8) invalid('/kindPage/limit');

  let text;
  let filter: DiscoveryFilterDocument | undefined;
  try {
    if (request.text !== undefined) {
      text = admitText(request.text);
    }
    if (request.filter !== undefined)
      filter = admitDiscoveryFilter(
        parseDiscoveryFilter(request.filter),
        release,
        new Set(discoveryKindDirectory(registry).map((entry) => entry.kind)),
        { inverse: true },
      );
  } catch (error) {
    if (error instanceof FilterError)
      throw new ProblemError(error.problem, {
        errors: error.errors.map(({ pointer, code }) => ({ pointer: `${filterPointer}${pointer}`, code })),
      });
    throw error;
  }
  const collectionDirectory =
    request.collectionDirectory === undefined ? undefined : collectionDirectorySelection(request.collectionDirectory);
  // Credited-creator text is its own field: it never falls back to catalogue text and needs its own text.
  const creditQualifiers =
    request.creditQualifiers === undefined ? undefined : admitCreditQualifiers(request.creditQualifiers, release);
  if (request.textField !== undefined) {
    if (request.textField !== 'credited_creator') invalid('/textField');
    if (text === undefined) invalid('/text');
    if (request.collectionDirectory !== undefined || request.realmId !== undefined) unsupported('/textField');
  } else if (creditQualifiers !== undefined) invalid('/creditQualifiers');
  if (
    collectionDirectory &&
    (text !== undefined ||
      request.sort !== undefined ||
      request.realmId !== undefined ||
      request.kindPage !== undefined ||
      request.kindCountLeaf !== undefined ||
      !onlyCollectionKind(filter))
  )
    unsupported('/collectionDirectory');
  const sort = request.sort ?? (text ? 'relevance' : 'name');
  const taggedRating =
    sort === 'rating' &&
    request.kindCountLeaf !== undefined &&
    filter !== undefined &&
    taggedWorkRemainingHasConcept(filter, request.kindCountLeaf);
  if (sort !== 'id' && sort !== 'name' && sort !== 'relevance' && !taggedRating) unsupported('/sort');
  if (sort === 'relevance' && !text) unsupported('/sort');
  if ((text || filter) && !(text && positiveText(text)) && !(filter && positiveDiscoveryFilter(filter)))
    unsupported(text ? '/text' : filterPointer);
  // A signed Home position partitions an already admitted population using
  // the same positive expression on both sides. No caller supplies a negation.
  if (outsideFocus) {
    if (!text || !positiveText(text) || sort !== 'id' || request.textField || typeof request.text === 'string')
      invalid('/text');
    text = admitText({ kind: 'not', child: text });
  }
  const limit = validateSearchLimit(request.limit);
  let countFilter = filter;
  if (request.kindCountLeaf !== undefined) {
    const index = request.kindCountLeaf;
    if (!Number.isInteger(index) || index < 0 || !filter || !('and' in filter)) invalid('/kindCountLeaf');
    const selected = filter.and[index];
    if (!selected || !('kind' in selected)) invalid('/kindCountLeaf');
    const children = filter.and.filter((_, position) => position !== index);
    countFilter = children.length === 0 ? undefined : children.length === 1 ? children[0] : { and: children };
  }
  // Bind the original admitted tree, text, language order and metadata options. Dynamic release/physical
  // identity belongs in the authenticated payload so changes restart instead of becoming a static MAC error.
  const bindingRequest = {
    representation: 'discovery-v1',
    text: outsideFocus ? text : request.text === undefined ? null : bindTextOperand(request.text),
    filter: filter ?? null,
    sort,
    limit,
    languages: options.languages ? [...options.languages] : [],
    descriptions: options.descriptions,
    properties: options.properties ? [...options.properties] : [],
    kindLimit,
    kindCountLeaf: request.kindCountLeaf ?? null,
    realmId: request.realmId ?? null,
    ...(collectionDirectory ? { collectionDirectory } : {}),
    // Absent for catalogue text, so existing cursors keep their binding bytes.
    ...(request.textField === undefined
      ? {}
      : { textField: request.textField, creditQualifiers: creditQualifiers ?? [] }),
  };
  return {
    text,
    filter,
    countFilter,
    sort,
    limit,
    kindLimit,
    kindCountLeaf: request.kindCountLeaf,
    options,
    languages: options.languages ?? [],
    ...(collectionDirectory ? { collectionDirectory } : {}),
    ...(request.textField === undefined
      ? {}
      : { textField: request.textField, creditQualifiers: creditQualifiers ?? [] }),
    bindingRequest,
  };
}

/** Classify the opt-in grammar at the existing gate; the legacy parser must never see kind.in. */
export function requiresAdvancedDiscoverySearch(
  request: MixedDiscoveryRequest,
  filterPointer: '/filter' | '/alternativeFilter' = '/filter',
): boolean {
  try {
    const text = request.text === undefined ? undefined : admitText(request.text);
    const filter = request.filter === undefined ? undefined : parseDiscoveryFilter(request.filter);
    const basicText = (node: NonNullable<typeof text>): boolean =>
      node.kind === 'term' ||
      node.kind === 'phrase' ||
      ((node.kind === 'and' || node.kind === 'or') && node.children.every(basicText));
    const basicFilter = (node: DiscoveryFilterDocument): boolean =>
      'kind' in node ||
      'type' in node ||
      ('and' in node && node.and.every(basicFilter)) ||
      ('or' in node && node.or.every(basicFilter));
    return (
      (text !== undefined && !basicText(text)) ||
      (filter !== undefined && !basicFilter(filter)) ||
      request.sort === 'rating' ||
      request.sort === 'collections'
    );
  } catch (error) {
    if (error instanceof FilterError)
      throw new ProblemError(error.problem, {
        errors: error.errors.map(({ pointer, code }) => ({ pointer: `${filterPointer}${pointer}`, code })),
      });
    throw error;
  }
}
