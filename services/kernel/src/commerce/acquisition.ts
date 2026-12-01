import type { PoolClient } from 'pg';
import {
  contentEditionBenefitBinding,
  contentPostBenefitBinding,
  copyContentEditionBenefit,
  copyContentPostBenefit,
} from '../access/authenticated-benefit.ts';
import { AccessUnavailableError } from '../access/unavailable.ts';
import type { AccountActor } from '../request/access.ts';
import { newId, routeOf } from '../route/route.ts';
import { decodeCapturedContentEdition, decodeCapturedContentPost } from './benefit.ts';
import type { CapturedContentEdition, CapturedContentPost, CheckoutSnapshot, Order } from './model.ts';
import lock from './acquisition-lock.sql';
import reserve from './acquisition-reserve.sql';
import owned from './acquisition-owned.sql';
import pending from './acquisition-pending.sql';
import disposition from './acquisition-disposition.sql';
import cash from './acquisition-cash.sql';
import orderRead from './store-order-read.sql';
import workOwned from './work-buyout-acquisition-owned.sql';
import workPending from './work-buyout-acquisition-pending.sql';
import { decodeWorkBuyoutTerms, workBuyoutAcquisitionKey, type WorkBuyoutTerms } from './work-buyout.ts';

type Client = Pick<PoolClient, 'query'>;
type CapturedBenefit = CapturedContentEdition | CapturedContentPost | WorkBuyoutTerms;
type NativeCapture = Pick<Order, 'contentEdition' | 'contentPost' | 'workBuyout'>;

export class BenefitAcquisitionError extends Error {
  constructor(
    readonly code: 'benefit_already_owned' | 'acquisition_pending',
    readonly locators: Readonly<{ orderId?: string; entitlementId?: string }>,
  ) {
    super(code === 'benefit_already_owned' ? 'Benefit already owned' : 'Acquisition pending');
    this.name = 'BenefitAcquisitionError';
  }
}

function captureOf(value: NativeCapture): CapturedBenefit | null {
  const captures = [value.contentEdition, value.contentPost, value.workBuyout].filter((capture) => capture != null);
  if (captures.length > 1) throw new AccessUnavailableError('overloaded');
  return captures[0] ?? null;
}

function key(buyerAccountId: string, capture: CapturedBenefit) {
  const route = routeOf(buyerAccountId);
  if (route === null) throw new TypeError('Invalid acquisition buyer');
  if ('kind' in capture) return { route, buyer_account_id: buyerAccountId, benefit: workBuyoutAcquisitionKey(capture) };
  const benefit =
    capture.benefit.kind === 'content-edition'
      ? copyContentEditionBenefit(capture.benefit)
      : copyContentPostBenefit(capture.benefit);
  return { route, buyer_account_id: buyerAccountId, benefit: JSON.stringify(benefit) };
}

function sameBenefit(
  row: {
    contentEdition: string | null;
    contentPost: string | null;
    workBuyout?: string | null;
  },
  capture: CapturedBenefit,
): boolean {
  const { contentEdition: editionSerialized, contentPost: postSerialized, workBuyout } = row;
  if ('kind' in capture)
    return (
      editionSerialized === null &&
      postSerialized === null &&
      workBuyout != null &&
      workBuyoutAcquisitionKey(decodeWorkBuyoutTerms(JSON.parse(workBuyout))) === workBuyoutAcquisitionKey(capture)
    );
  if (workBuyout != null) return false;
  if (capture.benefit.kind === 'content-edition') {
    if (postSerialized !== null) return false;
    const actual = decodeCapturedContentEdition(editionSerialized);
    return (
      actual !== null && contentEditionBenefitBinding(actual.benefit) === contentEditionBenefitBinding(capture.benefit)
    );
  }
  if (editionSerialized !== null) return false;
  const actual = decodeCapturedContentPost(postSerialized);
  return actual !== null && contentPostBenefitBinding(actual.benefit) === contentPostBenefitBinding(capture.benefit);
}

/** Caller owns the buyer-home transaction. No pool, provider or Content checkout is acquired here. */
export async function lockBenefitAcquisition(
  client: Client,
  order: Pick<Order, 'id' | 'buyerAccountId'> & NativeCapture,
) {
  const capture = captureOf(order);
  if (!capture) return null; // Historical subject-only UNKNOWN is not an acquisition slot.
  const input = key(order.buyerAccountId, capture);
  if (routeOf(order.id) !== input.route) throw new TypeError('Invalid acquisition order');
  const row = await lock.run(client, { ...input, slot_id: newId(input.route), order_id: order.id });
  if (!row || routeOf(row.orderId) !== input.route) throw new AccessUnavailableError('overloaded');
  return row.orderId;
}

function workLookup(input: ReturnType<typeof key>, terms: WorkBuyoutTerms) {
  return {
    route: input.route,
    buyer_account_id: input.buyer_account_id,
    work_id: terms.workId,
    programme_id: terms.programmeId,
  };
}

