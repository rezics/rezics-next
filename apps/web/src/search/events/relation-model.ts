import { pickText } from '@rezics/composition';
import type { EventRelation, EventRelationFilter } from '@rezics/filter';
import type { ConditionMetadata } from '../contracts/condition-metadata';
import { conditionTypeExtends } from '../condition-targets';

export type EventProperty = { id: string; label: string; targets: string[] };

export function releasedTargets(metadata: ConditionMetadata, targets: readonly string[]) {
  return Object.keys(metadata.types).filter((key) =>
    targets.some((base) => conditionTypeExtends(metadata.types, key, base)),
  );
}

/** Projection only. The server re-admits every operand against the active release and Context. */
export function eventProperties(metadata: ConditionMetadata, locale: string, terms: readonly EventProperty[]) {
  const properties = new Map<string, EventProperty>();
  for (const [type, definition] of Object.entries(metadata.types)) {
    if (!conditionTypeExtends(metadata.types, type, 'schema:Event')) continue;
    for (const id of definition.facets ?? []) {
      const property = metadata.properties[id];
      if (!property?.relation || property.datatype !== 'wikibase-item' || !property.targets?.length) continue;
      const label = pickText(property.labels ?? {}, locale).text || id;
      properties.set(id, { id, label, targets: [...property.targets] });
    }
  }
  const validTargets = new Set(Object.keys(metadata.types));
  for (const definition of Object.values(metadata.types)) {
    for (const base of definition.bases ?? []) validTargets.add(base);
  }
  for (const { id, label, targets } of terms) {
    const admitted = targets.filter((target) => validTargets.has(target));
    if (admitted.length && !properties.has(id)) properties.set(id, { id, label, targets: admitted });
  }
  return [...properties.values()];
}

export type PropertyTargets = {
  id: string;
  label: string;
  targets: Map<string, { name: string; roles: Map<string, string> }>;
};

/** These suggestions never leave the already disclosed page, even for a story participant's role. */
export function disclosedProperties(choices: readonly EventRelation[]) {
  const properties = new Map<string, PropertyTargets>();
  for (const { property, propertyLabel, subjectId, name, role } of choices) {
    let entry = properties.get(property);
    if (!entry) {
      entry = { id: property, label: propertyLabel || property, targets: new Map() };
      properties.set(property, entry);
    }
    const target = entry.targets.get(subjectId) ?? { name, roles: new Map<string, string>() };
    if (property === 'wdt:P710' && role) target.roles.set(role.subjectId, role.name);
    entry.targets.set(subjectId, target);
  }
  return properties;
}

export function sameRelation(a: EventRelationFilter, b: EventRelationFilter) {
  return (
    a.property === b.property &&
    a.role === b.role &&
    a.concept?.scheme === b.concept?.scheme &&
    !!a.concept?.includeChildren === !!b.concept?.includeChildren &&
    a.in.length === b.in.length &&
    a.in.every((id) => b.in.includes(id))
  );
}
