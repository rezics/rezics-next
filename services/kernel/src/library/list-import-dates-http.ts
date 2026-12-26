import { t } from 'elysia';
import { journalRevision, journalWrite, nullableJournalDate } from './progress-journal-schema.ts';
import { count, nullable, object, strings, text, uuid } from './portability-schemas.ts';

export const dateField = strings('startDate', 'finishDate');
export const dateAction = strings('adopt', 'clear');
export const precision = strings('year', 'month', 'day');
const fieldReview = object({
  field: dateField,
  sourceState: strings('missing', 'unknown', 'invalid', 'unsupported', 'value'),
  precision: nullable(precision),
  action: nullable(dateAction),
  current: nullableJournalDate,
  proposed: nullableJournalDate,
  status: strings('not-selected', 'ready', 'clear', 'already-equal', 'missing', 'unknown', 'invalid', 'unsupported'),
});
export const occurrence = object({
  sessionId: uuid,
  subjectId: uuid,
  versionSubjectId: nullable(uuid),
  startedAt: text,
  transactionId: text,
});
export const consumptionDateReview = object({
  version: text,
  sourceReviewToken: text,
  subjectId: uuid,
  occurrence,
  journalRevision,
  current: object({ startDate: nullableJournalDate, finishDate: nullableJournalDate }),
  actions: object({ startDate: t.Optional(dateAction), finishDate: t.Optional(dateAction) }),
  fields: object({ startDate: fieldReview, finishDate: fieldReview }),
});
export const consumptionDateOutcome = object({
  version: text,
  status: strings('applied', 'skipped', 'unsupported', 'stale', 'failed', 'unattempted'),
  fields: t.Array(
    object({
      field: dateField,
      status: strings(
        'applied',
        'cleared',
        'already-equal',
        'not-selected',
        'missing',
        'unknown',
        'invalid',
        'unsupported',
        'stale',
        'failed',
        'unattempted',
      ),
    }),
  ),
  receipt: nullable(journalWrite),
});
export const dateApplication = {
  outcomes: t.Array(object({ ordinal: count, ...consumptionDateOutcome.properties })),
  complete: t.Boolean(),
};
