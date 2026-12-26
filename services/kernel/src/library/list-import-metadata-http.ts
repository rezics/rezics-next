import { t } from 'elysia';
import {
  personalChange,
  personalEntrySchema,
  personalPrivacyValue,
  personalTimestampValue,
} from './entry-personal-schema.ts';
import { count, nullable, nullableText, object, strings, text, uuid } from './portability-schemas.ts';

const field = strings('note', 'priority', 'privacy', 'sourceCreated', 'sourceUpdated');
const status = strings('applied', 'stale', 'unsupported', 'unattempted', 'failed');
const proposal = object({
  state: strings('value', 'absent', 'unknown', 'empty', 'invalid', 'unsupported'),
  sourceField: nullableText,
  value: t.Optional(t.Union([text, t.Number(), personalPrivacyValue(), personalTimestampValue()])),
  sourceValue: t.Optional(t.Union([text, t.Number(), t.Boolean(), t.Null()])),
  mapping: t.Optional(object({ id: text, label: text })),
  reason: t.Optional(text),
});

export const metadataReview = object({ ordinal: count, reviewToken: text });
export const metadataOutcome = object({
  reviewToken: text,
  fields: t.Array(object({ field, status, reason: t.Optional(text) })),
});
export const metadataView = object({
  status: strings('current', 'stale'),
  reviewToken: text,
  sourceReviewToken: text,
  subjectId: uuid,
  personal: personalEntrySchema(),
  proposals: object({
    note: proposal,
    priority: proposal,
    privacy: proposal,
    sourceCreated: proposal,
    sourceUpdated: proposal,
  }),
  outcome: nullable(metadataOutcome),
});

const provenance = { provider: text, recordId: text, confirmReviewed: t.Literal(true) };
const phase = t.Optional(strings('applied', 'stale', 'unsupported', 'unattempted'));
// Only retained row reviews include confirmation state. The metadata endpoint exposes the view above.
const confirmation = object({
  nativeAdmission: t.Optional(strings('vndb-source-v1', 'bangumi-source-v1')),
  fields: t.Array(object({ field, action: strings('adopt', 'clear'), mapping: t.Optional(text) })),
  selectionDigest: text,
  annotationKey: text,
  provenanceKey: text,
  annotationStarted: t.Boolean(),
  provenanceStarted: t.Boolean(),
  sourceExpired: t.Optional(t.Boolean()),
  annotationReceiptDigest: t.Optional(text),
  provenanceReceiptDigest: t.Optional(text),
  provenanceKind: t.Optional(strings('admit', 'correct')),
  outcome: t.Optional(metadataOutcome),
  annotationStatus: phase,
  provenanceStatus: phase,
  fieldOutcomes: t.Optional(t.Array(object({ field, status }))),
  annotationInput: t.Optional(
    object({
      revision: count,
      note: personalChange(text),
      priority: personalChange(count),
      effect: t.Boolean(),
      expectedRevision: count,
      expectedNote: nullableText,
      expectedPriority: nullable(count),
    }),
  ),
  provenanceInput: t.Optional(
    t.Union([
      object({
        kind: t.Literal('admit'),
        effect: t.Literal(true),
        value: object({
          ...provenance,
          privacy: personalPrivacyValue(),
          sourceCreated: personalTimestampValue(),
          sourceUpdated: personalTimestampValue(),
        }),
      }),
      object({
        kind: t.Literal('correct'),
        effect: t.Boolean(),
        value: object({
          ...provenance,
          revision: count,
          privacy: personalChange(personalPrivacyValue()),
          sourceCreated: personalChange(personalTimestampValue()),
          sourceUpdated: personalChange(personalTimestampValue()),
        }),
      }),
    ]),
  ),
  sourceObservationDigest: t.Optional(text),
});
export const retainedMetadataReviews = t.Optional(
  t.Array(
    object({
      token: text,
      requestDigest: text,
      sourceReviewToken: text,
      subjectId: uuid,
      clientId: text,
      requestedBy: nullableText,
      annotationRevision: count,
      personalDigest: text,
      sourceDigest: text,
      profileDigest: text,
      incarnationId: nullableText,
      confirmation: t.Optional(confirmation),
    }),
  ),
);
