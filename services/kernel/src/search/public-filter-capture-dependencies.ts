import { hasPublicBookSearchShape, isBasicSearchText } from './request.ts';
import type { PublicFilterDependencyKey } from '../semantic/index.ts';
import type {
  PublicCanonicalCaptureInput,
  PublicFilterConsumerCaptureInput,
  PublicFilterQueriedObservation,
} from './public-filter-consumer-contract.ts';
import type { CustodyRetainedDefinition } from './public-filter-custody-contract.ts';
import type { compileFilter } from './filter.ts';
import { readBookCharacterSearch, walkFilter, type FilterRelease } from '@rezics/filter';
import { admitFacets, codeFacet } from './facets.ts';
import { publishedCatalogueProperties } from './catalogue-properties.ts';

/** One dependency closure for the canonical compiler and the native Source binding. */
export function publicFilterCaptureDependencies(
  capture: Pick<
    PublicFilterConsumerCaptureInput,
    'sort' | 'text' | 'overflowProperties' | 'catalogueNameSort' | 'catalogueProperties'
  >,
  leaves: ReturnType<typeof compileFilter>['leaves'],
): PublicFilterDependencyKey[] {
  const properties = new Set(
    leaves.flatMap((leaf) =>
      leaf.facet === 'statement'
        ? [leaf.property, ...(leaf.qualifiers?.map((qualifier) => qualifier.property) ?? [])]
        : [],
    ),
  );
  for (const property of capture.catalogueProperties ?? []) properties.add(property);
  for (const property of capture.overflowProperties ?? []) properties.add(property);
  const orders = new Set<PublicFilterConsumerCaptureInput['sort']>(['id', capture.sort]);
  if (capture.text !== undefined) {
    orders.add('relevance');
    orders.add('name');
  }
  if (capture.sort === 'collections' || capture.sort === 'rating') orders.add('name');
  return [
    { kind: 'type' },
    ...(capture.catalogueNameSort ? [{ kind: 'field' as const, field: 'name_sort' as const }] : []),
    ...[...properties].map((property): PublicFilterDependencyKey => ({ kind: 'property', property })),
    ...[...orders].map((order): PublicFilterDependencyKey => ({ kind: 'order', order })),
  ];
}

// A property dependency alone can come from overflow or a facet. Only a
// submitted statement predicate on a Subject hit page binds a hit repair.
export function hasStatementHitFilter(plan: PublicCanonicalCaptureInput, keys: readonly PublicFilterDependencyKey[]) {
  if (
    'representation' in plan ||
    'purpose' in plan ||
    'scope' in plan ||
    plan.typeFacet ||
    plan.facetPopulation !== undefined ||
    plan.pageSize === undefined ||
    !plan.filterDocument
  )
    return false;
  for (const node of walkFilter(plan.filterDocument)) {
    if ('statement' in node && keys.some((key) => key.kind === 'property' && key.property === node.statement.property))
      return true;
  }
  return false;
}

/** Type is also a dependency of ordinary hits. Only the explicit facet marker binds this purpose. */
export function isTypeFacetCapture(input: PublicCanonicalCaptureInput) {
  return (
    'typeFacet' in input &&
    input.typeFacet === true &&
    !('representation' in input) &&
    !('purpose' in input) &&
    !('scope' in input) &&
    !('facetPopulation' in input) &&
    input.bookTypeList === undefined &&
    input.catalogueCoverage === undefined &&
    input.catalogueNameSort === undefined &&
    input.catalogueProperties === undefined &&
    input.sort === 'id' &&
    input.size === 1 &&
    input.after === undefined &&
    input.pageSize === undefined &&
    input.rating === undefined &&
    input.ratingPhase === undefined
  );
}

/** The retained purpose and exact prepared Subject binding must agree at repair and settlement. */
export function isPreparedTypeFacet(definition: CustodyRetainedDefinition, queried: PublicFilterQueriedObservation) {
  return (
    isTypeFacetCapture(definition.capture) &&
    queried.snapshot.kind === 'prepared' &&
    /subjects-g[1-9][0-9]*$/.test(queried.consumer.physicalTarget) &&
    definition.readDefinition === queried.consumer.readDefinition &&
    definition.dependencyKeys.some((key) => key.kind === 'type')
  );
}

/** Only an unfiltered ID population can enroll the complete native catalogue. */
export function validateCatalogueCoverage(input: PublicFilterConsumerCaptureInput, release: FilterRelease): void {
  if ('typeFacet' in input && !isTypeFacetCapture(input)) throw new TypeError('Invalid Type facet capture');
  if (input.facetPopulation !== undefined) {
    const property = input.facetPopulation;
    if (
      typeof property !== 'string' ||
      property === 'type' ||
      input.sort !== (codeFacet(release, property) ? 'id' : 'name') ||
      input.size !== 1 ||
      input.after !== undefined ||
      input.pageSize !== undefined ||
      input.bookTypeList !== undefined ||
      input.catalogueCoverage !== undefined ||
      !Array.isArray(input.overflowProperties) ||
      !input.overflowProperties.includes(property)
    )
      throw new TypeError('A prepared facet requires its exact released property and dependencies');
    admitFacets([{ property, size: 1 }], input.filterDocument, release);
  }
  if (
    input.catalogueProperties !== undefined &&
    (input.catalogueCoverage !== true ||
      publishedCatalogueProperties(release, input.catalogueProperties).length !== input.catalogueProperties.length)
  )
    throw new TypeError('Property enrollment requires supported catalogue operands');
  if (input.catalogueNameSort !== undefined && (input.catalogueNameSort !== true || input.catalogueCoverage !== true))
    throw new TypeError('Name-sort enrollment requires the catalogue publication');
  if (
    input.bookCharacterIndex !== undefined &&
    (input.bookCharacterIndex !== true ||
      !input.pageSize ||
      !input.generation ||
      input.facetPopulation !== undefined ||
      input.typeFacet ||
      input.bookTypeList ||
      input.catalogueCoverage ||
      input.rating ||
      input.overflowProperties?.length !== 1 ||
      input.overflowProperties[0] !== 'rezics:characterCount' ||
      !readBookCharacterSearch(input.filterDocument) ||
      (input.text ? input.sort !== 'relevance' || !isBasicSearchText(input.text) : input.sort !== 'name'))
  )
    throw new TypeError('Book character postings require the exact Book bands and default order');
  if (
    input.bookTypeList !== undefined &&
    (input.bookTypeList !== true ||
      input.sort !== 'name' ||
      input.text !== undefined ||
      input.overflowProperties !== undefined ||
      input.rating !== undefined ||
      !hasPublicBookSearchShape({ filter: input.filterDocument }))
  )
    throw new TypeError('Book TypeList coverage requires the public type predicate and name order');
  if (
    input.catalogueCoverage !== undefined &&
    (input.catalogueCoverage !== true ||
      input.sort !== 'id' ||
      input.filterDocument !== undefined ||
      input.text !== undefined ||
      input.after !== undefined ||
      input.overflowProperties !== undefined ||
      input.rating !== undefined)
  )
    throw new TypeError('Catalogue coverage requires an unfiltered ID population');
}