/** Must run after current authorization/replay and exact native benefit capture. */
export async function admitBenefitAcquisition(
  client: Client,
  buyer: AccountActor,
  orderId: string,
  nativeCapture: NativeCapture,
): Promise<void> {
  const capture = captureOf(nativeCapture);
  if (!capture) throw new AccessUnavailableError('overloaded');
  const input = key(buyer.accountId, capture);
  await lockBenefitAcquisition(client, { id: orderId, buyerAccountId: buyer.accountId, ...nativeCapture });
  const work = 'kind' in capture ? workLookup(input, capture) : null;
  const active = work ? await workOwned.run(client, work) : await owned.run(client, input);
  const unresolved = active ? null : work ? await workPending.run(client, work) : await pending.run(client, input);
  const priorId = active?.orderId ?? unresolved?.id;
  if (priorId !== undefined) {
    // Validate the actual native own order as well as the exact entitlement, never a projected locator.
    const prior = await orderRead.run(client, { route: input.route, id: priorId, receipt: false });
    if (
      !prior ||
      routeOf(priorId) !== input.route ||
      prior.buyerAccountId !== buyer.accountId ||
      !sameBenefit(prior, capture) ||
      (active &&
        (routeOf(active.id) !== input.route ||
          active.accountId !== buyer.accountId ||
          !sameBenefit(active, capture))) ||
      (unresolved && (unresolved.buyerAccountId !== buyer.accountId || !sameBenefit(unresolved, capture)))
    )
      throw new AccessUnavailableError('overloaded');
    throw new BenefitAcquisitionError(active ? 'benefit_already_owned' : 'acquisition_pending', {
      ...(buyer.scopes.includes('order:read') ? { orderId: priorId } : {}),
      ...(active && buyer.scopes.includes('entitlement:read') ? { entitlementId: active.id } : {}),
    });
  }
  await reserve.run(client, { ...input, order_id: orderId });
}

/** Slot serialization must be held before the first order lock in refresh application. */
export async function canActivateBenefit(client: Client, order: Order): Promise<boolean> {
  const capture = captureOf(order);
  if (!capture) return false;
  const incumbent = await lockBenefitAcquisition(client, order);
  if (incumbent !== order.id) return false;
  const input = key(order.buyerAccountId, capture);
  const active =
    'kind' in capture ? await workOwned.run(client, workLookup(input, capture)) : await owned.run(client, input);
  return !active || active.orderId === order.id;
}

export type AcquisitionRelease = 'no-creation' | 'cancelled-no-charge' | 'refunded' | 'lost-dispute';

/** Pure interpretation of an already verified, complete current native refresh, never a client status.
 * Unknown associations, pending obligations and absent actual adverse movements stay conservative.
 */
export function verifiedAcquisitionRelease(order: Order, snapshot: CheckoutSnapshot): AcquisitionRelease | null {
  if (
    snapshot.sessionId !== order.checkoutSessionId ||
    snapshot.clientReferenceId !== order.id ||
    snapshot.metadataOrderId !== order.id
  )
    return null;
  if (order.settlement !== 'paid') {
    return snapshot.paymentStatus === 'unpaid' &&
      (snapshot.status === 'expired' || snapshot.status === 'complete') &&
      snapshot.paymentIntentId?.startsWith('pi_') &&
      snapshot.paymentIntentStatus === 'canceled' &&
      snapshot.chargeId === null &&
      snapshot.chargeAmountMinor === null &&
      snapshot.transactions.length === 0 &&
      snapshot.refunds.length === 0 &&
      snapshot.disputes.length === 0
      ? 'cancelled-no-charge'
      : null;
  }
  if (
    snapshot.status !== 'complete' ||
    snapshot.paymentStatus !== 'paid' ||
    snapshot.paymentIntentStatus !== 'succeeded' ||
    !snapshot.paymentIntentId ||
    !snapshot.chargeId ||
    !snapshot.chargeAmountMinor ||
    snapshot.chargeAmountMinor !== snapshot.amountTotalMinor
  )
    return null;
  if (
    snapshot.refunds.some((r) => !['succeeded', 'failed', 'canceled'].includes(r.status)) ||
    snapshot.disputes.some((d) => !['lost', 'won', 'warning_closed', 'prevented'].includes(d.status))
  )
    return null;
  const succeeded = snapshot.refunds.filter((r) => r.status === 'succeeded');
  const backed = (kind: 'refund' | 'dispute', id: string, amount: number) =>
    snapshot.transactions.some((t) => t.kind === kind && t.sourceId === id && t.amountMinor === -amount);
  if (
    succeeded.reduce((sum, r) => sum + r.amountMinor, 0) === snapshot.chargeAmountMinor &&
    succeeded.every((r) => backed('refund', r.id, r.amountMinor))
  )
    return 'refunded';
  if (snapshot.disputes.some((d) => d.status === 'lost' && backed('dispute', d.id, d.amountMinor)))
    return 'lost-dispute';
  return null;
}

/** Native order revision is held by the creation/refresh apply; this metadata never rewrites money/history. */
export async function recordAcquisitionDisposition(
  client: Client,
  order: Pick<Order, 'id' | 'buyerAccountId' | 'revision'> & NativeCapture,
  release: AcquisitionRelease | null,
) {
  if (!captureOf(order)) return false;
  if (
    (release === 'no-creation' || release === 'cancelled-no-charge') &&
    (await cash.run(client, { route: routeOf(order.id)!, order_id: order.id })).hasCash
  )
    release = null;
  return (
    (await disposition.run(client, {
      route: routeOf(order.id)!,
      order_id: order.id,
      buyer_account_id: order.buyerAccountId,
      revision: order.revision,
      disposition: release ?? '',
    })) !== null
  );
}
