import { memoizedValue } from '../memoized.ts';
import { Type as t, type Static } from 'typebox';
import { appliedPromotion, promotionRule, promotionCode, saleWindow } from '../economy/promotion-contract.ts';

export const shopFileBytes = 2 * 1024 ** 3;
export const shopChunkBytes = 256 * 1024;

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
    size: t.Integer({ minimum: 1, maximum: shopFileBytes }),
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
const plan = t.Object(
  {
    id,
    title: label,
    terms: t.String({ minLength: 1, maxLength: 2048 }),
    cadence: t.Union([t.Literal('month'), t.Literal('year')]),
    price,
    access: t.Array(id, { minItems: 1, maxItems: 8, uniqueItems: true }),
    keep: t.Integer({ minimum: 0, maximum: 8 }),
    discountTargets: required,
    discountBps: t.Integer({ minimum: 0, maximum: 9999 }),
    credits: minor,
  },
  closed,
);
export type ShopPlan = Static<typeof plan>;
export const approved = t.Object(
  { ...terms, creators: t.Array(creator, { minItems: 1, maxItems: 8 }), active: t.Boolean() },
  closed,
);
export function assetInventorySchema() {
  return memoizedValue(assetInventorySchema, () =>
    t.Object(
      {
        version: t.Literal(1),
        assetId: t.String({ pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$' }),
        feeBps: t.Integer({ minimum: 0, maximum: 10000 }),
        escrowAccountId: t.String({ maxLength: 36 }),
        feeAccountId: t.String({ maxLength: 36 }),
        offers: t.Array(approved, { minItems: 1, maxItems: 32 }),
        promotions: t.Optional(t.Array(promotionRule, { maxItems: 64 })),
        plans: t.Optional(t.Array(plan, { maxItems: 8 })),
      },
      closed,
    ),
  );
}
export type Inventory = Static<ReturnType<typeof assetInventorySchema>>;
export type Approval = Inventory['offers'][number];
const line = t.Object({ id, owned: t.Boolean(), units: minor, discount: minor, stamp: hash }, closed);
export const adjustment = t.Object({ kind: t.Literal('credit'), orderId: subject, revision, units: price }, closed);
const issue = t.Union([t.Literal('file'), t.Literal('launch'), t.Literal('refund')]);
const diagnostic = t.Union([t.Literal('none'), t.Literal('web'), t.Literal('cli'), t.Literal('launcher')]);
export const orderAction = t.Union([
  t.Object({ kind: t.Literal('support'), orderId: subject, revision, issue, diagnostic }, closed),
  t.Object({ kind: t.Literal('refund'), orderId: subject, revision }, closed),
  t.Object({ kind: t.Literal('settle'), orderId: subject, revision }, closed),
]);
export const receiptSchema = t.Object(
  {
    orders: t.Array(subject, { maxItems: 12 }),
    subscriptionId: t.Optional(subject),
    operation: t.Union([
      t.Literal('checkout'),
      t.Literal('support'),
      t.Literal('settle'),
      t.Literal('refund'),
      t.Literal('listing'),
      t.Literal('subscribe'),
      t.Literal('renew'),
      t.Literal('cancel'),
      t.Literal('claim'),
    ]),
  },
  closed,
);
export type ShopReceipt = Static<typeof receiptSchema>;
const current = { subscriptionId: subject, revision };
export const subscriptionAction = t.Union([
  t.Object(
    { kind: t.Literal('subscribe'), planId: id, review: hash, allowRenewal: t.Boolean(), acceptTerms: t.Literal(true) },
    closed,
  ),
  t.Object({ kind: t.Literal('renew'), ...current }, closed),
  t.Object({ kind: t.Literal('cancel'), ...current }, closed),
  t.Object({ kind: t.Literal('claim'), ...current, offerId: id, acceptTerms: t.Literal(true) }, closed),
]);
export type SubscriptionAction = Static<typeof subscriptionAction>;
export type ShopCommand =
  | SubscriptionAction
  | Static<ShopSchemas['checkout']>
  | Static<typeof orderAction>
  | Static<ShopSchemas['listing']>
  | Static<typeof adjustment>;
export const buyerHistoryQuery = t.Object({ before: t.Optional(subject), orderId: t.Optional(subject) }, closed);
export const historyQuery = t.Object({ before: t.Optional(subject) }, closed);
export const fileRequest = t.Object(
  { orderId: subject, sha256: hash, offset: t.Integer({ minimum: 0, maximum: shopFileBytes - 1 }) },
  closed,
);
export const benefitRequest = t.Object(
  {
    subscriptionId: subject,
    offerId: id,
    sha256: hash,
    offset: fileRequest.properties.offset,
  },
  closed,
);
export type BenefitRequest = Static<typeof benefitRequest>;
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
    paid: price,
    discount: minor,
    promotion: t.Union([label, t.Null()]),
    refunded: minor,
    fee: minor,
    proceeds: minor,
    ownShare: t.Union([minor, t.Null()]),
    status: t.Union([t.Literal('held'), t.Literal('settled'), t.Literal('refunded')]),
    downloadable: t.Boolean(),
    support: t.Optional(
      t.Object(
        {
          issue,
          diagnostic,
          deliverable: t.Boolean(),
          updatedAt: t.String(),
          status: t.Union([t.Literal('pending'), t.Literal('details'), t.Literal('answered')]),
          reply: t.Optional(t.String({ maxLength: 500 })),
        },
        closed,
      ),
    ),
    transactions: t.Array(t.String()),
  },
  closed,
);
const planReview = { plan, contents: t.Array(t.Object(terms, closed), { maxItems: 8 }), review: hash };
const submissionId = t.String({ pattern: '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' });
export const submissionQuery = t.Object({ before: t.Optional(submissionId) }, closed);

