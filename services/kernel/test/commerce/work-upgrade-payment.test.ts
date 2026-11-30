import { expect, test } from 'bun:test';
import type {
  CapturedContentEdition,
  CapturedContentPost,
  CheckoutSnapshot,
  Entitlement,
  Order,
} from '../../src/commerce/model.ts';
import { readCommerceMoneyPolicy } from '../../src/commerce/money.ts';
import { chapterCreditEvidence, type PurchasedChapterMembership } from '../../src/commerce/work-upgrade-evidence.ts';
import { observeChapterCreditPayment } from '../../src/commerce/work-upgrade-payment.ts';
import { quoteWorkUpgrade, type WorkUpgradeOffer } from '../../src/commerce/work-upgrade-quote.ts';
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

const post: CapturedContentPost = {
  benefit: {
    kind: 'content-post',
    resourceType: 'content.post',
    resource: { id: newId(211), route: 211 },
    action: 'post:read',
  },
  creatorAccountId: order.creatorAccountId,
  targetSubjectId: order.targetSubjectId,
  saleTermsReference: 'content-post-revisions-v1',
  delivery: 'eligible-post-revisions',
  acquisition: 'one-time-account-bound',
  quantity: 1,
};
const membership: PurchasedChapterMembership = {
  benefit: post.benefit,
  creatorAccountId: order.creatorAccountId,
  workId: newId(211),
  programmeId: newId(211),
  chapterId: newId(211),
  revision: 'binding-1',
};
const entitlement: Entitlement = {
  id: newId(731),
  accountId: order.buyerAccountId,
  orderId: order.id,
  offerId: order.offerId,
  targetSubjectId: order.targetSubjectId,
  contentPost: post,
  grantedAt: order.observedAt!,
  revokedAt: null,
  revokeReason: null,
  revision: 2,
};

test('requires the exact captured benefit on both the order and the current entitlement', () => {
  const bought = { ...order, contentPost: post };
  const evidence = () => chapterCreditEvidence(bought, entitlement, membership, snapshot);
  expect(evidence()).toMatchObject({
    orderId: order.id,
    entitlementId: entitlement.id,
    chapterId: membership.chapterId,
    chapterBindingRevision: membership.revision,
    principalMinor: 500,
  });
  expect(chapterCreditEvidence(order, entitlement, membership, snapshot)).toBeNull();
  expect(chapterCreditEvidence(bought, { ...entitlement, accountId: newId(731) }, membership, snapshot)).toBeNull();
  expect(chapterCreditEvidence(bought, { ...entitlement, revokeReason: 'refund' }, membership, snapshot)).toBeNull();
  expect(
    chapterCreditEvidence(
      bought,
      entitlement,
      { ...membership, benefit: { ...post.benefit, resource: { id: newId(211), route: 211 } } },
      snapshot,
    ),
  ).toBeNull();

  const edition: CapturedContentEdition = {
    ...post,
    benefit: {
      kind: 'content-edition',
      resourceType: 'content.edition',
      action: 'edition:read',
      resource: { id: newId(211), route: 211 },
      version: { revisionId: newId(211), sha256: 'a'.repeat(64) },
    },
    source: { threadId: newId(211), postId: post.benefit.resource.id, licence: 'test-fixture' },
    saleTermsReference: 'edition-terms',
    delivery: 'fixed-content-edition',
  };
  const editionOrder = { ...order, contentEdition: edition };
  const editionEntitlement = { ...entitlement, contentPost: null, contentEdition: edition };
  expect(
    chapterCreditEvidence(editionOrder, editionEntitlement, { ...membership, benefit: edition.benefit }, snapshot),
  ).not.toBeNull();
  for (const version of [
    { ...edition.benefit.version, revisionId: newId(211) },
    { ...edition.benefit.version, sha256: 'b'.repeat(64) },
  ]) {
    expect(
      chapterCreditEvidence(
        editionOrder,
        editionEntitlement,
        { ...membership, benefit: { ...edition.benefit, version } },
        snapshot,
      ),
    ).toBeNull();
  }
});

test('uses the Content owner chapter identity across separate paid language benefits', () => {
  const original = chapterCreditEvidence({ ...order, contentPost: post }, entitlement, membership, snapshot)!;
  const translatedPost = { ...post, benefit: { ...post.benefit, resource: { id: newId(211), route: 211 } } };
  const translatedOrder = {
    ...order,
    id: newId(731),
    checkoutSessionId: 'cs_translation',
    contentPost: translatedPost,
  };
  const translated = chapterCreditEvidence(
    translatedOrder,
    { ...entitlement, id: newId(731), orderId: translatedOrder.id, contentPost: translatedPost },
    { ...membership, benefit: translatedPost.benefit, revision: 'translated-binding-1' },
    {
      ...snapshot,
      sessionId: translatedOrder.checkoutSessionId,
      clientReferenceId: translatedOrder.id,
      metadataOrderId: translatedOrder.id,
      paymentIntentId: 'pi_translation',
      chargeId: 'ch_translation',
    },
  )!;
  const offer: WorkUpgradeOffer = {
    id: order.offerId,
    revision: 1,
    title: 'Complete Work',
    creatorAccountId: order.creatorAccountId,
    targetSubjectId: membership.workId,
    currency: 'usd',
    moneyUnit: unit,
    unitAmountMinor: 700,
    taxCode: order.taxCode,
    taxBehavior: 'exclusive',
    royaltyBasisPoints: order.royaltyBasisPoints,
    state: 'active',
    workBuyout: {
      kind: 'work-buyout-v1',
      workId: membership.workId,
      programmeId: membership.programmeId,
      phase: 'complete',
      delivery: 'current-and-future-eligible-releases',
    },
  };
  const policy = readCommerceMoneyPolicy({});
  expect(translated.chapterId).toBe(original.chapterId);
  expect(quoteWorkUpgrade(offer, order.buyerAccountId, [original], policy).creditMinor).toBe(500);
  expect(quoteWorkUpgrade(offer, order.buyerAccountId, [original, translated], policy).creditMinor).toBe(0);
});
