import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import type { DiscoveryFilterDocument, FilterDocument } from '@rezics/filter';
import type { PublicSuggestionCaptureInput } from './public-filter-consumer-contract.ts';

function prefixType(type: string): boolean {
  return type === 'schema:Person' || BOOK_CATALOGUE_TYPES.some((value) => value === type);
}

/** Push only a necessary condition of the admitted filter. Scope, NOT and OR still
 * require the complete original predicate at disclosure, including on a resumed read.
 */
export function mandatorySuggestionTypes(
  filter: DiscoveryFilterDocument | FilterDocument,
): readonly string[] | undefined {
  if ('type' in filter) return filter.type.in.every(prefixType) ? filter.type.in : undefined;
  if (!('and' in filter)) return;
  let required: readonly string[] | undefined;
  for (const child of filter.and) {
    const types = mandatorySuggestionTypes(child);
    if (types) required = required ? required.filter((type) => types.includes(type)) : types;
  }
  return required;
}

/** Match existing public suggestion bounds, with the native candidate bound of 1..50. */
export function validatePublicSuggestionInput(input: PublicSuggestionCaptureInput): void {
  const keys = new Set([
    'purpose',
    'prefix',
    'catalogueTypes',
    'pageSize',
    'size',
    'generation',
    'filterDocument',
    'text',
  ]);
  if (
    Object.keys(input).some((key) => !keys.has(key)) ||
    input.purpose !== 'suggest' ||
    (input.catalogueTypes !== undefined &&
      (!Array.isArray(input.catalogueTypes) ||
        input.catalogueTypes.length > BOOK_CATALOGUE_TYPES.length + 1 ||
        !input.catalogueTypes.every(prefixType) ||
        new Set(input.catalogueTypes).size !== input.catalogueTypes.length)) ||
    (input.pageSize !== undefined &&
      (!Number.isInteger(input.pageSize) ||
        input.pageSize < 1 ||
        input.pageSize > 10 ||
        input.size !== 2 * input.pageSize + 1)) ||
    typeof input.prefix !== 'string' ||
    input.prefix.length > 128 ||
    [...input.prefix].length < 1 ||
    [...input.prefix].length > 64 ||
    !Number.isInteger(input.size) ||
    input.size < 1 ||
    input.size > 50 ||
    !Object.hasOwn(input, 'filterDocument') ||
    input.filterDocument !== undefined ||
    !Object.hasOwn(input, 'text') ||
    input.text !== undefined ||
    (input.generation !== undefined && (!Number.isSafeInteger(input.generation) || input.generation < 1))
  )
    throw new TypeError('Invalid canonical public suggestion input');
}

/** The existing search_as_you_type prefix semantics, with no user-selected fields or DSL. */
export function compilePublicSuggestion(input: PublicSuggestionCaptureInput) {
  validatePublicSuggestionInput(input);
  // Only the intersection of disjoint mandatory Type leaves produces an empty set.
  if (input.catalogueTypes?.length === 0) return { match_none: {} };
  const prefix = {
    multi_match: {
      query: input.prefix,
      type: 'bool_prefix',
      fields: ['names.typeahead', 'names.typeahead._2gram', 'names.typeahead._3gram'],
    },
  };
  return input.catalogueTypes ? { bool: { must: prefix, filter: { terms: { type: input.catalogueTypes } } } } : prefix;
}
