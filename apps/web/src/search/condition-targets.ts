import type { ConditionMetadata } from './contracts/condition-metadata';

export function conditionTypeExtends(
  types: Readonly<Record<string, { bases?: readonly string[] | undefined }>>,
  type: string,
  base: string,
): boolean {
  const seen = new Set<string>();
  const visit = (candidate: string): boolean => {
    if (candidate === base) return true;
    if (seen.has(candidate)) return false;
    seen.add(candidate);
    return (types[candidate]?.bases ?? []).some(visit);
  };
  return visit(type);
}

export function conditionConceptTypeIds(metadata: Pick<ConditionMetadata, 'types'>): string[] {
  return Object.keys(metadata.types).filter((type) => conditionTypeExtends(metadata.types, type, 'skos:Concept'));
}

export function conditionConceptProperty(definition: ConditionMetadata['properties'][string] | undefined): boolean {
  return (
    definition?.datatype === 'wikibase-item' &&
    definition.relation?.group === 'classification' &&
    definition.targets?.includes('skos:Concept') === true
  );
}

/** Search only released Concept types through Semantic's existing suggestions operation. */
export function conditionConceptSuggestionFilter(metadata: Pick<ConditionMetadata, 'types'>): string | undefined {
  const types = conditionConceptTypeIds(metadata);
  return types.length ? JSON.stringify({ type: { in: types } }) : undefined;
}
