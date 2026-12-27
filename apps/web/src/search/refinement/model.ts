import {
  admitFilter,
  facetProperties,
  type FilterDocument,
  type FilterRange,
  type FilterRelease,
} from '@rezics/filter';
import { searchFilterWithScope, type SearchResourceScope } from '../advanced-scope';
import type { FacetState, RequestedFacet } from './request';

export type RefinementRelease = FilterRelease & {
  digest?: string;
  properties: Record<string, FilterRelease['properties'][string] & { labels?: Record<string, string> }>;
};
export type RefinementProperty = {
  property: string;
  labels: Record<string, string>;
  mode: 'values' | 'types' | 'range' | 'unsupported';
  datatype: string;
  units: readonly string[];
  help?: string;
};
export type RefinementData = {
  key: string;
  properties: RefinementProperty[];
  initial?: FacetState;
  /** The exact first request to recognize when an ordinary options read failed. */
  failedRequest?: RequestedFacet[];
  deferred?: RequestedFacet[];
};
export type RefinementApplicability = Readonly<{
  type: 'all' | 'partial' | 'none' | 'unknown';
  statement: 'all' | 'partial' | 'none' | 'unknown';
}>;
export type RefinementConditions = {
  kinds?: string[];
  languages?: string[];
  filter?: string;
  resourceScope?: SearchResourceScope;
  ratingPopulation?: string;
  type?: string;
  facetValues: Record<string, string[]>;
  ranges?: Record<string, FilterRange>;
  condition?: FilterDocument;
};

/** Portable links encode even simple facets as a condition. Only independent, single-value
 * conjuncts can use the same labels and removal controls without changing the Boolean meaning. */
export function conditionFacets(condition: FilterDocument | undefined) {
  if (!condition) return [];
  const clauses = 'and' in condition ? condition.and : [condition];
  const facets: { property: string; value: string; clause: FilterDocument }[] = [];
  for (const clause of clauses) {
    if ('type' in clause && clause.type.in.length === 1) {
      facets.push({ property: 'type', value: clause.type.in[0]!, clause });
    } else if ('statement' in clause) {
      const field = clause.statement;
      if (!('in' in field) || field.in.length !== 1 || field.inverse || field.concept || field.qualifiers?.length)
        return [];
      facets.push({ property: field.property, value: field.in[0]!, clause });
    } else return [];
  }
  return facets;
}

/** Released own/base order, with no preview allowlist or per-vertical form. */
export function refinementProperties(
  release: RefinementRelease,
  type?: string | readonly string[],
): RefinementProperty[] {
  return [
    { property: 'type', labels: {}, mode: 'types' as const, datatype: 'type', units: [] },
    ...facetProperties(
      release,
      typeof type === 'string' ? [type] : type === undefined ? Object.keys(release.types) : type,
    ).map((property): RefinementProperty => {
      const definition = release.properties[property];
      const datatype = definition?.datatype ?? '';
      return {
        property,
        labels: definition?.labels ?? {},
        datatype,
        units: definition?.units ?? [],
        mode:
          datatype === 'quantity' || datatype === 'time'
            ? 'range'
            : datatype === 'wikibase-item' || (datatype === 'string' && definition?.value?.pattern)
              ? 'values'
              : 'unsupported',
      };
    }),
  ];
}

/** Use the current registry's source coverage; released Subject definitions do not imply owner-kind support. */
export function applicableRefinementProperties(
  properties: readonly RefinementProperty[],
  applicability: RefinementApplicability | undefined,
): RefinementProperty[] {
  if (!applicability) return [];
  return properties.filter((entry) => {
    const state = entry.property === 'type' ? applicability.type : applicability.statement;
    return state === 'all' || state === 'partial';
  });
}

/** Preserve the closed Boolean tree, including NOT and same-statement qualifiers, in one admission. */
export function compileRefinement(
  release: FilterRelease,
  conditions: RefinementConditions,
): FilterDocument | undefined {
  const clauses: FilterDocument[] = [];
  if (conditions.condition) clauses.push(conditions.condition);
  if (conditions.type) clauses.push({ type: { in: [conditions.type] } });
  for (const [property, values] of Object.entries(conditions.facetValues))
    if (values.length)
      clauses.push(
        property === 'type'
          ? { type: { in: [...new Set(values)] } }
          : { statement: { property, in: [...new Set(values)] } },
      );
  for (const [property, range] of Object.entries(conditions.ranges ?? {}))
    clauses.push({ statement: { property, range } });
  if (!clauses.length) return;
  return admitFilter(clauses.length === 1 ? clauses[0]! : { and: clauses }, release, {
    saved: false,
    inverse: true,
  });
}

/** Opaque cursors never survive a predicate edit; the untouched condition tree does. */
export function refinementHref(
  locale: string,
  query: string,
  conditions: RefinementConditions,
  sort?: 'rating',
  cursor?: string,
) {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (conditions.type) params.set('type', conditions.type);
  if (sort) params.set('sort', sort);
  for (const kind of conditions.kinds ?? []) params.append('kinds', kind);
  for (const language of conditions.languages ?? []) params.append('language', language);
  const filter = searchFilterWithScope(conditions.filter, conditions.resourceScope);
  if (filter) params.set('filter', filter);
  if (conditions.ratingPopulation) params.set('ratingPopulation', conditions.ratingPopulation);
  if (conditions.condition) params.set('condition', JSON.stringify(conditions.condition));
  for (const [property, values] of Object.entries(conditions.facetValues))
    for (const value of values) params.append(`f.${property}`, value);
  for (const [property, range] of Object.entries(conditions.ranges ?? {}))
    params.set(`r.${property}`, JSON.stringify(range));
  if (cursor) params.set('cursor', cursor);
  return `/${locale}/search${params.size ? `?${params}` : ''}`;
}
