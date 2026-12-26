import { t } from 'elysia';
import { profilePinSchema } from './entry-personal-schema.ts';
import { ANILIST_LIMITS } from './list-import-anilist-parser.ts';
import {
  consumptionDateReview,
  consumptionDateOutcome,
  dateField,
  dateApplication,
  occurrence,
} from './list-import-dates-http.ts';
import {
  entryBaseline,
  labelIdentity,
  questionFields,
  scaleFields,
  scoreDisposition,
  voteGuard,
} from './list-import-http.ts';
import { retainedMetadataReviews } from './list-import-metadata-http.ts';
import { profileBinding, progressMeasures, progressPlan, progressResult } from './list-import-progress-http.ts';
import {
  responseSchemas,
  count,
  nullable,
  nullableText,
  object,
  strings,
  text,
  uuid as id,
} from './portability-schemas.ts';
import { journalRevision, nullableJournalDate } from './progress-journal-schema.ts';

const closed = { additionalProperties: false } as const;
export const aniListReviewInput = object({
  subjectId: t.Optional(id),
  skip: t.Optional(t.Boolean()),
  fields: t.Array(t.String({ maxLength: 100 }), { maxItems: 30, uniqueItems: true }),
  replace: t.Optional(t.Boolean()),
  score: t.Optional(
    t.Union([
      t.Object(
        {
          action: t.Literal('vote'),
          questionId: id,
          questionRevision: t.Integer({ minimum: 1 }),
          units: t.Integer({ minimum: 0, maximum: 20 }),
        },
        closed,
      ),
      t.Object({ action: t.Literal('clear'), questionId: id, questionRevision: t.Integer({ minimum: 1 }) }, closed),
    ]),
  ),
  progress: t.Optional(
    t.Object(
      {
        occurrence: t.Union([
          t.Object({ kind: t.Literal('existing'), sessionId: id }, closed),
          t.Object({ kind: t.Literal('start'), primaryUnit: t.String({ minLength: 1, maxLength: 128 }) }, closed),
        ]),
        measures: t.Array(
          t.Object(
            {
              field: t.String({ minLength: 1, maxLength: 100 }),
              action: t.Union([t.Literal('adopt'), t.Literal('clear')]),
              replace: t.Optional(t.Boolean()),
            },
            closed,
          ),
          { minItems: 1, maxItems: 8 },
        ),
      },
      closed,
    ),
  ),
});
const evidence = t.Record(text, t.Unknown());
const validity = strings('valid', 'unknown', 'invalid');
const source = object({
  evidence,
  group: nullable(evidence),
  identifiers: t.Array(object({ source: strings('anilist', 'myanimelist'), externalId: text })),
  fields: t.Array(object({ field: text, validity, reason: text })),
  scoreLexeme: t.Optional(text),
});
const match = object({
  state: strings('matched', 'ambiguous', 'unmatched', 'unavailable'),
  candidates: t.Array(id),
  fingerprint: text,
});
const observation = nullable(
  object({
    subjectId: id,
    epoch: text,
    pin: nullable(profilePinSchema()),
    proposedState: nullableText,
    current: entryBaseline,
    states: t.Array(object({ id: text, role: t.Optional(text) })),
  }),
);
const question = object({ ...questionFields, ...scaleFields, lifecycleRevision: count });
const voteIdentity = {
  requestedTargetId: id,
  countingTargetId: id,
  sourceEpoch: text,
  review: voteGuard,
  measurement: object({ questionId: id, revision: count, ...scaleFields }),
};
const recordedVote = {
  ...voteIdentity,
  originalTargetId: id,
  revision: count,
  countedRevision: count,
  changedAt: text,
  transactionId: text,
};
const vote = t.Union([
  object({ ...voteIdentity, state: t.Literal('absent') }),
  object({ ...recordedVote, state: t.Literal('counted'), units: count }),
  object({ ...recordedVote, state: t.Literal('clear'), units: t.Null() }),
]);
const unavailable = object({ status: t.Literal('unavailable'), reason: text });
const score = object({
  source: object({
    present: t.Literal(true),
    value: t.Unknown(),
    lexeme: nullableText,
    scale: nullableText,
    validity,
    reason: text,
  }),
  action: strings('vote', 'clear'),
  units: nullable(count),
  conversion: t.Literal('owner-selected-native-units'),
  native: object({
    availability: strings('available', 'unavailable'),
    reason: t.Optional(text),
    guard: t.Optional(voteGuard),
    question,
    target: object({ subjectId: id, identityEpoch: text, matchFingerprint: text }),
    currentVote: t.Union([object({ status: t.Literal('current'), vote }), unavailable]),
    commandKey: text,
    consentKey: text,
    consented: t.Boolean(),
  }),
});
const requester = { clientId: text, requestedBy: nullableText };
const review = object({
  id,
  match,
  observation,
  input: aniListReviewInput,
  commandKey: text,
  ...requester,
  sourceFingerprint: text,
  progress: t.Optional(progressPlan),
  score: t.Optional(score),
});
const outcome = object({
  ordinal: count,
  status: scoreDisposition,
  retained: t.Array(text),
  score: t.Optional(object({ status: scoreDisposition, reason: t.Optional(text) })),
  progress: t.Optional(progressResult),
});

