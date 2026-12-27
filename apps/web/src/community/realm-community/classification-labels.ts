import type { DiscussionClassificationsPage, PublicDiscussionClassificationsPage } from '@rezics/client';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { choiceIds, type ManagedFilters } from './managed-address';
import { discussionPaths } from './discussion-choices';

export type ManagedPage = DiscussionClassificationsPage | PublicDiscussionClassificationsPage;
type Field = ManagedPage['fields'][number];
type Value = PublicDiscussionClassificationsPage['fields'][number]['options'][number];

export type ClassificationLabel = {
  id: string;
  field: Field;
  value: string;
  description?: string;
  path: string[];
};

export function classificationLabels(page: ManagedPage) {
  const { paths, subjects } = discussionPaths<Value>(page);
  const labels = new Map<string, ClassificationLabel>();
  const label = (option: Value) => {
    if (!option.subjectId) return option.label!;
    const subject = subjects.get(option.subjectId)!;
    const peers = page.subjects.filter((other) => other.name === subject.name).map((other) => other.id);
    const ambiguous =
      peers.length > 1 || page.fields.some((field) => field.options.some((item) => item.label === subject.name));
    if (!ambiguous) return subject.name;
    return [subject.name, subject.type, shortenIdentifier(subject.id, peers)].join(' · ');
  };
  for (const field of page.fields) {
    for (const option of field.options) {
      const path = paths.get(option.id);
      if (!path) continue;
      labels.set(option.id, {
        id: option.id,
        field,
        value: label(option),
        path: path.toReversed().map(label),
        ...(option.description ? { description: option.description } : {}),
      });
    }
  }
  return labels;
}

/** Removing a chip and choosing a sibling both start a fresh window in this selection. */
export function withChoices(query: ManagedFilters, ids: string[], labels: Map<string, ClassificationLabel>) {
  const next = { ...query };
  delete next.cursor;
  if (ids.length) next.filters = ids.join(',');
  else delete next.filters;
  if (ids.length < 2) delete next.match;
  if (!ids.some((id) => labels.get(id)?.field.options.some((child) => child.parentId === id && labels.has(child.id))))
    delete next.descendants;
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
