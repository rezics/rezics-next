import { ABOUT_POST } from '@rezics/definitions/about-post';
import { isDeepStrictEqual } from 'node:util';
import {
  parseDiscoveryFilter,
  relationFacetProperty,
  admitDiscoveryFilter,
  type DiscoveryFilterDocument,
  type FilterDocument,
  type FilterRelease,
} from '@rezics/filter';
import { FilterError } from '@rezics/filter';
import type {
  DiscoveryCondition,
  DiscoveryRegistry,
  DiscoveryOwnerRegistry,
  DiscoveryConsumerCaptureInput,
} from './discovery.ts';
import { assetEnrollmentCodes } from './asset-enrollment.ts';
import { discoveryKindDirectory } from './discovery-registry.ts';
import { compileText } from './text.ts';
import { compileCreditedText } from './credit-search-query.ts';
import { compileMatchEvidence, type MatchEvidenceQuery } from './match-evidence.ts';
import { discoveryNativeQuery } from './discovery-native-query.ts';
import { compileFilter } from './filter.ts';
import type { PublicFilterDependencyKey, PublicFilterProjectionMeaning } from '../semantic/index.ts';

type Query = Record<string, unknown>;
const none: Query = { match_none: {} };
const and = (queries: Query[]): Query => ({ bool: { filter: queries } });
const or = (queries: Query[]): Query => ({ bool: { should: queries, minimum_should_match: 1 } });
const not = (query: Query): Query => ({ bool: { must_not: [query] } });

/** Credited-creator text is one nested credit query; catalogue text keeps its existing search_text field. */
function compileRequestText(input: Pick<DiscoveryConsumerCaptureInput, 'text' | 'textField' | 'creditQualifiers'>) {
  if (input.textField === 'credited_creator') return compileCreditedText(input.text!, input.creditQualifiers ?? []);
  return compileText(input.text!, { field: 'search_text', prefix: 't' });
}

/** Both polarities are compiled: NOT unknown must never become an Account complement. */
export function compileDiscoveryFilter(
  filter: DiscoveryFilterDocument,
  registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>,
  release: FilterRelease,
): { query: Query; condition: DiscoveryCondition } {
  const kinds = discoveryKindDirectory(registry);
  let ordinal = 0;
  type Compiled = { yes: Query; no: Query; condition: DiscoveryCondition };
  function compile(node: DiscoveryFilterDocument): Compiled {
    if ('not' in node) {
      const child = compile(node.not);
      return { yes: child.no, no: child.yes, condition: { not: child.condition } };
    }
    if ('and' in node || 'or' in node) {
      const conjunction = 'and' in node;
      const children = (conjunction ? node.and : node.or).map(compile);
      return {
        yes: (conjunction ? and : or)(children.map((child) => child.yes)),
        no: (conjunction ? or : and)(children.map((child) => child.no)),
        condition: conjunction
          ? { and: children.map((child) => child.condition) }
          : { or: children.map((child) => child.condition) },
      };
    }
    const prefix = `f${ordinal++}_`;
    if ('kind' in node) {
      const registered = new Set(kinds.map((entry) => entry.kind));
      node.kind.in.forEach((kind) => {
        if (!registered.has(kind)) throw new RangeError('Unregistered discovery kind');
      });
      const yes = { terms: { kind: [...node.kind.in] } };
      return { yes, no: not(yes), condition: { domain: 'kind', value: node.kind.in } };
    }
    if ('realm' in node) throw new FilterError('unsupported_query', '/realm', 'unsupported');
    if ('ratingQuestion' in node) throw new FilterError('unsupported_query', '/ratingQuestion', 'unsupported');
    if ('saved' in node || 'owner' in node)
      throw new FilterError('unsupported_query', 'owner' in node ? '/owner' : '/saved', 'unsupported');
    // Released catalogue bases match their configured subtypes, without inventing an Account type.
    const leaf: FilterDocument =
      'type' in node
        ? {
            type: {
              in: registry.entries.flatMap((entry) =>
                entry.owner === 'semantic' &&
                node.type.in.some((type) => type === entry.kind || release.types[entry.kind]?.bases?.includes(type))
                  ? [entry.kind]
                  : [],
              ),
            },
          }
        : node;
    const owner = { term: { owner: 'semantic' } };
    return {
      yes: and([owner, compileFilter(leaf, { prefix, relationOverflow: true }).query]),
      no: and([owner, compileFilter({ not: leaf }, { prefix, relationOverflow: true }).query]),
      condition: { domain: 'type' in leaf ? 'type' : 'statement', value: leaf },
    };
  }
  const result = compile(filter);
  return {
    query: and([{ terms: { kind: kinds.map((entry) => entry.kind) } }, result.yes]),
    condition: result.condition,
  };
}

