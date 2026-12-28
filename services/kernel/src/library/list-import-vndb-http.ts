import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import { VNDB_LIMITS } from './list-import-vndb-parser.ts';
import {
  responseSchemas,
  count,
  limits,
  nullable,
  nullableText,
  object,
  strings,
  text,
  uuid,
} from './portability-schemas.ts';
import { listImportSchemas } from './list-import-http.ts';
import { importDateSchemas } from './list-import-dates-http.ts';
import { importProgressSchemas } from './list-import-progress-http.ts';
import { VNDB_LABEL_LIMITS } from './list-import-vndb-label-model.ts';

function reviewSchemas() {
  return memoizedValue(reviewSchemas, buildReviewSchemas);
}

function buildReviewSchemas() {
  const { consumptionDateReview, consumptionDateOutcome } = importDateSchemas();
  const { progressResult: adoptionResult } = importProgressSchemas();

  const reviewStatus = strings('reviewed', 'applying', 'applied', 'skipped', 'stale', 'unsupported', 'failed');
  const scoreStatus = strings('reviewed', 'applying', 'applied', 'skipped', 'stale', 'failed', 'unavailable');
  const baseline = t.Union([
    t.Null(),
    object({ state: t.String(), revision: t.Integer({ minimum: 1 }), incarnationId: nullableText }),
  ]);
  const progressResult = object({
    ...adoptionResult.properties,
    readback: nullable(
      object({
        sessionId: uuid,
        startedAt: t.String(),
        transactionId: t.String(),
        revision: t.Integer({ minimum: 1 }),
        state: t.String(),
        mode: t.String(),
        unit: t.String(),
        amount: nullableText,
        measures: t.Array(object({ unit: t.String(), amount: nullableText }), { maxItems: 7 }),
      }),
    ),
  });
  const vndbDecisionSchema = object({
    reviewId: uuid,
    status: reviewStatus,
    targetId: nullableText,
    state: nullableText,
    baseline,
    replace: t.Boolean(),
    action: nullable(strings('state', 'skip', 'retain', 'progress')),
    progress: nullable(progressResult),
  });
  const nativeQuestion = object({
    id: uuid,
    revision: t.Integer({ minimum: 1 }),
    meaning: nullableText,
    label: t.String(),
    grain: strings('work', 'release', 'episode', 'character'),
    scale: object({ min: t.Integer(), max: t.Integer(), step: t.Integer({ minimum: 1 }) }),
    aggregateEffect: t.Literal('public-standard-aggregate'),
  });
  const nativeVoteObservation = t.Union([
    object({ state: t.Literal('unavailable') }),
    object({ state: t.Literal('absent') }),
    object({ state: t.Literal('cleared'), revision: t.Integer({ minimum: 1 }), at: t.String() }),
    object({
      state: t.Literal('set'),
      units: t.Integer({ minimum: 0 }),
      revision: t.Integer({ minimum: 1 }),
      at: t.String(),
    }),
  ]);
  const scoreDecision = object({
    reviewId: uuid,
    status: scoreStatus,
    targetId: uuid,
    action: strings('vote', 'clear'),
    units: nullable(t.Integer({ minimum: 0, maximum: 20 })),
    question: nativeQuestion,
    currentVote: nativeVoteObservation,
    consent: strings('adopt-native-vote', 'clear-native-vote'),
    sourceReason: t.String(),
    nativeAdmission: t.Literal('conditional'),
  });
  const review = t.Union([
    vndbDecisionSchema,
    scoreDecision,
    object({
      status: t.Literal('unavailable'),
      reason: strings('native-question-unavailable', 'native-current-vote-unavailable'),
    }),
  ]);
  const nativeScore = object({
    question: nullable(nativeQuestion),
    currentVote: nativeVoteObservation,
    sourceReason: t.String(),
    exactUnits: nullable(t.Integer({ minimum: 0, maximum: 20 })),
    admission: object({
      status: strings('conditional', 'unavailable'),
      reason: nullable(
        strings('native-question-unavailable', 'native-current-vote-unavailable', 'source-not-vn-score'),
      ),
    }),
  });
  const sourceValue = object({
    kind: strings('missing', 'unknown', 'invalid', 'value'),
    raw: nullableText,
    value: t.Optional(t.Union([t.String(), t.Number()])),
    precision: t.Optional(strings('year', 'month', 'day')),
    scale: t.Optional(object({ min: t.Number(), max: t.Number(), step: t.Number() })),
  });
  const row = object({
    ordinal: count,
    kind: strings('vn', 'retained'),
    identifier: t.Union([t.Null(), object({ provider: t.Literal('vndb'), kind: t.Literal('vn'), value: t.String() })]),
    title: t.String(),
    labels: t.Array(t.String()),
    suggestedRole: nullableText,
    fields: t.Record(t.String(), sourceValue),
    retainedReason: t.String(),
    evidence: t.Unknown(),
    match: object({
      status: strings('matched', 'ambiguous', 'unmatched', 'unavailable', 'unsupported'),
      candidates: t.Array(uuid, { maxItems: 2 }),
    }),
    target: t.Union([
      t.Null(),
      object({
        targetId: uuid,
        states: t.Array(
          object({ id: t.String(), labels: t.Record(t.String(), t.String()), role: t.Optional(t.String()) }),
        ),
        baseline,
      }),
    ]),
    decision: t.Union([t.Null(), vndbDecisionSchema]),
    scoreDecision: t.Union([t.Null(), scoreDecision]),
    nativeScore,
    consumptionDateReview: nullable(consumptionDateReview),
    consumptionDateOutcome: nullable(consumptionDateOutcome),
    fieldsTreatment: object({ state: t.String(), score: t.String(), other: t.String() }),
  });

  return { review, row, progressResult, nativeVoteObservation };
}

