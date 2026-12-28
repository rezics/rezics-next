import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import { profilePinSchema } from './entry-personal-schema.ts';
import { count, nullable, nullableText, object, progressMode, strings, text, uuid } from './portability-schemas.ts';

export function importProgressSchemas() {
  return memoizedValue(importProgressSchemas, buildImportProgressSchemas);
}

function buildImportProgressSchemas() {
  const action = strings('adopt', 'clear');
  const state = strings('zero', 'value', 'missing', 'unknown', 'invalid');
  const eligibility = strings('ready', 'missing', 'unknown', 'invalid', 'unsupported');
  const source = { field: text, unit: nullableText };
  const occurrence = { sessionId: uuid, startedAt: text, transactionId: text, revision: t.Integer({ minimum: 1 }) };
  const profileBinding = object({ pin: profilePinSchema(), epoch: text, acceptingType: text });
  const progressMeasures = t.Array(
    object({
      ...source,
      state,
      unitSupported: t.Boolean(),
      amount: t.Optional(text),
      eligibility,
      reason: nullable(
        strings(
          'current-profile-does-not-admit-scalar-unit',
          'source-field-has-no-unit-mapping',
          'source-value-is-outside-current-profile-rules',
        ),
      ),
    }),
  );
  const progressPlan = object({
    subjectId: uuid,
    profile: profileBinding,
    requestKeySeed: text,
    occurrence: t.Union([
      object({ kind: t.Literal('existing'), ...occurrence, state: text, mode: text, units: t.Array(text) }),
      object({
        kind: t.Literal('start'),
        primaryUnit: text,
        requestKey: text,
        reason: nullableText,
        input: nullable(
          object({
            subjectId: uuid,
            versionSubjectId: nullable(uuid),
            mode: progressMode,
            unit: text,
            total: nullableText,
            additionalMeasures: t.Optional(t.Array(object({ unit: text, total: nullableText }))),
          }),
        ),
      }),
    ]),
    measures: t.Array(
      object({
        ...source,
        action,
        replace: t.Boolean(),
        state,
        amount: nullableText,
        currentAmount: nullableText,
        eligibility,
        reason: nullableText,
      }),
    ),
  });
  const progressResult = object({
    occurrence: nullable(object(occurrence)),
    complete: t.Boolean(),
    measures: t.Array(
      object({
        ...source,
        action,
        status: strings(
          'applied',
          'cleared',
          'preserved',
          'missing',
          'unknown',
          'invalid',
          'unsupported',
          'stale',
          'failed',
          'unattempted',
        ),
        sourceAmount: nullableText,
        currentAmount: nullableText,
        reason: nullableText,
      }),
      { maxItems: 8 },
    ),
  });

  return { progressMeasures, progressPlan, progressResult };
}