/** The unfiltered mixed population is registry bounded; it never includes unregistered producers. */
export function discoveryPopulation(registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>): Query {
  const kinds = discoveryKindDirectory(registry).map((entry) => entry.kind);
  return kinds.length ? { terms: { kind: kinds } } : none;
}

type CurrentPredicate = boolean | FilterDocument;

/** Specialize an admitted tree before the existing current catalogue matcher, retaining both truth polarities.
 * A false result is no proof of the complement: Account-unsupported leaves have neither polarity.
 */
export function currentDiscoveryFilter(
  filter: DiscoveryFilterDocument,
  registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>,
  kind: string,
  release: FilterRelease,
): CurrentPredicate {
  const domains = registry.domains ? registry.domains(kind) : registry.get(kind).domains;
  function combine(conjunction: boolean, predicates: CurrentPredicate[]): CurrentPredicate {
    if (predicates.includes(!conjunction)) return !conjunction;
    const children = predicates.filter((predicate): predicate is FilterDocument => typeof predicate !== 'boolean');
    if (!children.length) return conjunction;
    if (children.length === 1) return children[0]!;
    return conjunction ? { and: children } : { or: children };
  }
  function specialize(node: DiscoveryFilterDocument): { yes: CurrentPredicate; no: CurrentPredicate } {
    if ('not' in node) {
      const child = specialize(node.not);
      return { yes: child.no, no: child.yes };
    }
    if ('and' in node || 'or' in node) {
      const conjunction = 'and' in node;
      const children = (conjunction ? node.and : node.or).map(specialize);
      return {
        yes: combine(
          conjunction,
          children.map((child) => child.yes),
        ),
        no: combine(
          !conjunction,
          children.map((child) => child.no),
        ),
      };
    }
    if ('kind' in node) {
      const yes = node.kind.in.includes(kind);
      return { yes, no: !yes };
    }
    if ('realm' in node) throw new FilterError('unsupported_query', '/realm', 'unsupported');
    if ('ratingQuestion' in node) throw new FilterError('unsupported_query', '/ratingQuestion', 'unsupported');
    if ('saved' in node || 'owner' in node)
      throw new FilterError('unsupported_query', 'owner' in node ? '/owner' : '/saved', 'unsupported');
    const domain = 'type' in node ? 'type' : 'statement';
    if (!domains.includes(domain)) return { yes: false, no: false };
    if ('type' in node) {
      const yes = node.type.in.some((type) => type === kind || release.types[kind]?.bases?.includes(type));
      return { yes, no: !yes };
    }
    return { yes: node, no: { not: node } };
  }
  return specialize(filter).yes;
}

/** Derive native evidence from the exact admitted root. Size/frontier remain execution data. */
export function compileDiscoveryCapture(
  input: DiscoveryConsumerCaptureInput,
  registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>,
  release: FilterRelease,
): DiscoveryConsumerCaptureInput {
  return deriveDiscoveryCapture(input, registry, release).capture;
}

