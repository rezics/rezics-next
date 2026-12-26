import { t } from 'elysia';
import type { TSchema } from 'typebox';
import { memoizedValue } from '../memoized.ts';
import {
  MAX_PERSONAL_NOTE_BYTES,
  MAX_PERSONAL_PRIORITY,
  MAX_SOURCE_OBSERVATIONS,
  MAX_SOURCE_PRIVACY_VALUE_BYTES,
  MAX_SOURCE_TIMESTAMP_LENGTH,
} from './entry-personal-model.ts';

const closed = { additionalProperties: false } as const;
const id = t.String();
const nullable = t.Union([id, t.Null()]);
const revision = t.Integer({ minimum: 1, maximum: 2_147_483_646 });
export const personalRevision = t.Integer({ minimum: 0, maximum: 2_147_483_646 });
export function profilePinSchema() {
  return memoizedValue(profilePinSchema, () => {
    const releaseDigest = t.String({ pattern: '^sha256:[0-9a-f]{64}$' });
    const nonempty = t.String({ minLength: 1 });
    return t.Object(
      { provenance: t.Literal('profile'), releaseDigest, acceptingType: nonempty, profileId: nonempty },
      closed,
    );
  });
}
export function personalPrivacyValue() {
  return memoizedValue(personalPrivacyValue, () =>
    t.Union([
      t.Object({ status: t.Literal('absent') }, closed),
      t.Object(
        {
          status: t.Literal('unknown'),
          sourceValue: t.Optional(t.String({ minLength: 1, maxLength: MAX_SOURCE_PRIVACY_VALUE_BYTES })),
        },
        closed,
      ),
      t.Object(
        { status: t.Literal('known'), meaning: t.Union([t.Literal('private'), t.Literal('source_visible')]) },
        closed,
      ),
    ]),
  );
}
const personalTimestampPrecision = t.Union([
  t.Literal('year'),
  t.Literal('month'),
  t.Literal('day'),
  t.Literal('minute'),
  t.Literal('second'),
  t.Literal('fraction'),
]);
export function personalTimestampValue() {
  return memoizedValue(personalTimestampValue, () =>
    t.Union([
      t.Object({ status: t.Literal('absent') }, closed),
      t.Object(
        {
          status: t.Literal('unknown'),
          sourceValue: t.Optional(t.String({ minLength: 1, maxLength: MAX_SOURCE_TIMESTAMP_LENGTH })),
        },
        closed,
      ),
      t.Object(
        { status: t.Literal('known'), value: t.String({ minLength: 4, maxLength: MAX_SOURCE_TIMESTAMP_LENGTH }) },
        closed,
      ),
    ]),
  );
}
export function personalChange(value: TSchema) {
  return t.Union([
    t.Object({ op: t.Literal('unchanged') }, closed),
    t.Object({ op: t.Literal('clear') }, closed),
    t.Object({ op: t.Literal('set'), value }, closed),
  ]);
}
export function personalObservationSchema() {
  return memoizedValue(personalObservationSchema, () =>
    t.Object(
      {
        provider: t.String({ minLength: 1, maxLength: 64 }),
        recordId: t.String({ minLength: 1, maxLength: 192 }),
        revision,
        privacy: t.Union([
          t.Object({ status: t.Literal('absent') }, closed),
          t.Object(
            {
              status: t.Literal('unknown'),
              sourceValue: t.Optional(t.String({ minLength: 1, maxLength: MAX_SOURCE_PRIVACY_VALUE_BYTES })),
            },
            closed,
          ),
          t.Object({ status: t.Literal('cleared') }, closed),
          t.Object(
            { status: t.Literal('known'), meaning: t.Union([t.Literal('private'), t.Literal('source_visible')]) },
            closed,
          ),
        ]),
        sourceCreated: t.Union([
          t.Object({ status: t.Literal('absent') }, closed),
          t.Object(
            {
              status: t.Literal('unknown'),
              sourceValue: t.Optional(t.String({ minLength: 1, maxLength: MAX_SOURCE_TIMESTAMP_LENGTH })),
            },
            closed,
          ),
          t.Object({ status: t.Literal('cleared') }, closed),
          t.Object(
            {
              status: t.Literal('known'),
              value: t.String({ minLength: 4, maxLength: MAX_SOURCE_TIMESTAMP_LENGTH }),
              precision: personalTimestampPrecision,
              zone: t.Union([t.Literal('utc'), t.Literal('offset'), t.Literal('unknown')]),
            },
            closed,
          ),
        ]),
        sourceUpdated: t.Union([
          t.Object({ status: t.Literal('absent') }, closed),
          t.Object(
            {
              status: t.Literal('unknown'),
              sourceValue: t.Optional(t.String({ minLength: 1, maxLength: MAX_SOURCE_TIMESTAMP_LENGTH })),
            },
            closed,
          ),
          t.Object({ status: t.Literal('cleared') }, closed),
          t.Object(
            {
              status: t.Literal('known'),
              value: t.String({ minLength: 4, maxLength: MAX_SOURCE_TIMESTAMP_LENGTH }),
              precision: personalTimestampPrecision,
              zone: t.Union([t.Literal('utc'), t.Literal('offset'), t.Literal('unknown')]),
            },
            closed,
          ),
        ]),
        recordedAt: id,
      },
      closed,
    ),
  );
}
export function personalEntrySchema() {
  return memoizedValue(personalEntrySchema, () =>
    t.Object(
      {
        subjectId: id,
        annotationRevision: personalRevision,
        note: t.Union([t.String({ maxLength: MAX_PERSONAL_NOTE_BYTES }), t.Null()]),
        priority: t.Union([t.Integer({ minimum: 1, maximum: MAX_PERSONAL_PRIORITY }), t.Null()]),
        annotationUpdatedAt: nullable,
        sourceObservations: t.Array(personalObservationSchema(), { maxItems: MAX_SOURCE_OBSERVATIONS }),
      },
      closed,
    ),
  );
}
