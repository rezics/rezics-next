import { canActivateBenefit, lockBenefitAcquisition } from './acquisition.ts';
import type { StripeMoneyUnit } from './money.ts';
import { orderReceiptMoney } from './order-read.ts';
import offerLock from './store-offer-lock.sql';
import { routeOf } from '../route/route.ts';
import {
  decodeCapturedContentEdition,
  decodeCapturedContentPost,
  encodeCapturedContentEdition,
  encodeCapturedContentPost,
} from './benefit.ts';
import type { PoolClient } from 'pg';
import type {
  CheckoutDecision,
  CheckoutSession,
  Entitlement,
  Offer,
  Order,
  SettlementState,
  StripeTransaction,
} from './model.ts';
import offerInsert from './store-offer-insert.sql';
import offerRead from './store-offer-read.sql';
import offerState from './store-offer-state.sql';
import offerPrice from './store-offer-price.sql';
import orderInsert from './store-order-insert.sql';
import orderRead from './store-order-read.sql';
import orderAccountPage from './order-account-page.sql';
import buyerOrdersCurrent from './store-order-buyer-current.sql';
import buyerOrderRead from './store-order-buyer-read.sql';
import orderSessionRead from './store-order-session-read.sql';
import orderSession from './store-order-session.sql';
import orderSettlement from './store-order-settlement.sql';
import orderLock from './store-order-lock.sql';
import orderRefresh from './store-order-refresh.sql';
import orderDecision from './store-order-decision.sql';
import orderFirstPaid from './store-order-first-paid.sql';
import entitlementRead from './store-entitlement-read.sql';
import entitlementOrder from './store-entitlement-order.sql';
import entitlementLock from './store-entitlement-lock.sql';
import entitlementList from './store-entitlement-list.sql';
import buyerEntitlementsCurrent from './store-entitlement-buyer-current.sql';
import buyerEntitlementRead from './store-entitlement-buyer-read.sql';
import entitlementInsert from './store-entitlement-insert.sql';
import entitlementChange from './store-entitlement-change.sql';
import transactionsRead from './store-transactions-read.sql';
import transactionsInsert from './store-transactions-insert.sql';
import transactionsCount from './store-transactions-count.sql';
import transactionsProbe from './store-transactions-probe.sql';
import transactionsNamed from './store-transactions-named.sql';
import {
  assertTransactionBound,
  CheckoutMismatchError,
  MovementIntegrityError,
  type PaidDisposition,
} from './settlement.ts';
import { interpretedTransactions } from './money-observation.ts';
import { MAX_ORDER_TRANSACTIONS } from './model.ts';
import { decodeWorkBuyoutTerms } from './work-buyout.ts';
import creditFunded from './work-upgrade-credit-funded.sql';

type Client = Pick<PoolClient, 'query'>;
// All projections normalize PostgreSQL scalars explicitly, so the minimal pg interface
// keeps execution to the declared statement without driver metadata queries.
function queryClient(client: Client): Client {
  return { query: client.query.bind(client) };
}
type WriteContext = { transactionId: string; time: string };
type OfferRow = NonNullable<Awaited<ReturnType<typeof offerRead.run>>>;
type OrderRow = Omit<NonNullable<Awaited<ReturnType<typeof orderRead.run>>>, 'chargeEvidence' | 'presentmentEvidence'>;
type EntitlementRow = NonNullable<Awaited<ReturnType<typeof entitlementRead.run>>>;

