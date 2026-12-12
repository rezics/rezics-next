import { parsePublicPageFilter, pickText, typeListFilter } from '@rezics/composition';
import { facetProperties, FILTER_LIMITS, validateFilter, type FilterDocument } from '@rezics/filter';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { conditionTypeExtends } from '../../../search/condition-concept-model';
import { conditionChoiceLabels, type ConditionMetadata } from '../../../search/condition-editor-model';
import { isZoneSubjectId } from '../../../zones/destinations';

export function listProperties(metadata: ConditionMetadata, types: string[], locale: string) {
  const choices = facetProperties(metadata, types).flatMap((value) => {
    const property = metadata.properties[value];
    if (property?.datatype !== 'wikibase-item' || !property.targets?.length) return [];
    if (property.targets.length > FILTER_LIMITS.in || property.targets.some((id) => !metadata.types[id])) return [];
    return [{ value, label: pickText(property.labels ?? {}, locale).text || value }];
  });
  return conditionChoiceLabels(choices).map(({ value, label }) => ({
    value,
    label,
    targets: metadata.properties[value]!.targets!,
  }));
}

type ListProperty = ReturnType<typeof listProperties>[number];

export function matchesListProperty(
  metadata: ConditionMetadata,
  property: ListProperty,
  item: Pick<EntityPickerSubject, 'id' | 'types'>,
) {
  const primary = item.types[0];
  const definition = metadata.properties[property.value];
  return (
    !!primary &&
    !!metadata.types[primary] &&
    isZoneSubjectId(item.id) &&
    definition?.datatype === 'wikibase-item' &&
    definition.targets?.some((target) => conditionTypeExtends(metadata.types, primary, target)) === true
  );
}

/** Only direct conjuncts are independently editable. Keep nested groups and qualified selections intact. */
export function listConditions(value: string | undefined) {
  if (!value) return [];
  try {
    const filter = parsePublicPageFilter(JSON.parse(value));
    return 'and' in filter ? filter.and : [filter];
  } catch {
    return null;
  }
}

export function exactItem(condition: FilterDocument) {
  if (!('statement' in condition)) return;
  const statement = condition.statement;
  if (
    !('in' in statement) ||
    statement.in.length !== 1 ||
    statement.qualifiers ||
    statement.concept ||
    statement.inverse
  )
    return;
  return { property: statement.property, id: statement.in[0]! };
}

/** Admit the complete planned intersection, but store only the authored restrictions in Puck's field. */
export function editListConditions(
  metadata: ConditionMetadata,
  types: string[],
  conditions: readonly FilterDocument[],
  index: number,
  selection?: { property: ListProperty; item: Pick<EntityPickerSubject, 'id' | 'types'> },
): string | null {
  if (!Number.isInteger(index) || index < 0 || index > conditions.length) return null;
  const next = [...conditions];
  const current = next[index];
  const original = current && exactItem(current);
  if (current && !original) return null;
  if (selection) {
    const { property, item } = selection;
    if (!matchesListProperty(metadata, property, item)) return null;
    if (original && original.property !== property.value) return null;
    if (
      next.some((condition, position) => {
        const existing = exactItem(condition);
        return position !== index && existing?.property === property.value && existing.id === item.id;
      })
    )
      return null;
    next[index] = { statement: { property: property.value, in: [item.id] } };
  } else {
    if (!current) return null;
    next.splice(index, 1);
  }
  if (!next.length) return '';
  const filter = next.length === 1 ? next[0]! : { and: next };
  try {
    if (validateFilter(typeListFilter(types, filter), metadata).length) return null;
    return JSON.stringify(filter, null, 2);
  } catch {
    return null;
  }
}
