import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import { importDateSchemas } from './list-import-dates-http.ts';
import { listImportSchemas } from './list-import-http.ts';
import { MAL_LIMITS } from './list-import-mal-parser.ts';
import { MAL_LABEL_LIMITS } from './list-import-mal-tags.ts';
import { importProgressSchemas } from './list-import-progress-http.ts';
import {
  type ObjectResponse,
  count,
  limits,
  nullable,
  nullableText,
  object,
  strings,
  text,
  uuid,
} from './portability-schemas.ts';
import { journalRevision, journalWrite, nullableJournalDate } from './progress-journal-schema.ts';

export function malImportSchemas() {
  return memoizedValue(malImportSchemas, buildMalImportSchemas);
}

function buildMalImportSchemas() {
  const {
    disposition,
    entryBaseline,
    labelIdentity,
    labelTarget,
    questionFields,
    scaleFields,
    scoreDisposition,
    voteGuard,
  } = listImportSchemas();
  const { dateAction, dateField, precision } = importDateSchemas();
  const { progressMeasures, progressPlan, progressResult } = importProgressSchemas();

  const kind = strings('missing', 'unknown', 'invalid', 'zero', 'value');
  const value = object({
    kind,
    raw: t.Optional(text),
    value: t.Optional(t.Union([text, t.Number()])),
    precision: t.Optional(precision),
  });
  const score = object({
    ...value.properties,
    scale: object({ min: t.Literal(1), max: t.Literal(10), step: t.Literal(1) }),
  });
  const action = strings('adopt', 'clear');
  const vote = nullable(object({ units: nullable(count), revision: count, at: text }));
  const scoreReview = object({
    action,
    source: score,
    sourceSupport: object({
      status: strings('owner-selection-required', 'no-source-vote'),
      reason: strings(
        'native-units-require-explicit-selection',
        'source-score-outside-integer-1-through-10',
        'source-zero-means-no-rating',
        'source-score-absent',
      ),
    }),
    conversion: t.Literal('owner-selected-not-exact'),
    question: object({ ...questionFields, scale: object(scaleFields) }),
    units: nullable(count),
    replaceCurrent: t.Boolean(),
    support: object({ status: strings('supported', 'unsupported'), reason: nullableText }),
    baseline: object({
      state: strings('present', 'cleared', 'absent'),
      units: nullable(count),
      revision: nullable(count),
      at: nullableText,
    }),
    guard: t.Optional(voteGuard),
    admission: t.Union([
      object({ status: t.Literal('conditional'), reason: t.Null() }),
      object({
        status: t.Literal('unavailable'),
        reason: t.Literal('conditional-vote-admission-unavailable'),
        missingGuard: t.Literal('question-revision-and-target-identity-and-current-vote-revision'),
      }),
    ]),
  });

  const tagEvidence = object({
    kind: strings('missing', 'empty', 'unknown', 'invalid', 'unsupported', 'supported'),
    raw: t.Optional(text),
    grammar: t.Literal('mal-comma-v1'),
    values: t.Array(object({ index: count, raw: text, value: text, duplicateOf: nullable(count) })),
    reason: nullableText,
  });
  const labelReview = object({
    evidence: tagEvidence,
    sourceDigest: text,
    selectionDigest: text,
    selections: t.Array(
      object({
        value: count,
        sourceValue: nullableText,
        target: nullable(labelTarget),
        status: strings('ready', 'duplicate', 'invalid', 'collision', 'unavailable', 'unsupported'),
        reason: nullableText,
      }),
    ),
  });
  const labelOutcomes = t.Array(
    object({
      value: count,
      status: strings('accepted', 'unchanged', 'stale', 'unsupported', 'failed'),
      labelId: nullable(uuid),
      assignment: nullable(labelIdentity),
      reason: nullableText,
    }),
  );
  const fieldReview = object({
    action: nullable(dateAction),
    status: strings('already-equal', 'ready', 'conflict', 'unsupported', 'unknown', 'not-selected', 'clear'),
    sourceKind: kind,
    current: nullableJournalDate,
    proposed: nullableJournalDate,
    comparison: nullable(strings('same', 'different')),
  });
  const dateReview = object({
    version: text,
    importReviewVersion: text,
    target: uuid,
    occurrence: object({ sessionId: uuid, versionSubjectId: nullable(uuid), profilePinDigest: text }),
    journalRevision,
    profileCurrent: t.Boolean(),
    startDate: fieldReview,
    finishDate: fieldReview,
  });
  const dateOutcome = object({
    row: count,
    version: text,
    status: disposition,
    reason: nullableText,
    fields: t.Array(
      object({
        field: dateField,
        status: strings('applied', 'already-equal', 'unknown', 'unsupported', 'not-selected', 'stale', 'failed'),
      }),
    ),
    receipt: nullable(journalWrite),
  });
  const observation = {
    target: nullable(uuid),
    state: nullableText,
    binding: nullable(object({ subject: uuid, route: count, source: text, externalId: text })),
    source: nullable(object({ release: text, epoch: text, acceptingType: text })),
    current: entryBaseline,
  };
  const review = object({
    ...observation,
    version: text,
    skip: t.Boolean(),
    replace: t.Boolean(),
    conflict: t.Boolean(),
    unsupported: nullableText,
    score: t.Optional(scoreReview),
    labels: t.Optional(labelReview),
    fingerprint: text,
    progress: t.Optional(progressPlan),
  });
  const outcome = object({
    row: count,
    status: scoreDisposition,
    applied: t.Array(text),
    retained: t.Array(text),
    reason: nullableText,
    score: t.Optional(object({ action: nullable(action), status: scoreDisposition, reason: nullableText, vote })),
    labels: t.Optional(labelOutcomes),
    remainingLabels: t.Optional(t.Array(count)),
    progress: t.Optional(progressResult),
  });
  const row = object({
    index: count,
    kind: strings('anime', 'manga'),
    title: text,
    identifier: object({ namespace: text, source: text, value: text }),
    status: value,
    role: nullableText,
    score,
    dates: t.Record(text, value),
    notes: value,
    tags: value,
    repeats: value,
    privacy: value,
    timestamps: t.Record(text, value),
    fields: t.Record(text, text),
    retained: t.Array(object({ field: text, reason: text })),
    ...observation,
    match: strings('unmatched', 'unavailable', 'matched', 'already-matched'),
    tagEvidence,
    candidates: t.Array(object({ subjectId: uuid })),
    review: nullable(review),
    scoreReviewState: nullable(strings('observations-match', 'stale', 'unavailable')),
    currentScoreVote: vote,
    outcome: nullable(outcome),
    dateReview: nullable(dateReview),
    dateOutcome: nullable(dateOutcome),
    labelOutcomes,
    progressMeasures,
    progress: nullable(progressResult),
  });
  const malPage: ObjectResponse = object({
    id: uuid,
    canceled: t.Boolean(),
    total: count,
    rows: t.Array(row, { maxItems: MAL_LIMITS.page }),
    sourcePath: text,
    next: nullable(count),
    limits: limits(MAL_LIMITS),
    labelLimits: limits(MAL_LABEL_LIMITS),
  });
  const application = { id: uuid, remaining: t.Array(count), stopped: t.Boolean() };
  const malApplication = object({ ...application, outcomes: t.Array(outcome) });
  const malDateApplication = object({ ...application, outcomes: t.Array(dateOutcome) });

  return { malPage, malApplication, malDateApplication };
}
