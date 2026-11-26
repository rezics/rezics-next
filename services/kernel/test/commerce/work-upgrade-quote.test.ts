import { expect, test } from 'bun:test';
import {
  quoteWorkUpgrade,
  type ChapterCreditEvidence,
  type WorkUpgradeOffer,
} from '../../src/commerce/work-upgrade-quote.ts';

const unit = { system: 'stripe-api', exponent: 2, factsVersion: 'stripe-money-v1' } as const;
const offer: WorkUpgradeOffer = {
  offerId: 'whole-offer',
  offerRevision: 4,
  workId: 'work',
  creatorAccountId: 'author',
  currency: 'usd',
  moneyUnit: unit,
  amountMinor: 700,
};
const paid: ChapterCreditEvidence = {
  orderId: 'order-a',
  orderRevision: 2,
  entitlementId: 'entitlement-a',
  entitlementRevision: 5,
  settlementEvidenceId: 'settlement-a',
  chapterBindingRevision: 'chapter-binding-a',
  buyerAccountId: 'reader',
  creatorAccountId: 'author',
  workId: 'work',
  chapterId: 'chapter-a',
  currency: 'usd',
  moneyUnit: unit,
  settlement: 'paid',
  entitlementState: 'active',
  principalMinor: 500,
  adjustment: { state: 'complete', refundedPrincipalMinor: 125, dispute: 'none' },
};
const other: ChapterCreditEvidence = {
  ...paid,
  orderId: 'order-b',
  entitlementId: 'entitlement-b',
  settlementEvidenceId: 'settlement-b',
  chapterBindingRevision: 'chapter-binding-b',
  chapterId: 'chapter-b',
};

test('binds reproducible credits to the buyer, offer revision and source order revisions', () => {
  const quote = quoteWorkUpgrade(offer, 'reader', [other, paid]);
  expect(quote).toEqual(quoteWorkUpgrade(offer, 'reader', [paid, other]));
  expect(quote).toMatchObject({
    buyerAccountId: 'reader',
    workId: 'work',
    offerId: 'whole-offer',
    offerRevision: 4,
    workPriceMinor: 700,
    creditMinor: 700,
    dueMinor: 0,
    contributions: [
      { chapterId: 'chapter-a', orderId: 'order-a', orderRevision: 2, creditMinor: 375 },
      { chapterId: 'chapter-b', orderId: 'order-b', orderRevision: 2, creditMinor: 325 },
    ],
  });
});

test('does not credit cross-account, cross-creator, unrelated, unreconciled or incompatible money evidence', () => {
  const changes: Partial<ChapterCreditEvidence>[] = [
    { buyerAccountId: 'other-reader' },
    { creatorAccountId: 'other-author' },
    { workId: 'other-work' },
    { currency: 'eur' },
    { moneyUnit: null },
    { moneyUnit: { ...unit, exponent: 0 } },
    { settlement: 'pending' },
    { settlementEvidenceId: '' },
    { chapterBindingRevision: '' },
    { entitlementRevision: -1 },
    { entitlementState: 'revoked' },
    { adjustment: { state: 'unknown' } },
    { adjustment: { state: 'complete', refundedPrincipalMinor: 0, dispute: 'open-or-lost' } },
    { adjustment: { state: 'complete', refundedPrincipalMinor: 500, dispute: 'none' } },
    { adjustment: { state: 'complete', refundedPrincipalMinor: 501, dispute: 'none' } },
    { principalMinor: Number.MAX_SAFE_INTEGER + 1 },
  ];
  for (const change of changes)
    expect(quoteWorkUpgrade(offer, 'reader', [{ ...paid, ...change }])).toMatchObject({
      creditMinor: 0,
      dueMinor: 700,
      contributions: [],
    });
});

test('fails closed on ambiguous source orders and repeated canonical chapter purchases', () => {
  expect(quoteWorkUpgrade(offer, 'reader', [paid, { ...paid, chapterId: 'chapter-x' }, other]).contributions).toMatchObject([
    { chapterId: 'chapter-b', orderId: 'order-b', orderRevision: 2, creditMinor: 375 },
  ]);
  expect(quoteWorkUpgrade(offer, 'reader', [paid, { ...other, chapterId: paid.chapterId }]).creditMinor).toBe(0);
});

test('rejects an invalid full-work price instead of emitting a payable quote', () => {
  for (const amountMinor of [Number.NaN, -1, 0, 0.5, Number.MAX_SAFE_INTEGER + 1])
    expect(() => quoteWorkUpgrade({ ...offer, amountMinor }, 'reader', [paid])).toThrow('invalid-work-upgrade-terms');
});
