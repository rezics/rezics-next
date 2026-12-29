import { facetProperties, searchFactKind, type FilterRelease } from './filter.ts';

const YEAR_LIMIT = 4;
const FACTS_PER_TYPE = 2;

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
