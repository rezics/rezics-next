import { expect, test } from 'bun:test';
import type { CheckoutSnapshot, Order } from '../../src/commerce/model.ts';
import { observeChapterCreditPayment } from '../../src/commerce/work-upgrade-payment.ts';
import { newId } from '../../src/route/route.ts';

const unit = { system: 'stripe-api', exponent: 2, factsVersion: 'stripe-money-v1' } as const;
const order: Order = {
  id: newId(731),
  revision: 4,
  buyerAccountId: newId(731),
  creatorAccountId: newId(119),
  offerId: newId(119),
  offerRevision: 1,
  targetSubjectId: newId(211),
  title: 'Chapter',
  currency: 'usd',
  moneyUnit: unit,
  unitAmountMinor: 500,
  taxBehavior: 'exclusive',
  taxCode: 'txcd_10302000',
  royaltyBasisPoints: 9000,
  amountTaxMinor: 50,
  settlement: 'paid',
  checkoutSessionId: 'cs_paid',
  checkoutUrl: null,
  checkoutExpiresAt: null,
  createdAt: '2026-11-27T00:00:00Z',
  observedAt: '2026-11-27T00:01:00Z',
};
const snapshot: CheckoutSnapshot = {
  sessionId: 'cs_paid',
  clientReferenceId: order.id,
  metadataOrderId: order.id,
  livemode: false,
  status: 'complete',
  paymentStatus: 'paid',
  currency: 'usd',
  integrationMoneyUnit: unit,
  amountSubtotalMinor: 500,
  amountTaxMinor: 50,
  amountTotalMinor: 550,
  paymentIntentId: 'pi_paid',
  paymentIntentStatus: 'succeeded',
  chargeId: 'ch_paid',
  chargeAmountMinor: 550,
  refunds: [],
  disputes: [],
  transactions: [],
  observedAt: '2026-11-27T00:02:00Z',
};

test('excludes purchase tax and refuses to estimate the principal of a taxed partial refund', () => {
  expect(observeChapterCreditPayment(order, snapshot)).toMatchObject({
    principalMinor: 500,
    adjustment: { state: 'complete', refundedPrincipalMinor: 0, dispute: 'none' },
  });
  const refund = { id: 're_first', status: 'succeeded', amountMinor: 125 };
  expect(observeChapterCreditPayment(order, { ...snapshot, refunds: [refund] })).toBeNull();
  expect(observeChapterCreditPayment(order, { ...snapshot, refunds: [{ ...refund, amountMinor: 550 }] })).toMatchObject(
    { adjustment: { state: 'complete', refundedPrincipalMinor: 500 } },
  );
  expect(
    observeChapterCreditPayment(
      { ...order, amountTaxMinor: 0 },
      { ...snapshot, amountTaxMinor: 0, amountTotalMinor: 500, chargeAmountMinor: 500, refunds: [refund] },
    ),
  ).toMatchObject({ adjustment: { state: 'complete', refundedPrincipalMinor: 125 } });
});

test('requires exact current Checkout evidence and withholds pending adjustments', () => {
  for (const change of [
    { metadataOrderId: newId(731) },
    { clientReferenceId: newId(731) },
    { sessionId: 'cs_other' },
    { amountSubtotalMinor: 450 },
    { amountTaxMinor: 0 },
    { integrationMoneyUnit: null },
    { currency: 'eur' },
    { observedAt: order.createdAt },
    { chargeId: null },
    { paymentStatus: 'no_payment_required' },
    { refunds: [{ id: 're_pending', status: 'pending', amountMinor: 1 }] },
    { disputes: [{ id: 'du_unknown', status: 'unsupported', amountMinor: 1 }] },
  ] satisfies Partial<CheckoutSnapshot>[]) {
    expect(observeChapterCreditPayment(order, { ...snapshot, ...change })).toBeNull();
  }
  expect(observeChapterCreditPayment({ ...order, amountTaxMinor: null }, snapshot)).toBeNull();
  expect(observeChapterCreditPayment({ ...order, moneyUnit: null }, snapshot)).toBeNull();
});

test('binds consent to adverse evidence and keeps repeated observations stable', () => {
  const observe = (change: Partial<CheckoutSnapshot>) => observeChapterCreditPayment(order, { ...snapshot, ...change });
  const original = observe({})!;
  expect(observe({ observedAt: '2026-11-27T00:03:00Z' })).toEqual(original);

  const disputes = [
    { id: 'du_open', status: 'warning_under_review', amountMinor: 50 },
    { id: 'du_closed', status: 'won', amountMinor: 200 },
  ];
  const adverse = observe({ disputes })!;
  expect(adverse.adjustment).toMatchObject({ dispute: 'open-or-lost' });
  expect(adverse.settlementEvidenceId).not.toBe(original.settlementEvidenceId);
  expect(observe({ disputes: disputes.toReversed() })).toEqual(adverse);
  expect(observe({ disputes: [disputes[1]!] })!.adjustment).toMatchObject({ dispute: 'none' });
});
