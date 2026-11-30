import { expect, test } from 'bun:test';
import { readCommerceMoneyPolicy } from '../../src/commerce/money.ts';
import {
  confirmsWorkUpgradeCredit,
  requirePayableWorkUpgrade,
  WorkUpgradeConsentError,
} from '../../src/commerce/work-upgrade-checkout.ts';
import {
  quoteWorkUpgrade,
  type ChapterCreditEvidence,
  type WorkUpgradeOffer,
} from '../../src/commerce/work-upgrade-quote.ts';
import { newId } from '../../src/route/route.ts';

const unit = { system: 'stripe-api', exponent: 2, factsVersion: 'stripe-money-v1' } as const;
const policy = readCommerceMoneyPolicy({});
const buyer = newId(731);
const creator = newId(119);
const workId = newId(211);
const programmeId = newId(211);
const [chapterA, chapterB] = [newId(211), newId(211)].sort();
const offer: WorkUpgradeOffer = {
  id: newId(119),
  revision: 4,
  title: 'The Work',
  targetSubjectId: workId,
  creatorAccountId: creator,
  currency: 'usd',
  moneyUnit: unit,
  unitAmountMinor: 700,
  state: 'active',
  taxCode: 'txcd_10302000',
  taxBehavior: 'exclusive',
  royaltyBasisPoints: 9000,
  workBuyout: {
    kind: 'work-buyout-v1',
    workId,
    programmeId,
    phase: 'early-access',
    delivery: 'current-and-future-eligible-releases',
  },
};
const paid: ChapterCreditEvidence = {
  orderId: newId(731),
  orderRevision: 2,
  entitlementId: newId(731),
  entitlementRevision: 5,
  settlementEvidenceId: 'settlement-a',
  chapterBindingRevision: 'chapter-binding-a',
  buyerAccountId: buyer,
  creatorAccountId: creator,
  workId,
  programmeId,
  chapterId: chapterA!,
  currency: 'usd',
  moneyUnit: unit,
  settlement: 'paid',
  entitlementState: 'active',
  principalMinor: 500,
  adjustment: { state: 'complete', refundedPrincipalMinor: 125, dispute: 'none' },
};
const other: ChapterCreditEvidence = {
  ...paid,
  orderId: newId(731),
  entitlementId: newId(731),
  settlementEvidenceId: 'settlement-b',
  chapterBindingRevision: 'chapter-binding-b',
  chapterId: chapterB!,
};

test('binds reproducible credits to the buyer, offer revision and source order revisions', () => {
  const quote = quoteWorkUpgrade(offer, buyer, [other, paid], policy);
  expect(quote).toEqual(quoteWorkUpgrade(offer, buyer, [paid, other], policy));
  expect(quote).toMatchObject({
    buyerAccountId: buyer,
    workId,
    programmeId,
    offerId: offer.id,
    offerRevision: 4,
    workPriceMinor: 700,
    creditMinor: 700,
    dueMinor: 0,
    contributions: [
      { chapterId: paid.chapterId, orderId: paid.orderId, orderRevision: 2, creditMinor: 375 },
      { chapterId: other.chapterId, orderId: other.orderId, orderRevision: 2, creditMinor: 325 },
    ],
  });
});

