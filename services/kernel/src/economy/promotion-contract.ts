import { Type as t, type Static } from 'typebox';

const closed = { additionalProperties: false } as const;
const timestamp = t.String({ pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$' });
const positive = t.String({ pattern: '^[1-9][0-9]{0,17}$' });
const basisPoints = t.Integer({ minimum: 1, maximum: 9999 });
const limit = t.Integer({ minimum: 1, maximum: 1000000 });
const key = t.String({ pattern: '^[a-z0-9][a-z0-9._-]{0,63}$' });
export const promotionCode = t.String({ pattern: '^[A-Z0-9][A-Z0-9_-]{2,31}$' });
export const saleWindow = t.Object({ bps: basisPoints, startsAt: timestamp, endsAt: timestamp }, closed);
export const appliedPromotion = t.Object(
  {
    id: t.String({ minLength: 1, maxLength: 80 }),
    label: t.String({ minLength: 1, maxLength: 144 }),
    endsAt: t.Optional(timestamp),
  },
  closed,
);

// Target keys have meaning only in the owning catalogue. A rule never identifies a transfer recipient.
export const promotionRule = t.Object(
  {
    id: key,
    label: t.String({ minLength: 1, maxLength: 144, pattern: '^[^\\x00-\\x1f\\x7f]+$' }),
    assetId: t.String({ pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$' }),
    targets: t.Array(key, { minItems: 1, maxItems: 128, uniqueItems: true }),
    requireAll: t.Boolean(),
    startsAt: t.Optional(timestamp),
    endsAt: t.Optional(timestamp),
    code: t.Optional(promotionCode),
    minSpend: t.Optional(positive),
    maxUses: t.Optional(limit),
    perBuyer: t.Optional(limit),
    benefit: t.Union([
      t.Object({ kind: t.Literal('percent'), bps: basisPoints }, closed),
      t.Object({ kind: t.Literal('amount'), units: positive }, closed),
      t.Object({ kind: t.Literal('set-price'), units: positive }, closed),
    ]),
  },
  closed,
);

export type Promotion = Static<typeof promotionRule>;
export type SaleWindow = Static<typeof saleWindow>;
export type AppliedPromotion = Static<typeof appliedPromotion>;

export function validWindow(value: { startsAt?: string | undefined; endsAt?: string | undefined }) {
  const { startsAt, endsAt } = value;
  return (
    [startsAt, endsAt].every(
      (date) => date === undefined || (Number.isFinite(Date.parse(date)) && new Date(date).toISOString() === date),
    ) &&
    (!startsAt || !endsAt || startsAt < endsAt)
  );
}
