import { facetProperties, searchFactKind, type DiscoveryFilterDocument, type FilterRelease } from './filter.ts';

const YEAR_LIMIT = 4;
const FACTS_PER_TYPE = 2;
export const BOOK_TAG_LIMIT = 3;
export const EDITION_CARD_PROPERTIES = ['schema:translator', 'schema:publisher', 'wdt:P437'] as const;

/** Selection priority only. A tag still needs an independently disclosed link on this Book. */
export function directBookTagIds(filter: DiscoveryFilterDocument | undefined): string[] {
  const selected = new Set<string>();
  function visit(node: DiscoveryFilterDocument): void {
    if ('and' in node) return node.and.forEach(visit);
    if (!('statement' in node)) return;
    const field = node.statement;
    if (
      field.property === 'schema:keywords' &&
      'in' in field &&
      !field.inverse &&
      !field.qualifiers &&
      !field.concept?.includeChildren
    )
      for (const id of field.in) selected.add(id);
  }
  if (filter) visit(filter);
  return [...selected];
}

export const WORK_EDITION_FACTS = Object.freeze([
  'schema:inLanguage',
  'wdt:P437',
  'schema:datePublished',
  'schema:publisher',
] as const);

/** The edition list fixes one forward Work link. Broader searches keep their ordinary identity and count hints. */
export function workEditionSelection(filter: DiscoveryFilterDocument | undefined) {
  if (!filter || !('and' in filter)) return false;
  let edition = false;
  let work = false;
  for (const leaf of filter.and) {
    if ('type' in leaf && leaf.type.in.length === 1 && leaf.type.in[0] === 'bf:Instance') {
      edition = true;
      continue;
    }
    if (!('statement' in leaf) || leaf.statement.qualifiers) return false;
    const statement = leaf.statement;
    if (statement.property === 'schema:datePublished') {
      if (!('range' in statement)) return false;
      continue;
    }
    if (!('in' in statement) || statement.inverse || statement.concept) return false;
    if (statement.property === 'schema:exampleOfWork') {
      if (work || statement.in.length !== 1) return false;
      work = true;
    } else if (!WORK_EDITION_FACTS.some((id) => id === statement.property)) return false;
  }
  return edition && work;
}

/** Only a direct live type can reserve a cue. Range priority never supplies the displayed count. */
export function bookCardSelection(filter: DiscoveryFilterDocument | undefined, live: boolean, textField: boolean) {
  const properties = new Set<string>();
  const options: { bookChoices?: 'catalogue' | 'workEditions' } = {};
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
    visit(filter);
    if (live && !textField && workEditionSelection(filter)) options.bookChoices = 'workEditions';
  }
  return { bookCounts: [...properties], ...options };
}

/** Keep the same priority before and after disclosure. A missing fact leaves space for the next
 * property. The holder's reader checks availability, then emits at most four nonempty properties. */
export function bookCardFactOrder(
  keys: readonly string[],
  counts: readonly string[],
  active: readonly string[],
  context?: 'schema:genre' | 'schema:inLanguage',
) {
  const pages = 'schema:numberOfPages';
  const remaining = counts.filter((id) => !active.includes(id));
  const firstCount =
    context === 'schema:genre' && !counts.some((id) => active.includes(id)) ? remaining.shift() : undefined;
  return [
    ...new Set([
      ...keys.filter((id) => !counts.includes(id) && id !== pages),
      ...counts.filter((id) => active.includes(id)),
      ...(firstCount ? [firstCount] : []),
      ...(context ? [context] : []),
      ...remaining,
      ...keys.filter((id) => id === pages),
    ]),
  ];
}

function propertyDefinition(release: FilterRelease, property: string) {
  return Object.hasOwn(release.properties, property) ? release.properties[property] : undefined;
}

function typeFacts(release: FilterRelease, facets: readonly string[]): string[] {
  return facets.filter((property) => searchFactKind(propertyDefinition(release, property))).slice(0, FACTS_PER_TYPE);
}

function yearProperties(release: FilterRelease, candidates: readonly string[], limit: number): string[] {
  const found = new Set<string>();
  for (const property of candidates) {
    if (found.size >= limit) break;
    if (propertyDefinition(release, property)?.datatype === 'time') found.add(property);
  }
  return [...found];
}

/** The released card defaults keep their facet order and the first year for each selected Type. */
export function searchCardProperties(release: FilterRelease, types?: readonly string[]) {
  const typeFacets = types?.map((type) => ({ type, facets: facetProperties(release, [type]) }));
  const years =
    typeFacets === undefined
      ? yearProperties(
          release,
          Object.keys(release.types).flatMap((type) => facetProperties(release, [type])),
          YEAR_LIMIT,
        )
      : [...new Set(typeFacets.flatMap(({ facets }) => yearProperties(release, facets, 1)))].slice(0, YEAR_LIMIT);
  // Expanding the searchable relation set must not add card disclosures or reorder editorial defaults.
  const facts =
    typeFacets?.flatMap(({ type, facets }) => {
      const count = Object.hasOwn(release.types, type) ? release.types[type]?.cardFacetCount : undefined;
      return typeFacts(release, count === undefined ? facets : facets.slice(0, count));
    }) ?? [];
  return { years, properties: [...new Set([...facts, ...years])].slice(0, 4) };
}