function required<T>(value: T | null): T {
  if (value === null) throw new Error('Commerce row is missing or its revision changed');
  return value;
}
function iso(value: string): string {
  return new Date(value).toISOString();
}
function workCapture(serialized: string | null | undefined): Pick<Order, 'workBuyout'> {
  return serialized == null ? {} : { workBuyout: decodeWorkBuyoutTerms(JSON.parse(serialized)) };
}
function asOffer(row: OfferRow): Offer {
  const { workBuyout, ...value } = row;
  return {
    ...value,
    ...workCapture(workBuyout),
    contentEdition: decodeCapturedContentEdition(row.contentEdition),
    contentPost: decodeCapturedContentPost(row.contentPost),
    moneyUnit: row.moneyUnit === null ? null : (JSON.parse(row.moneyUnit) as StripeMoneyUnit),
    taxBehavior: row.taxBehavior as 'exclusive' | null,
    unitAmountMinor: Number(row.unitAmountMinor),
  };
}
function asOrder(row: OrderRow): Order {
  const { workBuyout, ...value } = row;
  return {
    ...value,
    ...workCapture(workBuyout),
    contentEdition: decodeCapturedContentEdition(row.contentEdition),
    contentPost: decodeCapturedContentPost(row.contentPost),
    moneyUnit: row.moneyUnit === null ? null : (JSON.parse(row.moneyUnit) as StripeMoneyUnit),
    taxBehavior: row.taxBehavior as 'exclusive' | null,
    unitAmountMinor: Number(row.unitAmountMinor),
    amountTaxMinor: row.amountTaxMinor === null ? null : Number(row.amountTaxMinor),
    createdAt: iso(row.createdAt),
    checkoutExpiresAt: row.checkoutExpiresAt === null ? null : iso(row.checkoutExpiresAt),
    observedAt: row.observedAt === null ? null : iso(row.observedAt),
  };
}
function asEntitlement(row: Omit<EntitlementRow, 'workBuyout'> & { workBuyout?: string | null }): Entitlement {
  const { workBuyout, ...value } = row;
  return {
    ...value,
    ...workCapture(workBuyout),
    contentEdition: decodeCapturedContentEdition(row.contentEdition),
    contentPost: decodeCapturedContentPost(row.contentPost),
    grantedAt: iso(row.grantedAt),
    revokedAt: row.revokedAt === null ? null : iso(row.revokedAt),
  };
}
function write(context: WriteContext) {
  return { transaction_id: context.transactionId, time: context.time };
}