test('does not credit cross-account, cross-creator, unrelated, unreconciled or incompatible money evidence', () => {
  const changes: Partial<ChapterCreditEvidence>[] = [
    { buyerAccountId: newId(731) },
    { creatorAccountId: newId(119) },
    { workId: newId(211) },
    { programmeId: newId(211) },
    { orderId: newId(732) },
    { entitlementId: newId(732) },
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
    expect(quoteWorkUpgrade(offer, buyer, [{ ...paid, ...change }], policy)).toMatchObject({
      creditMinor: 0,
      dueMinor: 700,
      contributions: [],
    });
});

test('fails closed on ambiguous source orders and repeated canonical chapter purchases', () => {
  expect(
    quoteWorkUpgrade(offer, buyer, [paid, { ...paid, chapterId: newId(211) }, other], policy).contributions,
  ).toMatchObject([{ chapterId: other.chapterId, orderId: other.orderId, orderRevision: 2, creditMinor: 375 }]);
  expect(quoteWorkUpgrade(offer, buyer, [paid, { ...other, chapterId: paid.chapterId }], policy).creditMinor).toBe(0);
});

test('rejects an invalid full-work price instead of emitting a payable quote', () => {
  for (const amountMinor of [Number.NaN, -1, 0, 0.5, Number.MAX_SAFE_INTEGER + 1])
    expect(() => quoteWorkUpgrade({ ...offer, unitAmountMinor: amountMinor }, buyer, [paid], policy)).toThrow(
      RangeError,
    );
});

test('classifies exact zero, subminimum and payable residuals without changing the quoted amounts', () => {
  const evidence = (principalMinor: number): ChapterCreditEvidence => ({
    ...paid,
    principalMinor,
    adjustment: { state: 'complete', refundedPrincipalMinor: 0, dispute: 'none' },
  });
  for (const [credit, due, payment] of [
    [700, 0, { kind: 'credit-funded' }],
    [680, 20, { kind: 'unavailable', reason: 'residual-outside-payment-policy' }],
    [650, 50, { kind: 'checkout', amountMinor: 50 }],
  ] as const) {
    expect(quoteWorkUpgrade(offer, buyer, [evidence(credit)], policy)).toMatchObject({
      workPriceMinor: 700,
      creditMinor: credit,
      dueMinor: due,
      payment,
    });
  }
});

test('recomputed consent changes when native proof or exact programme offer terms change', () => {
  const original = quoteWorkUpgrade(offer, buyer, [paid], policy);
  for (const change of [
    { settlementEvidenceId: 'later-settlement' },
    { chapterBindingRevision: 'later-membership' },
    { orderRevision: paid.orderRevision + 1 },
    { entitlementRevision: paid.entitlementRevision + 1 },
  ]) {
    const fresh = quoteWorkUpgrade(offer, buyer, [{ ...paid, ...change }], policy);
    expect(fresh.dueMinor).toBe(original.dueMinor);
    expect(fresh.binding).not.toBe(original.binding);
  }
  expect(quoteWorkUpgrade({ ...offer, revision: offer.revision + 1 }, buyer, [paid], policy).binding).not.toBe(
    original.binding,
  );
  const programmeId = newId(211);
  const otherProgramme = quoteWorkUpgrade(
    { ...offer, workBuyout: { ...offer.workBuyout!, programmeId } },
    buyer,
    [{ ...paid, programmeId }],
    policy,
  );
  expect(otherProgramme.dueMinor).toBe(original.dueMinor);
  expect(otherProgramme.binding).not.toBe(original.binding);
  const ordinaryOffer = { ...offer };
  delete ordinaryOffer.workBuyout;
  expect(() => quoteWorkUpgrade(ordinaryOffer, buyer, [paid], policy)).toThrow(RangeError);
});

test('admits exactly the accepted positive residual and retains the original price in its receipt', () => {
  const evidence = (principalMinor: number): ChapterCreditEvidence => ({
    ...paid,
    principalMinor,
    adjustment: { state: 'complete', refundedPrincipalMinor: 0, dispute: 'none' },
  });
  const source = evidence(650);
  const binding = quoteWorkUpgrade(offer, buyer, [source], policy).binding;
  expect(requirePayableWorkUpgrade(offer, buyer, [source], policy, binding).receipt).toEqual({
    binding,
    workPriceMinor: 700,
    creditMinor: 650,
    dueMinor: 50,
  });
  expect(() => requirePayableWorkUpgrade(offer, buyer, [evidence(649)], policy, binding)).toThrow(
    new WorkUpgradeConsentError('quote-changed'),
  );
  for (const amount of [0, 680, 700]) {
    const rows = [evidence(amount)];
    const accepted = quoteWorkUpgrade(offer, buyer, rows, policy);
    expect(() => requirePayableWorkUpgrade(offer, buyer, rows, policy, accepted.binding)).toThrow(
      new WorkUpgradeConsentError('checkout-unavailable'),
    );
  }
});

test('fulfilment requires every reserved source to retain both current owner proofs', () => {
  const quote = quoteWorkUpgrade(offer, buyer, [paid, other], policy);
  const sources = quote.contributions.map((row) => ({
    ...row,
    state: 'reserved' as const,
    creditMinor: String(row.creditMinor),
  }));
  const destination = { ...offer, buyerAccountId: buyer, unitAmountMinor: 50 };
  expect(confirmsWorkUpgradeCredit(destination, sources, [other, paid])).toBe(true);
  expect(
    confirmsWorkUpgradeCredit(destination, [{ ...sources[0]!, state: 'released' }, sources[1]!], [paid, other]),
  ).toBe(false);
  expect(confirmsWorkUpgradeCredit(destination, sources, [paid, paid])).toBe(false);
  expect(confirmsWorkUpgradeCredit(destination, sources, [paid])).toBe(false);
  for (const change of [
    { orderRevision: paid.orderRevision + 1 },
    { entitlementRevision: paid.entitlementRevision + 1 },
    { chapterBindingRevision: 'withdrawn-release' },
    { settlementEvidenceId: 'later-refund' },
    { buyerAccountId: newId(731) },
    { adjustment: { state: 'complete', refundedPrincipalMinor: 0, dispute: 'open-or-lost' } },
    { adjustment: { state: 'complete', refundedPrincipalMinor: 499, dispute: 'none' } },
  ] satisfies Partial<ChapterCreditEvidence>[]) {
    expect(confirmsWorkUpgradeCredit(destination, sources, [{ ...paid, ...change }, other])).toBe(false);
  }
});
