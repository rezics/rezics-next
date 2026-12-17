import { Type as t, type Static } from 'typebox';

const closed = { additionalProperties: false } as const;
const id = t.String({ pattern: '^[a-z0-9][a-z0-9._-]{0,63}$' });
const subject = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' });
const hash = t.String({ pattern: '^[0-9a-f]{64}$' });
const minor = t.String({ pattern: '^(0|[1-9][0-9]{0,17})$' });
const price = t.String({ pattern: '^[1-9][0-9]{0,14}$' });
const revision = t.Integer({ minimum: 1, maximum: 2147483647 });
const required = t.Array(id, { maxItems: 8, uniqueItems: true });
const label = t.String({ minLength: 1, maxLength: 144, pattern: '^[^\\x00-\\x1f\\x7f]+$' });
const license = t.Object(
  {
    name: label,
    terms: t.String({ minLength: 1, maxLength: 2048 }),
    commercial: t.Boolean(),
    modify: t.Boolean(),
    redistribute: t.Boolean(),
    attribution: t.Boolean(),
    training: t.Boolean(),
    seats: t.Integer({ minimum: 1, maximum: 10000 }),
  },
  closed,
);
const file = t.Object(
  {
    name: t.String({ pattern: '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,126}[a-zA-Z0-9]$' }),
    sha256: hash,
    size: t.Integer({ minimum: 1, maximum: 32 * 1024 ** 2 }),
  },
  closed,
);
const terms = {
  id,
  title: label,
  kind: t.Union([t.Literal('asset'), t.Literal('package'), t.Literal('file'), t.Literal('bundle')]),
  productId: subject,
  targetId: subject,
  version: label,
  license,
  files: t.Array(file, { minItems: 1, maxItems: 8 }),
  requires: required,
  price,
};
const creator = t.Object({ accountId: subject, shareBps: t.Integer({ minimum: 1, maximum: 10000 }) }, closed);
const approved = t.Object(
  { ...terms, creators: t.Array(creator, { minItems: 1, maxItems: 8 }), active: t.Boolean() },
  closed,
);
export const inventorySchema = t.Object(
  {
    version: t.Literal(1),
    assetId: t.String({ pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$' }),
    feeBps: t.Integer({ minimum: 0, maximum: 10000 }),
    escrowAccountId: t.String({ maxLength: 36 }),
    feeAccountId: t.String({ maxLength: 36 }),
    offers: t.Array(approved, { minItems: 1, maxItems: 32 }),
  },
  closed,
);
export type Inventory = Static<typeof inventorySchema>;
export type Approval = Inventory['offers'][number];
const offer = t.Object({ ...terms, stamp: hash, active: t.Boolean(), owned: t.Boolean() }, closed);
export type ShopOffer = Static<typeof offer>;
const line = t.Object({ id, owned: t.Boolean(), units: minor, stamp: hash }, closed);
export const cart = t.Object({ ids: t.Array(id, { minItems: 1, maxItems: 8, uniqueItems: true }) }, closed);
export const checkout = t.Object({ ...cart.properties, quote: hash, acceptTerms: t.Literal(true) }, closed);
export const quoteSchema = t.Object(
  {
    quote: hash,
    assetId: inventorySchema.properties.assetId,
    total: minor,
    lines: t.Array(line, { maxItems: 12 }),
    cycles: t.Array(t.Array(id)),
  },
  closed,
);
export const listing = t.Object({ id, stamp: hash, active: t.Boolean(), price }, closed);
export const adjustment = t.Object({ kind: t.Literal('credit'), orderId: subject, revision, units: price }, closed);
export const orderAction = t.Union([
  t.Object({ kind: t.Literal('refund'), orderId: subject, revision }, closed),
  t.Object({ kind: t.Literal('settle'), orderId: subject, revision }, closed),
]);
export const receiptSchema = t.Object(
  {
    orders: t.Array(subject, { maxItems: 12 }),
    operation: t.Union([t.Literal('checkout'), t.Literal('settle'), t.Literal('refund'), t.Literal('listing')]),
  },
  closed,
);
export type ShopReceipt = Static<typeof receiptSchema>;
export type ShopCommand =
  | Static<typeof checkout>
  | Static<typeof orderAction>
  | Static<typeof listing>
  | Static<typeof adjustment>;
export const historyQuery = t.Object({ before: t.Optional(subject) }, closed);
export const fileRequest = t.Object(
  { orderId: subject, sha256: hash, offset: t.Integer({ minimum: 0, maximum: 32 * 1024 ** 2 }) },
  closed,
);
export const chunkSchema = t.Object(
  { sha256: hash, offset: t.Integer(), size: t.Integer(), data: t.String({ maxLength: 350000 }) },
  closed,
);
const order = t.Object(
  {
    orderId: subject,
    revision,
    createdAt: t.String(),
    offer: t.Object(terms, closed),
    refunded: minor,
    fee: minor,
    proceeds: minor,
    ownShare: t.Union([minor, t.Null()]),
    status: t.Union([t.Literal('held'), t.Literal('settled'), t.Literal('refunded')]),
    downloadable: t.Boolean(),
    transactions: t.Array(t.String()),
  },
  closed,
);
export const shopPage = t.Object(
  {
    assetId: inventorySchema.properties.assetId,
    feeBps: t.Integer(),
    offers: t.Array(offer),
    orders: t.Array(order),
    next: t.Union([subject, t.Null()]),
  },
  closed,
);
export type ShopPage = Static<typeof shopPage>;
export type ShopInput = Static<typeof fileRequest>;
export type ShopQuote = Static<typeof quoteSchema>;
export type ShopRequest = { accountId: string; deadline: number };
export interface AssetShopPort {
  page(request: ShopRequest, seller: boolean, before?: string): Promise<ShopPage>;
  quote(request: ShopRequest, ids: string[]): Promise<ShopQuote>;
  commit(request: ShopRequest, key: string, input: ShopCommand): Promise<ShopReceipt>;
  file(request: ShopRequest, input: ShopInput): Promise<Static<typeof chunkSchema>>;
}
