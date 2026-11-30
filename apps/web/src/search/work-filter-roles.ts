import { facetProperties, type FilterDocument } from '@rezics/filter';
import type { ConditionMetadata } from './contracts/condition-metadata';

const bookRoles = ['schema:author', 'schema:illustrator', 'schema:publisher'];
const screenRoles = ['wdt:P725', 'schema:director', 'schema:actor', 'schema:productionCompany'];
const gameRoles = ['wdt:P178', 'schema:publisher', 'schema:director', 'wdt:P725'];

export const quickWorkTypes = ['schema:Book', 'schema:TVSeries', 'schema:Movie', 'schema:VideoGame'] as const;

/** Keep only credits admitted as searchable facets by this Type and its bases. */
function workFilterRoles(type: string, bases: readonly string[], installed: readonly string[]) {
  const family = [type, ...bases];
  const roles = family.some((id) => ['schema:Book', 'schema:BookSeries', 'schema:ComicSeries'].includes(id))
    ? bookRoles
    : family.some((id) => ['schema:VideoGame', 'wd:Q689445'].includes(id))
      ? gameRoles
      : family.some((id) => ['schema:Movie', 'schema:TVSeries', 'schema:TVSeason', 'schema:Episode'].includes(id))
        ? screenRoles
        : [];
  return roles.filter((property) => installed.includes(property));
}

export function availableWorkRoles(metadata: ConditionMetadata, type: string | undefined) {
  if (!type || !metadata.types[type]) return [];
  const admitted = facetProperties(metadata, [type]);
  return workFilterRoles(type, metadata.types[type].bases ?? [], admitted).filter((id) => {
    const property = metadata.properties[id];
    return property?.datatype === 'wikibase-item' && property.targets?.length;
  });
}

/** The sidebar catalogue uses a positive type condition. More complex expressions keep their own meaning. */
export function catalogueWorkScope(condition?: FilterDocument, kinds?: readonly string[]) {
  const types = condition && 'type' in condition ? condition.type.in : undefined;
  if (types && kinds?.length) return types.filter((type) => kinds.includes(type));
  return types ?? kinds;
}

export function sharedWorkRoles(metadata: ConditionMetadata, types: readonly string[]) {
  const [first, ...rest] = types.map((type) => availableWorkRoles(metadata, type));
  return first?.filter((role) => rest.every((roles) => roles.includes(role))) ?? [];
}

/** Show selected credits that another domain or role would otherwise hide. */
export function otherSelectedWorkRoles(facets: Record<string, string[]>, role: string | undefined) {
  return [...new Set([...bookRoles, ...screenRoles, ...gameRoles])].filter(
    (key) => key !== role && facets[key]?.length,
  );
}