export async function insertOffer(
  client: Client,
  route: number,
  offer: Omit<Offer, 'state' | 'revision'>,
  context: WriteContext,
): Promise<Offer> {
  return asOffer(
    required(
      await offerInsert.run(queryClient(client), {
        route,
        id: offer.id,
        creator_account_id: offer.creatorAccountId,
        target_subject_id: offer.targetSubjectId,
        content_edition: encodeCapturedContentEdition(offer.contentEdition) ?? '',
        content_post: encodeCapturedContentPost(offer.contentPost) ?? '',
        work_buyout: offer.workBuyout ? JSON.stringify(decodeWorkBuyoutTerms(offer.workBuyout)) : '',
        title: offer.title,
        currency: offer.currency,
        unit_amount_minor: offer.unitAmountMinor,
        tax_code: offer.taxCode,
        money_unit: offer.moneyUnit ? JSON.stringify(offer.moneyUnit) : '',
        tax_behavior: offer.taxBehavior ?? '',
        royalty_basis_points: offer.royaltyBasisPoints,
        updated_at: context.time,
        ...write(context),
      }),
    ),
  );
}
export async function readOffer(client: Client, route: number, id: string): Promise<Offer | null> {
  const row = await offerRead.run(queryClient(client), { route, id });
  return row ? asOffer(row) : null;
}
/** Serialize repricing with delisting and other revisions on the creator home. */
export async function lockOffer(client: Client, route: number, id: string): Promise<Offer | null> {
  const row = await offerLock.run(queryClient(client), { route, id });
  return row ? asOffer(row) : null;
}
export async function setOfferState(
  client: Client,
  route: number,
  id: string,
  state: Offer['state'],
  context: WriteContext,
): Promise<Offer> {
  return asOffer(required(await offerState.run(queryClient(client), { route, id, state, ...write(context) })));
}
export async function reviseOfferPrice(
  client: Client,
  route: number,
  id: string,
  unitAmountMinor: number,
  money: Readonly<{ moneyUnit: StripeMoneyUnit; taxBehavior: 'exclusive' }>,
  context: WriteContext,
): Promise<Offer | null> {
  const row = await offerPrice.run(queryClient(client), {
    route,
    id,
    unit_amount_minor: unitAmountMinor,
    money_unit: JSON.stringify(money.moneyUnit),
    tax_behavior: money.taxBehavior,
    ...write(context),
  });
  return row ? asOffer(row) : null;
}
export async function insertOrder(
  client: Client,
  route: number,
  input: { id: string; buyerAccountId: string; offer: Offer; unitAmountMinor?: number },
  context: WriteContext,
): Promise<Order> {
  const { offer } = input;
  return asOrder(
    required(
      await orderInsert.run(queryClient(client), {
        route,
        id: input.id,
        buyer_account_id: input.buyerAccountId,
        offer_id: offer.id,
        offer_revision: offer.revision,
        target_subject_id: offer.targetSubjectId,
        content_edition: encodeCapturedContentEdition(offer.contentEdition) ?? '',
        content_post: encodeCapturedContentPost(offer.contentPost) ?? '',
        work_buyout: offer.workBuyout ? JSON.stringify(offer.workBuyout) : '',
        creator_account_id: offer.creatorAccountId,
        title: offer.title,
        currency: offer.currency,
        unit_amount_minor: input.unitAmountMinor ?? offer.unitAmountMinor,
        tax_code: offer.taxCode,
        money_unit: offer.moneyUnit ? JSON.stringify(offer.moneyUnit) : '',
        tax_behavior: offer.taxBehavior ?? '',
        royalty_basis_points: offer.royaltyBasisPoints,
        updated_at: context.time,
        ...write(context),
      }),
    ),
  );
}
/** One buyer-local keyset; the caller owns the repeatable-read snapshot and epoch check. */
export async function listBuyerOrders(
  client: Client,
  route: number,
  buyerAccountId: string,
  page: { after: string | null; limit: number },
) {
  if (!Number.isInteger(page.limit) || page.limit < 1 || page.limit > 101)
    throw new RangeError('Buyer order page must contain 1 to 101 rows');
  const rows = await orderAccountPage.run(queryClient(client), {
    route,
    buyer_account_id: buyerAccountId,
    after: page.after ?? 'ffffffff-ffff-ffff-ffff-ffffffffffff',
    limit: page.limit,
  });
  return rows.map((row) => ({
    ...row,
    contentEdition: decodeCapturedContentEdition(row.contentEdition),
    contentPost: decodeCapturedContentPost(row.contentPost),
    moneyUnit: row.moneyUnit === null ? null : (JSON.parse(row.moneyUnit) as StripeMoneyUnit),
    taxBehavior: row.taxBehavior as 'exclusive' | null,
    unitAmountMinor: Number(row.unitAmountMinor),
    amountTaxMinor: row.amountTaxMinor === null ? null : Number(row.amountTaxMinor),
    createdAt: iso(row.createdAt),
    checkoutExpiresAt: row.checkoutExpiresAt === null ? null : iso(row.checkoutExpiresAt),
  }));
}
/** Refreshes only the selected buyer-owned rows after a foreign summary read. */
export async function readBuyerOrdersCurrent(
  client: Client,
  route: number,
  buyerAccountId: string,
  ids: readonly string[],
) {
  if (ids.length === 0) return [];
  const rows = await buyerOrdersCurrent.run(queryClient(client), {
    route,
    buyer_account_id: buyerAccountId,
    ids: [...ids],
  });
  return rows.map((row) => ({
    ...row,
    contentEdition: decodeCapturedContentEdition(row.contentEdition),
    contentPost: decodeCapturedContentPost(row.contentPost),
    moneyUnit: row.moneyUnit === null ? null : (JSON.parse(row.moneyUnit) as StripeMoneyUnit),
    taxBehavior: row.taxBehavior as 'exclusive' | null,
    unitAmountMinor: Number(row.unitAmountMinor),
    amountTaxMinor: row.amountTaxMinor === null ? null : Number(row.amountTaxMinor),
    createdAt: iso(row.createdAt),
    checkoutExpiresAt: row.checkoutExpiresAt === null ? null : iso(row.checkoutExpiresAt),
  }));
}
export async function readOrder(client: Client, route: number, id: string): Promise<Order | null> {
  const row = await orderRead.run(queryClient(client), { route, id, receipt: false });
  if (!row) return null;
  const { chargeEvidence: _, presentmentEvidence: __, ...order } = row;
  return asOrder(order);
}

type OrderPaymentBinding = Readonly<{
  orderId: string;
  buyerAccountId: string;
  creatorAccountId: string;
  offerId: string;
  offerRevision: number;
}>;

