import { t } from 'elysia';
import type { Static } from 'typebox';
import { KnowledgeIdSchema as id } from '../knowledge-schemas.ts';

const closed = { additionalProperties: false } as const;
const integer = t.String({ pattern: '^[0-9]{1,38}$', maxLength: 38 });
const day = t.String({ pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$', maxLength: 10 });
const count = t.Integer({ minimum: 0, maximum: 2_147_483_647 });
const tokens = t.Union([count, t.Null()]);
const rate = t.Union([integer, t.Null()]);
const daily = t.Object(
  {
    day,
    calls: integer,
    held: integer,
    released: integer,
    inputTokens: integer,
    outputTokens: integer,
    costPicoUsd: integer,
    heldPicoUsd: integer,
  },
  closed,
);
export function benchmarkUsageSchemas() {
  const held = t.Object(
    {
      id,
      releaseId: id,
      accountId: t.Union([id, t.Null()]),
      day,
      createdAt: t.String({ format: 'date-time' }),
      provider: t.String({ minLength: 1, maxLength: 80 }),
      model: t.String({ minLength: 1, maxLength: 256 }),
      outputType: t.Union([t.Literal('text'), t.Literal('code'), t.Literal('image'), t.Literal('video')]),
      leg: t.Union([t.Literal('target'), t.Literal('opponent'), t.Literal('judge')]),
      maxInput: tokens,
      maxOutput: tokens,
      inputPicoUsd: rate,
      outputPicoUsd: rate,
      maximumPicoUsd: integer,
    },
    closed,
  );

  const before = t.Optional(day);
  const usageQuery = t.Object({ before }, closed);
  const reviewQuery = t.Object({ before, after: t.Optional(id) }, closed);
  const usagePage = t.Object({ days: t.Array(daily, { maxItems: 30 }), nextBefore: before }, closed);
  const heldPage = t.Object({ items: t.Array(held, { maxItems: 20 }), nextAfter: t.Optional(id) }, closed);
  const reviewPage = t.Object({ usage: usagePage, review: heldPage }, closed);
  const reviewDecision = t.Object(
    {
      evidenceId: id,
      outcome: t.Union([
        t.Object({ kind: t.Literal('failed') }, closed),
        t.Object({ kind: t.Literal('verified'), inputTokens: tokens, outputTokens: tokens }, closed),
        t.Object({ kind: t.Literal('overrun'), inputTokens: count, outputTokens: count }, closed),
      ]),
    },
    closed,
  );
  const resolution = t.Object(
    { id, state: t.Union([t.Literal('released'), t.Literal('captured')]), costPicoUsd: integer },
    closed,
  );
  return { usageQuery, reviewQuery, usagePage, heldPage, reviewPage, reviewDecision, resolution };
}

type UsageSchemas = ReturnType<typeof benchmarkUsageSchemas>;
export type UsagePage = Static<UsageSchemas['usagePage']>;
export type HeldPage = Static<UsageSchemas['heldPage']>;
export type Review = Static<UsageSchemas['reviewDecision']> & { id: string; operatorId: string };
export type Resolution = Static<UsageSchemas['resolution']>;