export function assetShopSchemas() {
  return memoizedValue(assetShopSchemas, () => {
    const inventorySchema = assetInventorySchema();
    const sale = t.Union([saleWindow, t.Null()]);
    const delivery = t.Union([
      t.Object(
        {
          kind: t.Literal('order'),
          orderId: subject,
          status: t.Union([t.Literal('held'), t.Literal('settled')]),
          transactionId: t.String(),
        },
        closed,
      ),
      t.Object({ kind: t.Literal('claim'), subscriptionId: subject, transactionId: t.String() }, closed),
      t.Object(
        { kind: t.Literal('period'), subscriptionId: subject, transactionId: t.String(), endsAt: t.String() },
        closed,
      ),
    ]);
    const offer = t.Object(
      { ...terms, stamp: hash, active: t.Boolean(), owned: t.Boolean(), sale, delivery: t.Optional(delivery) },
      closed,
    );
    const cart = t.Object(
      { ids: t.Array(id, { minItems: 1, maxItems: 8, uniqueItems: true }), code: t.Optional(promotionCode) },
      closed,
    );
    const checkout = t.Object({ ...cart.properties, quote: hash, acceptTerms: t.Literal(true) }, closed);
    const quoteSchema = t.Object(
      {
        quote: hash,
        assetId: inventorySchema.properties.assetId,
        total: minor,
        subtotal: minor,
        discount: minor,
        promotion: t.Union([appliedPromotion, t.Null()]),
        lines: t.Array(line, { maxItems: 12 }),
        cycles: t.Array(t.Array(id)),
      },
      closed,
    );
    const listing = t.Object({ id, stamp: hash, active: t.Boolean(), price, sale: t.Optional(sale) }, closed);
    const shopPage = t.Object(
      {
        assetId: inventorySchema.properties.assetId,
        feeBps: t.Integer(),
        offers: t.Array(offer),
        orders: t.Array(order),
        next: t.Union([subject, t.Null()]),
      },
      closed,
    );
    const subscriptionPage = t.Object(
      {
        assetId: inventorySchema.properties.assetId,
        feeBps: inventorySchema.properties.feeBps,
        plans: t.Array(t.Object(planReview, closed), { maxItems: 8 }),
        subscriptions: t.Array(
          t.Object(
            {
              ...current,
              ...planReview,
              periodId: subject,
              transactionId: t.String(),
              startsAt: t.String(),
              endsAt: t.String(),
              renewing: t.Boolean(),
              active: t.Boolean(),
              due: t.Boolean(),
              remainingClaims: t.Integer(),
              remainingCredits: minor,
              claimed: required,
              downloadable: required,
              claimable: required,
            },
            closed,
          ),
          { maxItems: 4 },
        ),
        next: t.Union([subject, t.Null()]),
      },
      closed,
    );
    const submissionCommand = t.Union([
      t.Object(
        {
          kind: t.Literal('submit'),
          submissionId,
          replaces: t.Optional(submissionId),
          proposal: approved,
          expectedAssetId: inventorySchema.properties.assetId,
          expectedFeeBps: inventorySchema.properties.feeBps,
        },
        closed,
      ),
      t.Object(
        {
          kind: t.Literal('upload'),
          submissionId,
          stamp: hash,
          sha256: hash,
          offset: t.Integer({ minimum: 0, maximum: shopFileBytes - 1 }),
          data: t.String({ minLength: 4, maxLength: 350000 }),
        },
        closed,
      ),
      t.Object({ kind: t.Literal('consent'), submissionId, stamp: hash }, closed),
      t.Object({ kind: t.Literal('withdraw'), submissionId, stamp: hash }, closed),
    ]);
    const submissionView = t.Object(
      {
        submissionId,
        assetId: inventorySchema.properties.assetId,
        feeBps: inventorySchema.properties.feeBps,
        stamp: hash,
        proposal: approved,
        accepted: t.Array(subject),
        files: t.Array(t.Object({ sha256: hash, received: minor }, closed)),
        ready: t.Boolean(),
        withdrawn: t.Boolean(),
        replaces: t.Optional(submissionId),
        review: t.Optional(t.Object({ at: t.String(), changes: t.Union([t.String(), t.Null()]) }, closed)),
      },
      closed,
    );
    const submissionPage = t.Object(
      { submissions: t.Array(submissionView), next: t.Union([submissionId, t.Null()]) },
      closed,
    );
    return {
      cart,
      checkout,
      quoteSchema,
      listing,
      shopPage,
      subscriptionPage,
      submissionCommand,
      submissionView,
      submissionPage,
    };
  });
}
type ShopSchemas = ReturnType<typeof assetShopSchemas>;
export type ShopPage = Static<ShopSchemas['shopPage']>;
export type DeliverySource = NonNullable<ShopPage['offers'][number]['delivery']>;
export type ShopOffer = Omit<ShopPage['offers'][number], 'delivery'>;
export type SubscriptionPage = Static<ShopSchemas['subscriptionPage']>;
export type SubmissionCommand = Static<ShopSchemas['submissionCommand']>;
export type SubmissionView = Static<ShopSchemas['submissionView']>;
export type SubmissionPage = Static<ShopSchemas['submissionPage']>;
export type ShopInput = Static<typeof fileRequest>;
export type ShopQuote = Static<ShopSchemas['quoteSchema']>;
export type ShopRequest = { accountId: string; deadline: number };
/** Workspace reads licenses on its own transaction and never needs checkout commands. */
export interface AssetLicenseReader<Transaction> {
  licenseChoices?(
    tx: Transaction,
    buyerId: string,
    selection: { before?: string; orderId?: string },
  ): Promise<{
    orders: { orderId: string; title: string; kind: string; version: string; seats: number; createdAt: string }[];
    next: string | null;
  }>;
  settledLicense?(
    tx: Transaction,
    buyerId: string,
    orderId: string,
  ): Promise<ShopPage['orders'][number]['offer'] | null>;
}

export interface AssetShopPort {
  page(request: ShopRequest, seller: boolean, before?: string, orderId?: string): Promise<ShopPage>;
  subscriptions(request: ShopRequest, before?: string): Promise<SubscriptionPage>;
  benefit(request: ShopRequest, input: BenefitRequest): Promise<Static<typeof chunkSchema>>;
  quote(request: ShopRequest, ids: string[], code?: string): Promise<ShopQuote>;
  submissions(request: ShopRequest, before?: string): Promise<SubmissionPage>;
  publish(request: ShopRequest, input: SubmissionCommand): Promise<SubmissionView>;
  commit(request: ShopRequest, key: string, input: ShopCommand): Promise<ShopReceipt>;
  file(request: ShopRequest, input: ShopInput): Promise<Static<typeof chunkSchema>>;
}