function deriveDiscoveryCapture(
  input: DiscoveryConsumerCaptureInput,
  registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>,
  release: FilterRelease,
) {
  if (
    input.representation !== 'discovery-v1' ||
    input.comparator !== 'mixed-public-v1' ||
    !['id', 'name', 'relevance'].includes(input.sort) ||
    (input.descendingId !== undefined && (input.descendingId !== true || input.sort !== 'id')) ||
    (input.feedIntroductions !== undefined && !['subjects', 'mixed'].includes(input.feedIntroductions)) ||
    !Number.isInteger(input.size) ||
    input.size < 1 ||
    input.size > 200 ||
    !Number.isInteger(input.pageSize) ||
    input.pageSize! < 1 ||
    input.pageSize! > 100
  )
    throw new RangeError('Invalid mixed capture');
  const filterDocument = input.filterDocument
    ? admitDiscoveryFilter(
        input.filterDocument,
        release,
        new Set(discoveryKindDirectory(registry).map((entry) => entry.kind)),
        { inverse: true },
      )
    : undefined;
  const compiled = filterDocument ? compileDiscoveryFilter(filterDocument, registry, release) : undefined;
  const text = input.text ? compileRequestText(input) : undefined;
  let filter = compiled?.query ?? discoveryPopulation(registry);
  if (input.feedIntroductions) {
    const subject = { term: { owner: 'semantic' } };
    // The existing keyword field contains the selected Global monolingual value.
    // Only narrow the candidate set here. Content resolves language, revision and visibility.
    const placed = { prefix: { statements: `${ABOUT_POST}=/posts/` } };
    filter = and([
      filter,
      input.feedIntroductions === 'subjects' ? and([subject, placed]) : or([not(subject), placed]),
    ]);
  }
  if (
    (input.query !== undefined && !isDeepStrictEqual(input.query, text?.query)) ||
    (input.filter !== undefined && !isDeepStrictEqual(input.filter, filter))
  )
    throw new TypeError('Compiled mixed evidence disagrees with the admitted root');
  const properties = new Set<string>();
  function visit(node: DiscoveryFilterDocument): void {
    if ('and' in node) node.and.forEach(visit);
    else if ('or' in node) node.or.forEach(visit);
    else if ('not' in node) visit(node.not);
    else if ('statement' in node) {
      properties.add(node.statement.property);
      for (const qualifier of node.statement.qualifiers ?? []) properties.add(qualifier.property);
    }
  }
  if (filterDocument) visit(filterDocument);
  const codes = assetEnrollmentCodes(input, release);
  for (const property of codes) properties.add(property);
  const capture = {
    ...input,
    filterDocument,
    filter,
    ...(text ? { query: text.query } : {}),
    overflowProperties: [...properties],
  };
  return { capture, text, codes };
}

/** Native consumer and custody derive identical dependencies from the immutable mixed root.
 * Custody can validate dependency coverage without a registry; native execution still requires the actual registry.
 */