const labelValue = object({
  key: text,
  value: text,
  origin: strings('customLists', 'customContainer'),
  member: t.Boolean(),
});
const labelState = strings('missing', 'unknown', 'invalid', 'empty', 'available', 'unsupported', 'oversized');
const labelEvidence = object({
  membership: labelState,
  grouping: text,
  values: t.Array(labelValue),
  selectable: t.Array(labelValue),
  tagEvidence: object({ entry: labelState, media: labelState, membership: t.Literal('unavailable') }),
  tags: labelState,
  reason: text,
});
const labelReview = object({
  id,
  sourceDigest: text,
  subjectId: id,
  identityEpoch: text,
  matchFingerprint: text,
  ...requester,
  items: t.Array(
    object({
      ...labelValue.properties,
      target: t.Union([object({ label: labelIdentity }), object({ name: text, primary: count })]),
      createKey: text,
      assignKey: text,
    }),
  ),
});
const labelOutcome = object({
  key: text,
  status: strings('applied', 'unchanged', 'stale', 'capacity', 'failed', 'pending'),
  label: t.Optional(labelIdentity),
  assignment: t.Optional(labelIdentity),
  reason: t.Optional(text),
});
const labelWork = object({
  createStarted: t.Optional(t.Boolean()),
  assignStarted: t.Optional(t.Boolean()),
  label: t.Optional(labelIdentity),
  outcome: t.Optional(labelOutcome),
});
const dateBinding = {
  sourceFingerprint: text,
  matchFingerprint: text,
  profileDigest: text,
  occurrenceProfileBinding: profilePinSchema(),
};
const dateIntent = object({
  version: text,
  fields: t.Array(dateField),
  nativeRequestKey: text,
  patch: nullable(
    object({
      revision: journalRevision,
      startDate: t.Optional(nullableJournalDate),
      finishDate: t.Optional(nullableJournalDate),
    }),
  ),
  admissionIdentity: object({
    provider: t.Literal('anilist'),
    importId: id,
    ordinal: count,
    sourceReviewToken: text,
    dateReviewVersion: text,
    subjectId: id,
    occurrence,
    ...dateBinding,
    ...requester,
  }),
  outcome: t.Optional(consumptionDateOutcome),
});
const row = object({
  ordinal: count,
  source,
  review: t.Optional(review),
  started: t.Optional(t.Boolean()),
  outcome: t.Optional(outcome),
  currentScore: nullable(t.Union([object({ status: t.Literal('current'), question, vote }), unavailable])),
  labelEvidence,
  labelReview: t.Optional(labelReview),
  labelWork: t.Optional(t.Record(text, labelWork)),
  match,
  proposal: observation,
  progressMeasures,
  progress: nullable(progressResult),
  consumptionDateReview: nullable(consumptionDateReview),
  consumptionDateIntent: t.Optional(dateIntent),
  consumptionDateOutcome: nullable(consumptionDateOutcome),
  metadataReviews: retainedMetadataReviews,
});
export const aniListResponses = responseSchemas({
  page: object({
    header: object({
      document: t.Union([evidence, t.Array(evidence)]),
      rawUpload: text,
      scoreFormat: nullableText,
      count,
      cancelled: t.Boolean(),
    }),
    rows: t.Array(row, { maxItems: ANILIST_LIMITS.page }),
    next: nullable(count),
  }),
  review: object({ ordinal: count, review }),
  apply: object({ outcomes: t.Array(outcome), complete: t.Boolean() }),
  reviewConsumptionDates: object({
    ...consumptionDateReview.properties,
    ...dateBinding,
    profileBinding: nullable(profileBinding),
  }),
  applyConsumptionDates: object({ importId: id, ...dateApplication }),
  reviewLabels: object({ ordinal: count, review: labelReview }),
  applyLabels: object({
    outcomes: t.Array(object({ ordinal: count, reviewId: id, items: t.Array(labelOutcome), complete: t.Boolean() })),
    complete: t.Boolean(),
  }),
});
