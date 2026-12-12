import { t } from 'elysia';
import { ContentIdSchema } from './schemas.ts';

const closed = { additionalProperties: false } as const;
const slot = t.Integer({ minimum: 1, maximum: 8 });
const version = t.String({ format: 'uuid' });
const title = t.String({ minLength: 1, maxLength: 64 });
const source = t.Union([
  t.Object({ state: t.Literal('unavailable') }, closed),
  t.Object(
    { state: t.Literal('available'), id: ContentIdSchema, title: t.String({ minLength: 1, maxLength: 1024 }) },
    closed,
  ),
]);

export const DiscussionListsSchema = t.Object(
  {
    items: t.Array(t.Object({ slot, version, title }, closed), { maxItems: 8 }),
    selected: t.Union([
      t.Object({ slot, version, sources: t.Array(source, { minItems: 1, maxItems: 4 }) }, closed),
      t.Null(),
    ]),
  },
  closed,
);

export const DiscussionListCommandSchema = t.Object(
  {
    slot,
    expectedVersion: t.Union([version, t.Null()]),
    list: t.Union([
      t.Object({ title, realmIds: t.Array(ContentIdSchema, { minItems: 1, maxItems: 4, uniqueItems: true }) }, closed),
      t.Null(),
    ]),
  },
  closed,
);