export function compileDiscoveryConsumerCapture(
  input: DiscoveryConsumerCaptureInput,
  meaning: PublicFilterProjectionMeaning,
  registry: (DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>) | undefined,
): Readonly<{
  capture: DiscoveryConsumerCaptureInput;
  query: Query;
  dependencyKeys: readonly PublicFilterDependencyKey[];
  matchEvidence?: MatchEvidenceQuery;
  /** Credited-name matches arrive as nested inner hits; the consumer must read them for current verification. */
  creditEvidence?: true;
}> {
  if (!Object.hasOwn(input, 'filterDocument') || !Object.hasOwn(input, 'text'))
    throw new TypeError('Mixed capture requires the exact root');
  const keys: PublicFilterDependencyKey[] = [
    { kind: 'type' },
    { kind: 'order', order: input.sort },
    { kind: 'order', order: 'id' },
  ];
  // The shared background enrollment must cover Home's placement predicate without applying it to Book searches.
  if (input.feedIntroductions || input.populationCoverage === 'intrinsic-v2')
    keys.push({ kind: 'property', property: ABOUT_POST });
  const kinds = new Set<string>();
  function visit(node: DiscoveryFilterDocument, dependencies: boolean): void {
    if ('and' in node) node.and.forEach((child) => visit(child, dependencies));
    else if ('or' in node) node.or.forEach((child) => visit(child, dependencies));
    else if ('not' in node) visit(node.not, dependencies);
    else if ('kind' in node) node.kind.in.forEach((kind) => kinds.add(kind));
    else if ('realm' in node) throw new FilterError('unsupported_query', '/realm', 'unsupported');
    else if ('ratingQuestion' in node) throw new FilterError('unsupported_query', '/ratingQuestion', 'unsupported');
    else {
      if ('owner' in node || 'saved' in node) throw new TypeError('Mixed public capture requires expanded leaves');
      if (dependencies)
        for (const leaf of compileFilter(node, { prefix: 'd', relationOverflow: true }).leaves) {
          if (leaf.facet !== 'statement') continue;
          keys.push({ kind: 'property', property: leaf.property });
          for (const qualifier of leaf.qualifiers ?? []) keys.push({ kind: 'property', property: qualifier.property });
        }
    }
  }
  // Public admission runs before traversing caller structures for dependency extraction.
  if (!registry) {
    if (
      input.representation !== 'discovery-v1' ||
      input.comparator !== 'mixed-public-v1' ||
      !['id', 'name', 'relevance'].includes(input.sort) ||
      (input.descendingId !== undefined && (input.descendingId !== true || input.sort !== 'id')) ||
      (input.feedIntroductions !== undefined && !['subjects', 'mixed'].includes(input.feedIntroductions)) ||
      !Number.isInteger(input.size) ||
      input.size < 1 ||
      input.size > 200 ||
      !Number.isInteger(input.pageSize) ||
      input.pageSize! < 1 ||
      input.pageSize! > 100
    )
      throw new RangeError('Invalid mixed capture');
    // The closed parser bounds structure before collecting names; Source owns configured-domain authority.
    const parsed = input.filterDocument === undefined ? undefined : parseDiscoveryFilter(input.filterDocument);
    if (parsed) visit(parsed, false);
    const admitted =
      parsed === undefined ? undefined : admitDiscoveryFilter(parsed, meaning.release, kinds, { inverse: true });
    if (admitted) visit(admitted, true);
  }
  const compiled = registry ? deriveDiscoveryCapture(input, registry, meaning.release) : undefined;
  const plan = compiled?.capture ?? input;
  if (registry && plan.filterDocument) visit(plan.filterDocument, true);
  for (const property of compiled?.codes ?? assetEnrollmentCodes(plan, meaning.release))
    keys.push({ kind: 'property', property });
  // Each About scope enrolls its whole descending Home population once.
  // Cover the three focus inputs without retaining a visitor's phrases.
  const homePopulation =
    input.feedIntroductions !== undefined &&
    input.descendingId === true &&
    input.filterDocument === undefined &&
    input.after === undefined;
  if (input.text !== undefined || homePopulation)
    keys.push(
      { kind: 'field', field: 'labels' },
      { kind: 'field', field: 'aliases' },
      { kind: 'field', field: 'descriptions' },
    );
  // The worker covers the complete mixed source stream. Name order and genre
  // are publication dependencies, never extra predicates on the ranked Book query.
  if (input.populationCoverage !== undefined) {
    if (
      input.populationCoverage !== 'intrinsic-v2' ||
      input.sort !== 'relevance' ||
      input.text === undefined ||
      input.textField !== undefined ||
      input.creditQualifiers !== undefined ||
      input.after !== undefined
    )
      throw new TypeError('Invalid mixed population coverage');
    keys.push({ kind: 'order', order: 'name' }, { kind: 'field', field: 'name_sort' });
    if (
      meaning.release.properties['schema:genre']?.datatype === 'wikibase-item' &&
      relationFacetProperty(meaning.release, 'schema:genre')
    )
      keys.push({ kind: 'property', property: 'schema:genre' });
  }
  const credited = input.textField === 'credited_creator';
  // Credit names and creator statements decide credited matches, so their releases must invalidate the capture.
  if (credited)
    for (const [property, definition] of Object.entries(meaning.release.properties))
      if (definition.relation !== undefined) keys.push({ kind: 'property', property });
  const text = compiled?.text ?? (input.text === undefined ? undefined : compileRequestText(input));
  // Catalogue text keeps its names evidence; credited text is evidenced by the nested credit inner hits.
  const matchEvidence = text && !credited ? compileMatchEvidence(text) : undefined;
  return {
    capture: plan,
    query: discoveryNativeQuery({
      filter: plan.filter ?? none,
      ...(text ? { query: credited ? text.query : matchEvidence!.query } : {}),
      ...(input.boost === undefined || credited ? {} : { boost: input.boost }),
    }),
    ...(matchEvidence ? { matchEvidence } : {}),
    ...(credited ? { creditEvidence: true as const } : {}),
    dependencyKeys: keys,
  };
}