/** Historical settlement evidence. The caller owns current buyer admission. */
export async function readOrderFirstPaid(
  client: Client,
  input: OrderPaymentBinding,
): Promise<Readonly<{ firstPaidAt: string; transactionId: string }> | null> {
  const receipt = await readOrderPaidDisposition(client, input);
  return receipt ? { firstPaidAt: receipt.firstPaidAt, transactionId: receipt.transactionId } : null;
}

/** Buyer-home payment evidence. It cannot replace current admission or a benefit-specific grant. */
export async function readOrderPaidDisposition(
  client: Client,
  input: OrderPaymentBinding,
): Promise<Readonly<{
  firstPaidAt: string;
  transactionId: string;
  disposition: Readonly<{ state: PaidDisposition; observedAt: string }> | null;
}> | null> {
  const route = routeOf(input.buyerAccountId);
  const sellerRoute = routeOf(input.creatorAccountId);
  if (
    route === null ||
    routeOf(input.orderId) !== route ||
    sellerRoute === null ||
    routeOf(input.offerId) !== sellerRoute ||
    !Number.isInteger(input.offerRevision) ||
    input.offerRevision < 1 ||
    input.offerRevision > 2_147_483_647
  )
    return null;
  const row = await orderFirstPaid.run(queryClient(client), {
    route,
    order_id: input.orderId,
    buyer_account_id: input.buyerAccountId,
    creator_account_id: input.creatorAccountId,
    offer_id: input.offerId,
    offer_revision: input.offerRevision,
  });
  if (!row?.firstPaidAt || !row.transactionId) return null;
  const state = row.paidDisposition;
  const observedAt = row.dispositionAt;
  const disposition =
    observedAt && (state === 'confirmed' || state === 'refund' || state === 'dispute')
      ? { state, observedAt: iso(observedAt) }
      : null;
  return { firstPaidAt: iso(row.firstPaidAt), transactionId: row.transactionId, disposition };
}

