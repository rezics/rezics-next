import { EVENT_TEMPORAL_PROPERTIES, relationFacetProperty, searchFactKind, type FilterRelease } from '@rezics/filter';
import { memoizedValue } from '../memoized.ts';

// Keep at least 12 homes per full cold enrollment offer (56 + 2 keys per property).
const maxProperties = 8;

// The remaining Event relationships and qualifier roles are resolved by the selected native read.
export const EVENT_INDEX_RELATIONS = ['rezics:eventKind', 'wdt:P710', 'wdt:P921'] as const;

export function defaultCatalogueProperties() {
  return memoizedValue(defaultCatalogueProperties, () =>
    Object.freeze(['rezics:characterCount', ...EVENT_TEMPORAL_PROPERTIES, ...EVENT_INDEX_RELATIONS].sort()),
  );
}

export function isCataloguePropertyList(value: unknown): value is readonly string[] {
  if (!Array.isArray(value) || !value.length || value.length > maxProperties) return false;
  for (let i = 0; i < value.length; i++) {
    const key = value[i];
    if (typeof key !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]*:[A-Za-z0-9_-]{1,96}$/.test(key)) return false;
    if (i && value[i - 1] >= key) return false;
  }
  return true;
}

/** A release can omit a configured operand. Only the admitted subset enters the immutable definition. */
export function publishedCatalogueProperties(release: FilterRelease, requested: readonly string[]) {
  if (!isCataloguePropertyList(requested)) throw new TypeError('Invalid catalogue property list');
  return requested.filter((key) => {
    const property = release.properties[key];
    return (
      property?.datatype === 'quantity' ||
      (property?.datatype === 'time' && EVENT_TEMPORAL_PROPERTIES.some((temporal) => temporal === key)) ||
      (searchFactKind(property) === 'code' &&
        Object.values(release.types).some((type) => type.facets?.includes(key))) ||
      (property?.datatype === 'wikibase-item' && relationFacetProperty(release, key))
    );
  });
}
