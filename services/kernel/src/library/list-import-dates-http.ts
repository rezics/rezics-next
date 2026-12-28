import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import { journalRevision, journalWrite, nullableJournalDate } from './progress-journal-schema.ts';
import { count, nullable, object, strings, text, uuid } from './portability-schemas.ts';

export function importDateSchemas() {
  return memoizedValue(importDateSchemas, buildImportDateSchemas);
}

function buildImportDateSchemas() {
  const dateField = strings('startDate', 'finishDate');
  const dateAction = strings('adopt', 'clear');
  const precision = strings('year', 'month', 'day');
  const fieldReview = object({
    field: dateField,
    sourceState: strings('missing', 'unknown', 'invalid', 'unsupported', 'value'),
    precision: nullable(precision),
    action: nullable(dateAction),
    current: nullableJournalDate,
    proposed: nullableJournalDate,
    status: strings('not-selected', 'ready', 'clear', 'already-equal', 'missing', 'unknown', 'invalid', 'unsupported'),
  });
  const occurrence = object({
    sessionId: uuid,
    subjectId: uuid,
    versionSubjectId: nullable(uuid),
    startedAt: text,
    transactionId: text,
  });
  const consumptionDateReview = object({
    version: text,
    sourceReviewToken: text,
    subjectId: uuid,
    occurrence,
    journalRevision,
    current: object({ startDate: nullableJournalDate, finishDate: nullableJournalDate }),
    actions: object({ startDate: t.Optional(dateAction), finishDate: t.Optional(dateAction) }),
    fields: object({ startDate: fieldReview, finishDate: fieldReview }),
  });
  const consumptionDateOutcome = object({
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
  const dateApplication = {
    outcomes: t.Array(object({ ordinal: count, ...consumptionDateOutcome.properties })),
    complete: t.Boolean(),
  };

  return { dateField, dateAction, precision, consumptionDateReview, consumptionDateOutcome, dateApplication };
}
