import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import { personalEntrySchema, personalPrivacyValue, personalTimestampValue } from './entry-personal-schema.ts';
import { count, nullable, nullableText, object, strings, text, uuid } from './portability-schemas.ts';

export function importMetadataSchemas() {
  return memoizedValue(importMetadataSchemas, buildImportMetadataSchemas);
}

function buildImportMetadataSchemas() {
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

  const metadataReview = object({ ordinal: count, reviewToken: text });
  const metadataOutcome = object({
    reviewToken: text,
    fields: t.Array(object({ field, status, reason: t.Optional(text) })),
  });
  const metadataView = object({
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

  return { metadataReview, metadataOutcome, metadataView };
}
