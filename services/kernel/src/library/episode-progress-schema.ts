import { t } from 'elysia';

const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
const nullableString = t.Union([t.String(), t.Null()]);
const revision = t.Integer({ minimum: 1, maximum: 2_147_483_646 });
const episodeRow = t.Object(
  {
    episodeSubjectId: t.Union([id, t.Null()]),
    completed: t.Union([t.Boolean(), t.Null()]),
    membership: t.Union([t.Literal('member'), t.Literal('detached'), t.Literal('unavailable')]),
    ordinal: nullableString,
  },
  closed,
);
export const episodeProgressSchema = t.Object(
  { revision, episodes: t.Array(episodeRow), next: nullableString },
  closed,
);
