import { t } from 'elysia';

export const REALM_THREAD_TAG_LIMIT = 6;
export const REALM_THREAD_TAG_COUNT_WITNESS_LIMIT = 7;
export const REALM_TAGGED_THREAD_LIMIT = 12;
const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
const cursor = t.String({ minLength: 1, maxLength: 4096 });
const next = t.Union([cursor, t.Null()]);
const tagIdentity = { id, name: t.String({ minLength: 1, maxLength: 512 }) };

export const RealmThreadTagsQuerySchema = t.Object(
  { tag: t.Optional(id), tagCursor: t.Optional(cursor), threadCursor: t.Optional(cursor) },
  closed,
);

export const RealmThreadTagsResponseSchema = t.Object(
  {
    realmId: id,
    tags: t.Array(
      t.Object(
        { ...tagIdentity, minimumTopicCount: t.Integer({ minimum: 1, maximum: REALM_THREAD_TAG_COUNT_WITNESS_LIMIT }) },
        closed,
      ),
      { maxItems: REALM_THREAD_TAG_LIMIT },
    ),
    nextTagCursor: next,
    selection: t.Union([
      t.Object(
        {
          ...tagIdentity,
          discussions: t.Array(
            t.Object({ id, boardId: id, title: t.Union([t.String({ maxLength: 512 }), t.Null()]) }, closed),
            { maxItems: REALM_TAGGED_THREAD_LIMIT },
          ),
          nextThreadCursor: next,
        },
        closed,
      ),
      t.Null(),
    ]),
  },
  closed,
);
