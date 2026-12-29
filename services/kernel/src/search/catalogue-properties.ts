import { relationFacetProperty, searchFactKind, type FilterRelease } from '@rezics/filter';

// Keep at least 12 homes per full cold enrollment offer (56 + 2 keys per property).
const maxProperties = 8;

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
      (searchFactKind(property) === 'code' &&
        Object.values(release.types).some((type) => type.facets?.includes(key))) ||
      (property?.datatype === 'wikibase-item' && relationFacetProperty(release, key))
    );
  });
}
