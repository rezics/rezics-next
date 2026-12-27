import { t } from 'elysia';

export const DIRECTORY_LIMIT = 6;
export const WITNESS_LIMIT = 7;
export const DISCUSSION_LIMIT = 12;
const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
const type = t.String({ pattern: '^[a-z][a-z0-9_]*:[A-Za-z][A-Za-z0-9_]*$', maxLength: 256 });
const cursor = t.String({ minLength: 1, maxLength: 4096 });
const next = t.Union([cursor, t.Null()]);
const identity = { id, type, name: t.String({ minLength: 1, maxLength: 512 }) };

export const RealmDiscussionSubjectsQuerySchema = t.Object(
  {
    subjectType: t.Optional(type),
    subjectId: t.Optional(id),
    directoryCursor: t.Optional(cursor),
    threadCursor: t.Optional(cursor),
  },
  closed,
);

const directory = {
  realmId: id,
  coverage: t.Union([t.Literal('current'), t.Literal('incomplete')]),
  types: t.Array(type, { maxItems: DIRECTORY_LIMIT }),
  subjects: t.Array(
    t.Object({ ...identity, minimumTopicCount: t.Integer({ minimum: 1, maximum: WITNESS_LIMIT }) }, closed),
    { maxItems: DIRECTORY_LIMIT },
  ),
  nextDirectoryCursor: next,
  selection: t.Union([t.Object(identity, closed), t.Null()]),
  nextThreadCursor: next,
};
const entry = { id, title: t.Union([t.String({ maxLength: 512 }), t.Null()]) };
export const PublicDiscussionSubjectsResponseSchema = t.Object(
  { ...directory, discussions: t.Array(t.Object(entry, closed), { maxItems: DISCUSSION_LIMIT }) },
  closed,
);
export const RealmDiscussionSubjectsResponseSchema = t.Object(
  { ...directory, discussions: t.Array(t.Object({ ...entry, boardId: id }, closed), { maxItems: DISCUSSION_LIMIT }) },
  closed,
);
