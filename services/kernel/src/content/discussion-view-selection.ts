import { selectedSubjects, subjectTargets, type ClassificationField } from './discussion-classification.ts';
import type { DiscussionViewSelection } from './discussion-view-schemas.ts';

export type ViewSignal = 'opening' | 'approval' | 'reply' | 'answer';

/** Only seek events that can complete a positive predicate. Absence is checked at the same time. */
export function viewSignals(
  fields: ClassificationField[],
  query: DiscussionViewSelection,
  answerMode: string,
): ViewSignal[] {
  if (query.answerStatus && query.replyStatus) return [];
  if ((query.answerStatus || query.replyStatus === 'answered') && answerMode === 'off') return [];
  if (query.emptyFieldId && !fields.some((field) => field.id === query.emptyFieldId)) return [];
  const sources = new Map(fields.flatMap((field) => field.options.map((option) => [option.id, field.source] as const)));
  const selected = query.filters?.split(',').map((id) => sources.get(id)) ?? [];
  if (selected.includes(undefined)) return [];
  const signals: ViewSignal[] = [];
  if (selected.includes('approval')) signals.push('approval');
  if (query.answerStatus === 'accepted' || query.replyStatus === 'answered') signals.push('answer');
  else if (query.replyStatus === 'unaccepted') signals.push('reply');
  else if (!signals.length || (query.match === 'any' && selected.includes('assignment'))) signals.push('opening');
  return signals;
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