/** One order anchor plus two exact Session/context seeks, each capped at one row. */
export async function readBuyerOrder(client: Client, route: number, id: string) {
  const row = await orderRead.run(queryClient(client), { route, id, receipt: true });
  if (!row) return null;
  const { chargeEvidence, presentmentEvidence, ...captured } = row;
  const order = asOrder(captured);
  return { order, ...orderReceiptMoney(order, chargeEvidence, presentmentEvidence) };
}
/** A private point read includes the buyer predicate in SQL and its exact current entitlement locator. */
export async function readBuyerOrderForAccount(client: Client, route: number, id: string, buyerAccountId: string) {
  const row = await buyerOrderRead.run(queryClient(client), {
    route,
    id,
    buyer_account_id: buyerAccountId,
    receipt: true,
  });
  if (!row) return null;
  const { chargeEvidence, presentmentEvidence, entitlementId, ...captured } = row;
  // The ordinary buyer read excludes private Work programmes in SQL.
  const order = asOrder({ ...captured, workBuyout: null });
  return {
    order,
    entitlementId,
    ...orderReceiptMoney(order, chargeEvidence, presentmentEvidence),
  };
}
/** Caller retains this transaction and lock through completion lookup, claim or apply. */
export async function lockOrder(client: Client, route: number, id: string): Promise<Order | null> {
  const locked = await orderLock.run(queryClient(client), { route, id });
  return locked ? readOrder(client, route, id) : null;
}
export async function claimOrderRefresh(
  client: Client,
  route: number,
  order: Order,
  context: WriteContext,
): Promise<Order> {
  if (order.revision >= 2147483647) throw new RangeError('Commerce order revision exhausted');
  return asOrder(
    required(
      await orderRefresh.run(queryClient(client), {
        route,
        id: order.id,
        revision: order.revision,
        session_id: required(order.checkoutSessionId),
        ...write(context),
      }),
    ),
  );
}
export async function readOrderBySession(client: Client, route: number, sessionId: string): Promise<Order | null> {
  const row = await orderSessionRead.run(queryClient(client), { route, session_id: sessionId });
  return row ? asOrder(row) : null;
}
export async function recordCheckoutSession(
  client: Client,
  route: number,
  id: string,
  session: CheckoutSession,
  context: WriteContext,
): Promise<Order> {
  return asOrder(
    required(
      await orderSession.run(queryClient(client), {
        route,
        id,
        session_id: session.id,
        url: session.url,
        expires_at: session.expiresAt,
        ...write(context),
      }),
    ),
  );
}
export async function setOrderSettlement(
  client: Client,
  route: number,
  id: string,
  settlement: 'failed' | 'unknown',
  context: WriteContext,
): Promise<Order> {
  return asOrder(
    required(await orderSettlement.run(queryClient(client), { route, id, settlement, ...write(context) })),
  );
}
export async function readEntitlement(client: Client, route: number, id: string): Promise<Entitlement | null> {
  const row = await entitlementRead.run(queryClient(client), { route, id });
  return row ? asEntitlement(row) : null;
}
/** A private point read includes the buyer predicate in SQL. */
export async function readBuyerEntitlementForAccount(
  client: Client,
  route: number,
  id: string,
  accountId: string,
): Promise<Entitlement | null> {
  const row = await buyerEntitlementRead.run(queryClient(client), { route, id, account_id: accountId });
  return row ? asEntitlement(row) : null;
}
export async function readOrderEntitlement(
  client: Client,
  route: number,
  orderId: string,
): Promise<Entitlement | null> {
  const row = await entitlementOrder.run(queryClient(client), { route, order_id: orderId });
  return row ? asEntitlement(row) : null;
}
export async function listEntitlements(
  client: Client,
  route: number,
  accountId: string,
  page: { after: string | null; limit: number },
): Promise<Entitlement[]> {
  if (!Number.isInteger(page.limit) || page.limit < 1) throw new RangeError('Page limit must be a positive integer');
  const rows = await entitlementList.run(queryClient(client), {
    route,
    account_id: accountId,
    after: page.after ?? 'ffffffff-ffff-ffff-ffff-ffffffffffff',
    limit: Math.min(100, page.limit),
  });
  return rows.map(asEntitlement);
}
/** One bounded buyer-local entitlement keyset including the list reader's lookahead row. */
export async function listBuyerEntitlements(
  client: Client,
  route: number,
  accountId: string,
  page: { after: string | null; limit: number },
): Promise<Entitlement[]> {
  const rows = await entitlementList.run(queryClient(client), {
    route,
    account_id: accountId,
    after: page.after ?? 'ffffffff-ffff-ffff-ffff-ffffffffffff',
    limit: page.limit,
  });
  return rows.map(asEntitlement);
}
/** Refreshes selected buyer-owned entitlement status after foreign summary reads. */
export async function readBuyerEntitlementsCurrent(
  client: Client,
  route: number,
  accountId: string,
  ids: readonly string[],
): Promise<Entitlement[]> {
  if (ids.length === 0) return [];
  const rows = await buyerEntitlementsCurrent.run(queryClient(client), { route, account_id: accountId, ids: [...ids] });
  return rows.map(asEntitlement);
}
function asTransaction(row: Awaited<ReturnType<typeof transactionsRead.run>>[number]): StripeTransaction {
  return {
    id: row.id,
    kind: row.kind,
    sourceId: row.sourceId,
    currency: row.currency,
    amountMinor: Number(row.amountMinor),
    feeMinor: Number(row.feeMinor),
    netMinor: Number(row.netMinor),
    feeDetails: JSON.parse(row.feeDetails) as StripeTransaction['feeDetails'],
    exchangeRate: row.exchangeRate === null ? null : Number(row.exchangeRate),
    created: iso(row.created),
  };
}

/** Immutable source transactions named by one royalty effect, on the buyer's route. */
export async function readNamedOrderTransactions(
  client: Client,
  route: number,
  orderId: string,
  ids: readonly string[],
): Promise<StripeTransaction[]> {
  assertTransactionBound(ids);
  const rows = await transactionsNamed.run(queryClient(client), { route, ids: [...ids] });
  if (rows.some((row) => row.orderId !== orderId)) throw new MovementIntegrityError();
  return interpretedTransactions(client, route, orderId, rows.map(asTransaction));
}

