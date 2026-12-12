import { t } from 'elysia';
import { ContentIdSchema } from './schemas.ts';

const closed = { additionalProperties: false } as const;
const version = t.String({ format: 'uuid' });
const mark = t.Object(
  { postId: ContentIdSchema, edge: t.Union([t.Literal('through'), t.Literal('from')]) },
  closed,
);
const next = t.Union([
  t.Object({ state: t.Literal('unread'), postId: ContentIdSchema }, closed),
  t.Object({ state: t.Literal('caught_up') }, closed),
  t.Object({ state: t.Literal('more'), cursor: t.String({ minLength: 1, maxLength: 4096 }) }, closed),
]);

export const ThreadReadFrontierSchema = t.Union([
  t.Object({ state: t.Literal('none') }, closed),
  t.Object({ state: t.Literal('restart'), version }, closed),
  t.Object({ state: t.Literal('marked'), version, mark, next }, closed),
]);
export const ThreadReadFrontierCommandSchema = t.Object(
  { expectedVersion: t.Union([version, t.Null()]), mark: t.Union([mark, t.Null()]) },
  closed,
);
