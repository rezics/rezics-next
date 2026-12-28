import { COLLECTION_TARGET_FAMILIES } from '@rezics/operations/resource';
import { t } from 'elysia';
import type { TProperties } from 'typebox';
import { memoizedValue } from '../memoized.ts';

const closed = { additionalProperties: false } as const;

const id = t.String({ format: 'uuid' });

/** The managed Subject locator must survive every projection, including public previews. */
export function resourceTargetSchema<T extends TProperties>(fields: T) {
  return t.Union([
    t.Object({ family: t.Literal('subject'), id, subjectOwner: t.Literal('library'), ...fields }, closed),
    t.Object({ family: t.Enum(COLLECTION_TARGET_FAMILIES), id, ...fields }, closed),
  ]);
}

export function collectionTargetSchema() {
  return memoizedValue(collectionTargetSchema, () => resourceTargetSchema({}));
}

export function resourceSummarySchema() {
  return memoizedValue(resourceSummarySchema, () =>
    resourceTargetSchema({
      title: t.Union([t.String(), t.Null()]),
      threadId: t.Optional(id),
      post: t.Optional(
        t.Object({ authorId: id, createdAt: t.String({ format: 'date-time' }), isReply: t.Boolean() }, closed),
      ),
    }),
  );
}