export async function readOrderTransactions(
  client: Client,
  route: number,
  orderId: string,
): Promise<StripeTransaction[]> {
  const rows = await transactionsRead.run(queryClient(client), { route, order_id: orderId });
  return interpretedTransactions(client, route, orderId, rows.map(asTransaction));
}
export async function readSettlementState(
  client: Client,
  route: number,
  orderId: string,
  ids: readonly string[],
): Promise<SettlementState | null> {
  assertTransactionBound(ids);
  const order = await readOrder(client, route, orderId);
  if (!order) return null;
  const entitlement = await readOrderEntitlement(client, route, orderId);
  const transactions = await transactionsProbe.run(queryClient(client), { route, ids: [...ids] });
  return {
    order,
    entitlement,
    transactionIds: transactions.filter((t) => t.orderId === orderId).map((t) => t.id),
    retainedTransactions: transactions.map((row) => ({ ...asTransaction(row), orderId: row.orderId })),
  };
}

export type AppliedCheckoutDecision =
  | { changed: false }
  | {
      changed: true;
      moneyMetadataChanged?: true;
      order: Order;
      entitlement: Entitlement | null;
      entitlementAction: Extract<CheckoutDecision, { changed: true }>['entitlement'];
      newTransactions: StripeTransaction[];
    };

async function grantOrderEntitlement(
  client: Client,
  route: number,
  order: Order,
  context: WriteContext & { newEntitlementId: string },
): Promise<Entitlement> {
  return asEntitlement(
    required(
      await entitlementInsert.run(queryClient(client), {
        route,
        id: context.newEntitlementId,
        account_id: order.buyerAccountId,
        order_id: order.id,
        offer_id: order.offerId,
        target_subject_id: order.targetSubjectId,
        content_edition: encodeCapturedContentEdition(order.contentEdition) ?? '',
        content_post: encodeCapturedContentPost(order.contentPost) ?? '',
        work_buyout: order.workBuyout ? JSON.stringify(order.workBuyout) : '',
        ...write(context),
      }),
    ),
  );
}

/** Apply native credit fulfilment inside the original order and source-reservation transaction. */
export async function fulfilCreditFundedWorkOrder(
  client: Client,
  order: Order,
  binding: string,
  context: WriteContext & { newEntitlementId: string },
): Promise<{ order: Order; entitlement: Entitlement } | null> {
  const route = routeOf(order.buyerAccountId);
  if (
    route === null ||
    routeOf(order.id) !== route ||
    routeOf(context.newEntitlementId) !== route ||
    !order.workBuyout ||
    !(await canActivateBenefit(client, order))
  )
    return null;
  const row = await creditFunded.run(queryClient(client), {
    route,
    order_id: order.id,
    buyer_account_id: order.buyerAccountId,
    creator_account_id: order.creatorAccountId,
    offer_id: order.offerId,
    offer_revision: order.offerRevision,
    work_id: order.workBuyout.workId,
    work_buyout: JSON.stringify(order.workBuyout),
    transaction_id: context.transactionId,
    binding,
  });
  if (!row) return null;
  const completed: Order = { ...order, settlement: 'paid', revision: row.revision };
  return { order: completed, entitlement: await grantOrderEntitlement(client, route, completed, context) };
}

/** The caller owns the transaction. Lock the order before checking either expected revision,
 * so a competing decision either completes first or observes a stale revision before any write.
 * The unique fulfilment index also protects against an incorrect second grant.
 */
