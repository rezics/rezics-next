import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import { BANGUMI_LIMITS } from './list-import-bangumi-model.ts';
import { BANGUMI_LABEL_LIMITS } from './list-import-bangumi-label-model.ts';
import { listImportSchemas } from './list-import-http.ts';
import { responseSchemas, count, nullable, nullableText, object, strings, text, uuid } from './portability-schemas.ts';

export function bangumiImportSchemas() {
  return memoizedValue(bangumiImportSchemas, buildBangumiImportSchemas);
}

function buildBangumiImportSchemas() {
  const { disposition, labelIdentity, labelTarget, questionFields, scoreDisposition } = listImportSchemas();

  const vote = { units: count, revision: count, at: text };
  const score = object({
    source: object({
      state: strings('score', 'unrated', 'absent', 'unsupported'),
      value: t.Optional(t.Union([t.Number(), text, t.Boolean(), t.Null()])),
      scale: object({ minimum: t.Literal(1), maximum: t.Literal(10) }),
      reason: text,
    }),
    native: object({
      questionId: uuid,
      question: nullable(
        object({ ...questionFields, scale: object({ minimum: t.Integer(), maximum: t.Integer(), step: count }) }),
      ),
      currentVote: nullable(
        t.Union([object({ state: strings('absent', 'cleared') }), object({ state: t.Literal('set'), ...vote })]),
      ),
      selection: t.Union([
        object({ action: strings('preserve', 'clear') }),
        object({ action: t.Literal('set'), units: count }),
      ]),
      admission: t.Union([
        object({
          status: t.Literal('unavailable'),
          reason: strings(
            'native_vote_scope_required',
            'target_not_selected',
            'question_unavailable',
            'question_revision_unsupported',
            'question_scale_unsupported',
            'conditional_admission_unavailable',
            'question_observation_unavailable',
            'identity_pending',
            'identity_observation_unavailable',
            'own_vote_observation_unavailable',
            'atomic_guard_unavailable',
          ),
        }),
        object({ status: t.Literal('reviewed'), reason: t.Literal('native_review_observed') }),
      ]),
    }),
  });
  const review = nullable(
    object({
      token: text,
      match: strings('matched', 'already_matched', 'ambiguous', 'unmatched', 'unavailable', 'chosen'),
      candidates: t.Array(uuid),
      target: nullable(uuid),
      guard: nullable(
        object({
          subjectId: uuid,
          releaseDigest: text,
          identityEpoch: text,
          claim: nullable(object({ route: count, externalId: text, subjectId: nullable(uuid) })),
          upload: object({ uploadId: uuid, ordinal: count, reviewToken: text }),
        }),
      ),
      proposedState: nullableText,
      current: nullable(object({ state: text, revision: count, incarnationId: t.Optional(nullableText) })),
      conflict: t.Boolean(),
      score: t.Optional(score),
    }),
  );
  const outcome = object({
    ordinal: count,
    status: disposition,
    applied: t.Array(text),
    retained: t.Array(text),
    score: t.Optional(
      object({
        action: strings('preserve', 'set', 'clear'),
        status: scoreDisposition,
        reason: t.Optional(text),
        vote: t.Optional(object(vote)),
      }),
    ),
  });
  const evidence = object({
    source: t.Record(text, t.Unknown()),
    fields: t.Array(
      object({ field: text, value: t.Unknown(), meaning: strings('known', 'unknown', 'invalid'), reason: text }),
    ),
    medium: text,
    stateRole: nullableText,
  });
  const tagEvidence = strings('missing', 'empty', 'known', 'invalid', 'unknown');
  const labelOutcomes = t.Array(
    object({
      index: count,
      status: strings(
        'assigned',
        'unchanged',
        'duplicate',
        'invalid',
        'stale',
        'capacity',
        'conflict',
        'limit',
        'failed',
      ),
      label: nullable(labelIdentity),
      assignment: nullable(labelIdentity),
      created: t.Boolean(),
    }),
  );
  const labels = object({
    review: object({
      token: text,
      rowRevision: text,
      evidence: tagEvidence,
      subject: nullable(
        object({ subjectId: uuid, identityEpoch: text, acceptingType: text, releaseDigest: nullableText }),
      ),
      items: t.Array(
        object({
          index: count,
          source: t.Unknown(),
          status: strings('ready', 'invalid', 'duplicate'),
          duplicateOf: nullable(count),
          target: labelTarget,
        }),
      ),
    }),
    confirmed: t.Boolean(),
    outcomes: labelOutcomes,
  });
  return responseSchemas({
    page: object({
      uploadId: uuid,
      cancelled: t.Boolean(),
      next: nullable(count),
      rows: t.Array(object({ ordinal: count, evidence, review, outcome: nullable(outcome) }), {
        maxItems: BANGUMI_LIMITS.page,
      }),
    }),
    review: object({ ordinal: count, review }),
    apply: object({ uploadId: uuid, outcomes: t.Array(outcome), remaining: t.Array(count) }),
    tags: object({
      ordinal: count,
      rowRevision: nullableText,
      evidence: tagEvidence,
      tags: t.Array(
        object({
          index: count,
          value: t.Unknown(),
          status: strings('supported', 'invalid', 'unknown'),
          proposedName: nullableText,
        }),
        { maxItems: BANGUMI_LABEL_LIMITS.page },
      ),
      next: nullable(count),
      labels: nullable(labels),
    }),
    reviewLabels: object({ ordinal: count, labels }),
    applyLabels: object({ uploadId: uuid, ordinal: count, outcomes: labelOutcomes, remaining: t.Array(count) }),
  });
}
