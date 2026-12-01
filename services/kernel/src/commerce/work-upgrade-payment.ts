import { createHash } from 'node:crypto';
import { StripeUnavailableError, type CheckoutSnapshot, type Order } from './model.ts';
import { recordedMoneyUnit, sameMoneyUnit } from './money.ts';
import { assertCheckoutEvidence } from './settlement.ts';
import type { ChapterCreditEvidence } from './work-upgrade-quote.ts';

type ChapterCreditPayment = Pick<ChapterCreditEvidence, 'principalMinor' | 'settlementEvidenceId' | 'adjustment'>;

/**
 * Interpret a fresh snapshot from the Commerce payment owner for the exact captured order.
 * The buyer-home command still owns the current order revision fence and source locking.
 */
export function observeChapterCreditPayment(order: Order, snapshot: CheckoutSnapshot): ChapterCreditPayment | null {
  const moneyUnit = recordedMoneyUnit(order.moneyUnit);
  const lastApplied = order.observedAt === null ? NaN : Date.parse(order.observedAt);
  const observed = Date.parse(snapshot.observedAt);
  if (
    order.settlement !== 'paid' ||
    order.taxBehavior !== 'exclusive' ||
    order.amountTaxMinor == null ||
    !order.checkoutSessionId ||
    snapshot.sessionId !== order.checkoutSessionId ||
    snapshot.clientReferenceId !== order.id ||
    snapshot.metadataOrderId !== order.id ||
    snapshot.status !== 'complete' ||
    snapshot.paymentStatus !== 'paid' ||
    snapshot.currency !== order.currency ||
    snapshot.amountSubtotalMinor !== order.unitAmountMinor ||
    snapshot.amountTaxMinor !== order.amountTaxMinor ||
    !sameMoneyUnit(moneyUnit, snapshot.integrationMoneyUnit) ||
    !(observed >= lastApplied)
  )
    return null;

  try {
    assertCheckoutEvidence(snapshot, true);
  } catch (error) {
    if (error instanceof StripeUnavailableError) return null;
    throw error;
  }

  let refundedGrossMinor = 0;
  for (const refund of snapshot.refunds) {
    if (refund.status === 'pending' || refund.status === 'requires_action') return null;
    if (refund.status === 'succeeded') refundedGrossMinor += refund.amountMinor;
  }
  const principalMinor = order.unitAmountMinor;
  let refundedPrincipalMinor: number;
  if (refundedGrossMinor === 0 || order.amountTaxMinor === 0) {
    refundedPrincipalMinor = refundedGrossMinor;
  } else if (refundedGrossMinor === snapshot.amountTotalMinor) {
    refundedPrincipalMinor = principalMinor;
  } else {
    // A taxed partial refund gives only gross. Its principal component is unknown.
    return null;
  }
  const dispute = snapshot.disputes.some(({ status }) => !['won', 'warning_closed', 'prevented'].includes(status))
    ? 'open-or-lost'
    : 'none';
  const settlementEvidenceId = createHash('sha256')
    .update(
      JSON.stringify([
        'chapter-credit-payment-v1',
        order.id,
        snapshot.sessionId,
        snapshot.paymentIntentId,
        snapshot.chargeId,
        order.currency,
        moneyUnit,
        principalMinor,
        order.amountTaxMinor,
        snapshot.refunds.map(({ id, status, amountMinor }) => JSON.stringify([id, status, amountMinor])).sort(),
        snapshot.disputes.map(({ id, status, amountMinor }) => JSON.stringify([id, status, amountMinor])).sort(),
      ]),
    )
    .digest('hex');
  return {
    principalMinor,
    settlementEvidenceId,
    adjustment: { state: 'complete', refundedPrincipalMinor, dispute },
  };
}