export function vndbReviewSchema() {
  return reviewSchemas().review;
}

export function vndbPreviewSchema() {
  return memoizedValue(vndbPreviewSchema, () =>
    object({
      uploadId: uuid,
      rows: count,
      limits: limits(VNDB_LIMITS),
    }),
  );
}
export function vndbPageSchema() {
  return memoizedValue(vndbPageSchema, () =>
    object({
      uploadId: uuid,
      state: strings('active', 'cancelled'),
      expiresAt: t.String(),
      total: count,
      next: nullable(count),
      rows: t.Array(reviewSchemas().row, { maxItems: VNDB_LIMITS.page }),
    }),
  );
}
export function vndbApplySchema() {
  return memoizedValue(vndbApplySchema, () => {
    const { disposition, stopped } = listImportSchemas();
    const { progressResult, nativeVoteObservation } = reviewSchemas();
    return object({
      uploadId: uuid,
      outcomes: t.Array(
        t.Union([
          object({ ordinal: count, reviewId: uuid, status: disposition, progress: nullable(progressResult) }),
          object({
            ordinal: count,
            scoreReviewId: uuid,
            status: strings('applied', 'skipped', 'stale', 'failed', 'unavailable'),
            currentVote: t.Optional(nativeVoteObservation),
          }),
        ]),
        {
          maxItems: VNDB_LIMITS.page,
        },
      ),
      stopped,
    });
  });
}
export function vndbSourceSchema() {
  return memoizedValue(vndbSourceSchema, () => object({ xml: t.String({ maxLength: VNDB_LIMITS.bytes }) }));
}

export function vndbRemovalSchema() {
  return memoizedValue(vndbRemovalSchema, () => object({ uploadId: uuid, state: strings('cancelled', 'deleted') }));
}

export function vndbDateApplication() {
  return memoizedValue(vndbDateApplication, () => {
    const { stopped } = listImportSchemas();
    return object({ uploadId: uuid, ...importDateSchemas().dateApplication, stopped });
  });
}

export function vndbLabelSchemas() {
  return memoizedValue(vndbLabelSchemas, buildVndbLabelSchemas);
}

function buildVndbLabelSchemas() {
  const { labelIdentity, labelTarget, stopped } = listImportSchemas();

  const labelOperand = {
    ordinal: count,
    reviewId: uuid,
    sourceDigest: text,
    matchDigest: t.Optional(text),
    subjectId: nullable(uuid),
    source: nullableText,
    mapping: count,
    assignment: nullable(object({ ...labelIdentity.properties, effective: t.Boolean() })),
  };
  const labelItem = object({
    item: count,
    ...labelOperand,
    status: strings('ready', 'applied', 'already_present', 'stale', 'unsupported', 'refused'),
    result: nullable(
      object({
        reason: nullableText,
        retryable: t.Boolean(),
        label: nullable(labelIdentity),
        assignment: nullable(labelIdentity),
      }),
    ),
  });
  const labelItems = t.Array(labelItem, { maxItems: VNDB_LABEL_LIMITS.page });
  const labelPreview = { previewId: uuid, total: count, expiresAt: text };
  return responseSchemas({
    review: object(labelPreview),
    page: object({
      uploadId: uuid,
      ...labelPreview,
      state: strings('reviewed', 'applying', 'cancelled'),
      mappings: t.Array(
        object({
          source: text,
          target: labelTarget,
          label: nullable(labelIdentity),
          creator: t.Optional(object(labelOperand)),
          admission: strings('ready', 'unsupported', 'refused'),
          reason: nullable(strings('state-label', 'name-occupied', 'label-unavailable')),
        }),
      ),
      items: labelItems,
      next: nullable(count),
      limits: limits(VNDB_LABEL_LIMITS),
    }),
    apply: object({ uploadId: uuid, previewId: uuid, outcomes: labelItems, stopped }),
    cancel: object({ previewId: uuid, state: t.Literal('cancelled') }),
  });
}
