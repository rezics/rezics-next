import { COLLECTION_TARGET_FAMILIES } from '@rezics/operations/resource';
import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';

const closed = { additionalProperties: false } as const;

export function collectionTargetSchema() {
  return memoizedValue(collectionTargetSchema, () =>
    t.Object(
      {
        family: t.Enum(COLLECTION_TARGET_FAMILIES),
        id: t.String({ format: 'uuid' }),
      },
      closed,
    ),
  );
}

export function resourceSummarySchema() {
  return memoizedValue(resourceSummarySchema, () => {
    const { id, family } = collectionTargetSchema().properties;
    return t.Object(
      {
        family,
        id,
        title: t.Union([t.String(), t.Null()]),
        threadId: t.Optional(id),
        post: t.Optional(
          t.Object({ authorId: id, createdAt: t.String({ format: 'date-time' }), isReply: t.Boolean() }, closed),
        ),
      },
      closed,
    );
  });
}