export async function applyCheckoutDecision(
  client: Client,
  route: number,
  state: SettlementState,
  decision: CheckoutDecision,
  context: WriteContext & {
    newEntitlementId: string;
    amountTaxMinor?: number | null;
    recordFirstPaid?: boolean;
    paidDisposition?: PaidDisposition | null;
    claimedRefresh?: boolean;
  },
): Promise<AppliedCheckoutDecision> {
  if (!decision.changed) return { changed: false };
  if (context.amountTaxMinor != null && (!Number.isSafeInteger(context.amountTaxMinor) || context.amountTaxMinor < 0))
    throw new RangeError('Invalid Checkout tax amount');
  if (decision.entitlement.kind === 'grant' || decision.entitlement.kind === 'restore')
    await lockBenefitAcquisition(client, state.order);
  const lockedOrder = required(await orderLock.run(queryClient(client), { route, id: state.order.id }));
  if (lockedOrder.revision !== state.order.revision) throw new Error('Commerce order revision changed');
  const currentEntitlement = await entitlementLock.run(queryClient(client), { route, order_id: state.order.id });
  if (currentEntitlement?.id !== state.entitlement?.id || currentEntitlement?.revision !== state.entitlement?.revision)
    throw new Error('Commerce entitlement revision changed');
  // Late money always applies, but another legitimate acquisition/active benefit owns the slot.
  const action =
    (state.order.contentEdition || state.order.contentPost || state.order.workBuyout) &&
    (decision.entitlement.kind === 'grant' || decision.entitlement.kind === 'restore') &&
    !(await canActivateBenefit(client, state.order))
      ? { kind: 'none' as const }
      : decision.entitlement;
  if (
    (action.kind === 'grant' && currentEntitlement) ||
    (action.kind !== 'grant' && action.kind !== 'none' && !currentEntitlement)
  )
    throw new Error('Checkout entitlement action conflicts with current state');
  if (decision.newTransactions.length) {
    const storedTransactions = await transactionsCount.run(queryClient(client), { route, order_id: state.order.id });
    if (storedTransactions.length + decision.newTransactions.length > MAX_ORDER_TRANSACTIONS)
      throw new CheckoutMismatchError('Checkout would exceed the order transaction limit');
  }
  const order = asOrder(
    required(
      await orderDecision.run(queryClient(client), {
        route,
        id: state.order.id,
        revision: state.order.revision,
        settlement: decision.settlement,
        payment_intent_id: decision.paymentIntentId ?? '',
        observed_at: decision.observedAt,
        amount_tax_minor: decision.settlement === 'paid' ? (context.amountTaxMinor ?? -1) : -1,
        record_first_paid: context.recordFirstPaid === true,
        paid_disposition: context.paidDisposition ?? '',
        claimed_refresh: context.claimedRefresh === true,
        ...write(context),
      }),
    ),
  );
  if (decision.newTransactions.length) {
    const inserted = await transactionsInsert.run(queryClient(client), {
      route,
      order_id: order.id,
      transactions: decision.newTransactions.map((t) => ({
        id: t.id,
        kind: t.kind,
        source_id: t.sourceId,
        currency: t.currency,
        amount_minor: t.amountMinor,
        fee_minor: t.feeMinor,
        net_minor: t.netMinor,
        fee_details: t.feeDetails,
        exchange_rate: t.exchangeRate,
        created: t.created,
      })),
      ...write(context),
    });
    if (inserted.length !== decision.newTransactions.length) throw new MovementIntegrityError();
  }
  let entitlement = currentEntitlement ? asEntitlement(currentEntitlement) : null;
  if (action.kind === 'grant') {
    entitlement = await grantOrderEntitlement(client, route, order, context);
  } else if (action.kind !== 'none') {
    const previous = required(entitlement);
    entitlement = asEntitlement(
      required(
        await entitlementChange.run(queryClient(client), {
          route,
          id: previous.id,
          revision: previous.revision,
          revoked_at:
            action.kind === 'restore' ? '' : action.kind === 'reason' ? required(previous.revokedAt) : context.time,
          revoke_reason: action.kind === 'restore' ? '' : action.reason,
          transaction_id: context.transactionId,
        }),
      ),
    );
  }
  return { changed: true, order, entitlement, entitlementAction: action, newTransactions: decision.newTransactions };
}

/** Native owner-scoped eligibility data for Accounts. This is not an opaque Access fact
 * and must never be accepted as one by a caller. No foreign home or provider is held.
 * Accounts still prepares/checks permission; Content still performs its final native checks.
 */
export async function readContentEditionEntitlement(
  client: Client,
  buyerAccountId: string,
  entitlementId: string,
): Promise<Entitlement | null> {
  const route = routeOf(buyerAccountId);
  if (route === null || routeOf(entitlementId) !== route) return null;
  const entitlement = await readEntitlement(client, route, entitlementId);
  return entitlement?.accountId === buyerAccountId &&
    entitlement.contentEdition !== null &&
    entitlement.contentEdition !== undefined &&
    entitlement.revokedAt === null
    ? entitlement
    : null;
}
