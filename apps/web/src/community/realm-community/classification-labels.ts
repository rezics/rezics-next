import type {
  DiscussionClassificationsPage,
  PublicDiscussionClassificationsPage,
  PublicDiscussionLabelsPage,
} from '@rezics/client';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { choiceIds, type ManagedFilters } from './managed-address';
import { discussionPaths } from './discussion-choices';

export type ManagedPage = (DiscussionClassificationsPage | PublicDiscussionClassificationsPage) & {
  typeLabels?: Record<string, string>;
};
type Field = ManagedPage['fields'][number];
type Value = PublicDiscussionClassificationsPage['fields'][number]['options'][number];

export type ClassificationLabel = {
  id: string;
  field: Field;
  value: string;
  subject?: { id: string; name: string; typeLabel: string; reference?: string };
  description?: string;
  path: string[];
};

type Choices = Pick<ManagedPage, 'fields' | 'subjects'>;

function visibleChoices(page: Choices, openingId?: string) {
  const { paths, subjects } = discussionPaths<Value>(page);
  const visible = page.fields.flatMap((field) => field.options.filter((option) => paths.has(option.id)));
  const ids = new Set(visible.map((item) => item.subjectId));
  if (openingId) ids.add(openingId);
  const targets = [...subjects.values()].filter((item) => ids.has(item.id));
  // One Subject can serve several fields. Only a distinct identity needs a distinguishing reference.
  const namesakes = identityPeers(
    [...targets, ...visible.flatMap((item) => (item.label ? [{ id: 'text/' + item.id, name: item.label }] : []))],
    (item) => item.id,
    (item) => [item.name],
  );
  return { paths, targets, namesakes };
}

/** Compact results show types only on collisions. An opening can also be selected for a new post. */
export function classificationTypes(page: Choices, display: 'editor' | 'compact', openingId?: string) {
  const { targets, namesakes } = visibleChoices(page, openingId);
  const shown = targets.filter((item) => display === 'editor' || namesakes.has(item.id) || item.id === openingId);
  return [...new Set(shown.map((item) => item.type))];
}

export function classificationLabels(page: ManagedPage, openingId?: string) {
  const { paths, targets, namesakes } = visibleChoices(page, openingId);
  const labels = new Map<string, ClassificationLabel>();
  const typeName = (type: string) => page.typeLabels?.[type] ?? type;
  const peers = identityPeers(
    targets,
    (item) => item.id,
    (item) => [item.name, typeName(item.type)],
  );
  const names = new Map<string, Pick<ClassificationLabel, 'value' | 'subject'>>();
  for (const { id, name, type } of targets) {
    const typeLabel = typeName(type);
    const alike = peers.get(id);
    const reference = alike && shortenIdentifier(id, alike);
    names.set(id, {
      value: namesakes.has(id) ? [name, typeLabel, reference].filter(Boolean).join(' · ') : name,
      subject: { id, name, typeLabel, ...(reference ? { reference } : {}) },
    });
  }
  const label = (item: Value) => (item.subjectId ? names.get(item.subjectId)! : { value: item.label! });
  for (const field of page.fields) {
    for (const option of field.options) {
      const path = paths.get(option.id);
      if (!path) continue;
      labels.set(option.id, {
        id: option.id,
        field,
        ...label(option),
        path: path.toReversed().map((item) => label(item).value),
        ...(option.description ? { description: option.description } : {}),
      });
    }
  }
  return labels;
}

/** The public Thread discloses only the choice, field and name, without a Subject or its type. */
export function publicClassificationLabels({ labels }: PublicDiscussionLabelsPage) {
  const peers = identityPeers(
    labels,
    (item) => item.choiceId,
    (item) => [item.fieldName, item.name],
  );
  return labels.map((item) => {
    const alike = peers.get(item.choiceId);
    const label = item.fieldName + ' › ' + item.name;
    return { ...item, label: alike ? label + ' · ' + shortenIdentifier(item.choiceId, alike) : label };
  });
}

/** Public reads omit repair slots, so visible paths alone cannot justify an empty-field filter. */
export function canFilterEmpty(field: Field, labels: Map<string, ClassificationLabel>) {
  return (
    (!('canFilterEmpty' in field) || field.canFilterEmpty) &&
    field.options.length > 0 &&
    field.options.every((option) => labels.has(option.id))
  );
}

export function fieldDirectory(page: ManagedPage, fieldId?: string) {
  const labels = classificationLabels(page);
  const fields = page.fields.flatMap((field) => {
    const choices = field.options.flatMap((option) => labels.get(option.id) ?? []);
    if (!choices.length) return [];
    const parents = new Set(
      field.options.flatMap((item) => (item.parentId && labels.has(item.id) ? [item.parentId] : [])),
    );
    return [{ field, choices, parents, empty: canFilterEmpty(field, labels) }];
  });
  const selected = fields.find(({ field }) => field.id === fieldId);
  if (fieldId !== undefined && !selected) return;
  return { fields, selected };
}

/** A saved parent can temporarily have no visible children. Preserve the reader's choice while it is selected. */
export function canIncludeDescendants(query: ManagedFilters, ids: string[], labels: Map<string, ClassificationLabel>) {
  const retained = query.descendants ? choiceIds(query.filters) : [];
  return ids.some(
    (id) =>
      retained.includes(id) ||
      labels.get(id)?.field.options.some((child) => child.parentId === id && labels.has(child.id)),
  );
}

/** Removing a chip and choosing a sibling both start a fresh window in this selection. */
export function withChoices(query: ManagedFilters, ids: string[], labels: Map<string, ClassificationLabel>) {
  const next = { ...query };
  delete next.cursor;
  if (ids.length) next.filters = ids.join(',');
  else delete next.filters;
  if (ids.length < 2) delete next.match;
  if (!canIncludeDescendants(query, ids, labels)) delete next.descendants;
  return next;
}

/** A directory shortcut replaces just its own field, preserving the linked opening and other conditions. */
export function chooseInField(
  query: ManagedFilters,
  option: ClassificationLabel,
  labels: Map<string, ClassificationLabel>,
) {
  const original = choiceIds(query.filters);
  const keys = original.filter((id) => labels.get(id)?.field.id !== option.field.id);
  if (keys.length >= 32) return undefined;
  // Keep a current link byte-stable, even if another field was selected after this one.
  const ids = original.includes(option.id)
    ? original.filter((id) => id === option.id || labels.get(id)?.field.id !== option.field.id)
    : [...keys, option.id];
  const next = withChoices(query, ids, labels);
  if (next.emptyFieldId === option.field.id) delete next.emptyFieldId;
  return next;
}

export function fullLabel(label: ClassificationLabel) {
  return [label.field.name, ...label.path].join(' › ');
}
