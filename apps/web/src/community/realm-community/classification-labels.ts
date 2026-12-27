import type { DiscussionClassificationsPage, PublicDiscussionClassificationsPage } from '@rezics/client';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { discussionPaths } from './discussion-choices';

export type ManagedPage = DiscussionClassificationsPage | PublicDiscussionClassificationsPage;
type Field = ManagedPage['fields'][number];
type Value = PublicDiscussionClassificationsPage['fields'][number]['options'][number];

export type ClassificationLabel = {
  id: string;
  field: Field;
  value: string;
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
      labels.set(option.id, { id: option.id, field, value: label(option), path: path.toReversed().map(label) });
    }
  }
  return labels;
}

export function fullLabel(label: ClassificationLabel) {
  return [label.field.name, ...label.path].join(' › ');
}
