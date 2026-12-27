import { selectedSubjects, subjectTargets, type ClassificationField } from './discussion-classification.ts';
import type { DiscussionViewSelection } from './discussion-view-schemas.ts';

/** Direct publications have no answers, approval evidence, stable negative proofs or future reply state. */
export function publicationSelection(fields: ClassificationField[], query: DiscussionViewSelection) {
  if (query.query || query.descendants || query.emptyFieldId || query.answerStatus || 'replyStatus' in query)
    return false;
  const choices = query.filters?.split(',') ?? [];
  const assignments = new Set(
    fields.flatMap((field) => (field.source === 'assignment' ? field.options.map((value) => value.id) : [])),
  );
  return choices.every((id) => assignments.has(id));
}

export function selectionSubjects(fields: ClassificationField[], query: DiscussionViewSelection) {
  const ids = selectedSubjects(fields, query.filters?.split(',') ?? []);
  if (query.subjectId) ids.push(query.subjectId);
  if (query.emptyFieldId) ids.push(...subjectTargets(fields.filter((field) => field.id === query.emptyFieldId)));
  return [...new Set(ids)];
}

/** Each matching publication necessarily contains at least one of these keys. */
export function enrollmentKeys(query: DiscussionViewSelection, boardId: string) {
  if (query.subjectId) return [query.subjectId];
  if (!query.filters) return [boardId];
  const choices = query.filters.split(',');
  return query.match === 'any' ? choices : choices.slice(0, 1);
}
