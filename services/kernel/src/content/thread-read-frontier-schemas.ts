import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import { ContentIdSchema } from './schemas.ts';

export function threadReadFrontierSchemas() {
  return memoizedValue(threadReadFrontierSchemas, buildThreadReadFrontierSchemas);
}

function buildThreadReadFrontierSchemas() {
  const closed = { additionalProperties: false } as const;
  const version = t.String({ format: 'uuid' });
  const mark = t.Object({ postId: ContentIdSchema, edge: t.Union([t.Literal('through'), t.Literal('from')]) }, closed);
  const next = t.Union([
    t.Object({ state: t.Literal('unread'), postId: ContentIdSchema }, closed),
    t.Object({ state: t.Literal('caught_up') }, closed),
    t.Object({ state: t.Literal('more'), cursor: t.String({ minLength: 1, maxLength: 4096 }) }, closed),
  ]);

  const restart = t.Object({ state: t.Literal('restart'), version }, closed);
  const marked = t.Object({ state: t.Literal('marked'), version, mark, next }, closed);
  const ThreadReadFrontierSchema = t.Union([t.Object({ state: t.Literal('none') }, closed), restart, marked]);
  const ThreadFrontierItemSchema = t.Object(
    {
      threadId: ContentIdSchema,
      title: t.Union([t.String({ maxLength: 1024 }), t.Null()]),
      kind: t.Union([t.Literal('discussion'), t.Literal('review')]),
      frontier: t.Union([restart, marked]),
    },
    closed,
  );
  const ThreadReadFrontierCommandSchema = t.Object(
    { expectedVersion: t.Union([version, t.Null()]), mark: t.Union([mark, t.Null()]) },
    closed,
  );
  return { ThreadReadFrontierSchema, ThreadFrontierItemSchema, ThreadReadFrontierCommandSchema };
}
