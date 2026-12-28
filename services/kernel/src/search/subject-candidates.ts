import { facetProperties, relationFacetProperty, type FilterRelease } from '@rezics/filter';

/** Candidate and relation limits shared by Search readers and the native Semantic producer. */
export const MAX_RELATION_FACET_VALUES = 128;
export const MAX_RELATION_FACET_PROBES = 256;
export const BOOK_KEYWORD_PREFIX_LIMIT = 8;

export const SUBJECT_CANDIDATE_BATCH = 256;

// Two full reads, each charging membership and disclosure, share 600 candidates.
// Ordered owner turns keep the separate 100-reference preparation limit.
export const COLLECTION_CANDIDATE_BATCH = 150;

/** Only declared item facets and ordinary dates can use this presentation cut. */
export function titleCardFields(release: FilterRelease, properties: readonly string[]) {
  if (!properties.length || properties.length > 4 || new Set(properties).size !== properties.length) return;
  const facets = new Set(facetProperties(release, ['schema:Book']));
  const items = new Set<string>();
  const dates: string[] = [];
  for (const property of properties) {
    const definition = release.properties[property];
    if (definition?.datatype === 'wikibase-item' && facets.has(property) && relationFacetProperty(release, property))
      items.add(property);
    else if (definition?.datatype === 'time' && !definition.relation) dates.push(property);
    else return;
  }
  if (items.size) return { items, dates };
}

/** Run the ordinary selection repair after the caller has released its closing snapshot. */
export class BookAnchorSelectionPending extends Error {
  constructor(readonly repair: () => Promise<never>) {
    super('Book candidate selection is pending');
  }
}
