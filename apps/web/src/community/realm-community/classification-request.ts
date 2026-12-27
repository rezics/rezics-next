import * as v from 'valibot';
import { id } from './discussion-policy-schema';
import { directoryPosition } from './linked-subject-address';
import { validChoiceIds, validManagedQuery } from './managed-address';

export const cursor = v.pipe(v.string(), v.regex(directoryPosition));
const yes = v.exactOptional(v.literal('yes'));

export const classificationSelection = {
  fieldsOnly: yes,
  query: v.exactOptional(v.pipe(v.string(), v.check(validManagedQuery))),
  filters: v.exactOptional(v.pipe(v.string(), v.maxLength(1183), v.check(validChoiceIds))),
  descendants: yes,
  match: v.exactOptional(v.literal('any')),
  questionsOnly: yes,
  answerStatus: v.exactOptional(v.picklist(['accepted', 'no-accepted-answer'])),
  sort: v.exactOptional(v.picklist(['newest', 'oldest'])),
  emptyFieldId: v.exactOptional(id),
  subjectId: v.exactOptional(id),
  cursor: v.exactOptional(cursor),
};

/** A directory or exact Thread request cannot silently discard a result predicate. */
export function singleClassificationRead(value: { fieldsOnly?: 'yes'; threadId?: string }) {
  if (!value.fieldsOnly && !value.threadId) return true;
  return Object.keys(value).filter((key) => key in classificationSelection || key === 'threadId').length === 1;
}

export function matchesAcceptance(
  page: { supportsAnswerStatus: boolean; discussions: readonly { hasAcceptedAnswer?: true }[] },
  status: 'accepted' | 'no-accepted-answer' | undefined,
) {
  if (!page.supportsAnswerStatus && status) return false;
  return page.discussions.every((row) =>
    row.hasAcceptedAnswer ? page.supportsAnswerStatus && status !== 'no-accepted-answer' : status !== 'accepted',
  );
}

export function fieldsAlone(page: {
  coverage: string;
  supportsAnswerStatus: boolean;
  discussions: readonly unknown[];
  nextCursor: string | null;
}) {
  return (
    page.coverage === 'current' && !page.supportsAnswerStatus && !page.discussions.length && page.nextCursor === null
  );
}
