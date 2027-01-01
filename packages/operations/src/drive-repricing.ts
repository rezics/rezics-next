import { Type as t, type TSchema } from 'typebox';

export const VERSIONED_CHARGE_CATEGORIES = ['drive', 'game', 'model', 'package'] as const;
export const CHARGE_CATEGORIES = [
  'post',
  'book',
  'knowledge',
  'blog',
  'avatar',
  'video',
  'music',
  'save',
  ...VERSIONED_CHARGE_CATEGORIES,
] as const;

export function repricingSchemas() {
  const obj = <P extends Record<string, TSchema>>(properties: P) =>
    t.Object(properties, { additionalProperties: false });
  const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
  const category = t.Enum([...CHARGE_CATEGORIES]);
  const token = t.String({ minLength: 1, maxLength: 4096 });
  const nullableToken = t.Union([token, t.Null()]);
  const decimal = t.String({ pattern: '^[0-9]{1,19}$' });
  const price = obj({
    revision: decimal,
    chargedBytes: decimal,
    distributionBytes: decimal,
    archiveBytes: decimal,
  });
  const basis = t.String({ pattern: '^[0-9a-f]{64}$' });
  const target = { accountId: id, resourceId: id, category };
  return {
    requests: {
      chargeReview: obj({
        category,
        accountId: t.Optional(id),
        resourceId: t.Optional(id),
        mode: t.Enum(['apply', 'undo']),
        batchId: id,
        cursor: t.Optional(token),
      }),
      reprice: obj({ ...target, basis, quote: token }),
    },
    responses: {
      chargeReview: obj({
        items: t.Array(
          obj({
            ...target,
            current: price,
            proposed: price,
            status: t.Enum(['change', 'unchanged', 'pending', 'withdrawn', 'already_applied']),
            basis,
            quote: nullableToken,
          }),
          { maxItems: 24 },
        ),
        next: nullableToken,
      }),
      reprice: obj({ done: t.Boolean() }),
    },
  };
}
