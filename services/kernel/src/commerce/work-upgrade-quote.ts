import { createHash } from 'node:crypto';
import { routeOf } from '../route/contract.ts';
import type { Offer } from './model.ts';
import { sameMoneyUnit, validateOfferAmount, type CommerceMoneyPolicy, type StripeMoneyUnit } from './money.ts';
import { decodeWorkBuyoutTerms } from './work-buyout.ts';

/** The ordinary owner offer captured after current private Work admission. */
export type WorkUpgradeOffer = Readonly<Offer>;

/** Fact from the buyer-home settlement and current entitlement, joined to
 * Commerce-admitted canonical chapter membership in Content. A paid order alone
 * is not complete refund/dispute evidence. The refundable tax component is
 * separate from the eligible principal and must never become a discount. */
export type ChapterCreditEvidence = Readonly<{
  orderId: string;
  orderRevision: number;
  entitlementId: string;
  entitlementRevision: number;
  settlementEvidenceId: string;
  chapterBindingRevision: string;
  buyerAccountId: string;
  creatorAccountId: string;
  workId: string;
  programmeId: string;
  chapterId: string;
  currency: string;
  moneyUnit: StripeMoneyUnit | null;
  settlement: 'pending' | 'paid' | 'failed' | 'unknown';
  entitlementState: 'active' | 'revoked' | 'unknown';
  principalMinor: number;
  adjustment:
    | { state: 'complete'; refundedPrincipalMinor: number; dispute: 'none' | 'open-or-lost' }
    | { state: 'unknown' };
}>;

function amount(value: number) {
  return Number.isSafeInteger(value) && value >= 0;
}

type WorkUpgradePayment =
  | Readonly<{ kind: 'credit-funded' }>
  | Readonly<{ kind: 'checkout'; amountMinor: number }>
  | Readonly<{ kind: 'unavailable'; reason: 'residual-outside-payment-policy' }>;

/** Recompute from current owner operands to compare the buyer's accepted quote before any effect. */
export function quoteWorkUpgrade(
  offer: WorkUpgradeOffer,
  buyerAccountId: string,
  evidence: Iterable<ChapterCreditEvidence>,
  moneyPolicy: CommerceMoneyPolicy,
) {
  const buyerRoute = routeOf(buyerAccountId);
  const sellerRoute = routeOf(offer.creatorAccountId);
  if (
    buyerRoute === null ||
    sellerRoute === null ||
    routeOf(offer.id) !== sellerRoute ||
    !offer.workBuyout ||
    offer.targetSubjectId !== offer.workBuyout.workId ||
    offer.contentEdition != null ||
    offer.contentPost != null ||
    offer.state !== 'active' ||
    !amount(offer.revision) ||
    offer.revision === 0
  )
    throw new RangeError('invalid-work-upgrade-terms');
  const terms = decodeWorkBuyoutTerms(offer.workBuyout);
  const money = validateOfferAmount({ currency: offer.currency, amountMinor: offer.unitAmountMinor }, moneyPolicy);
  if (offer.taxBehavior !== money.taxBehavior || !sameMoneyUnit(offer.moneyUnit, money.moneyUnit))
    throw new RangeError('invalid-work-upgrade-terms');

  const orders = new Map<string, ChapterCreditEvidence>();
  const duplicateOrders = new Set<string>();
  const chapters = new Map<string, ChapterCreditEvidence & { amountMinor: number }>();
  const ambiguousChapters = new Set<string>();

  for (const row of evidence) {
    if (
      row.buyerAccountId !== buyerAccountId ||
      row.creatorAccountId !== offer.creatorAccountId ||
      row.workId !== terms.workId ||
      row.programmeId !== terms.programmeId ||
      row.currency !== offer.currency
    )
      continue;
    if (orders.has(row.orderId)) {
      duplicateOrders.add(row.orderId);
      continue;
    }
    orders.set(row.orderId, row);
  }
  for (const row of orders.values()) {
    const adjusted = row.adjustment;
    if (
      routeOf(row.orderId) !== buyerRoute ||
      routeOf(row.chapterId) === null ||
      routeOf(row.entitlementId) !== buyerRoute ||
      !row.settlementEvidenceId ||
      !row.chapterBindingRevision ||
      duplicateOrders.has(row.orderId) ||
      !amount(row.orderRevision) ||
      row.orderRevision === 0 ||
      !amount(row.entitlementRevision) ||
      row.entitlementRevision === 0 ||
      !sameMoneyUnit(row.moneyUnit, money.moneyUnit) ||
      row.settlement !== 'paid' ||
      row.entitlementState !== 'active' ||
      adjusted.state !== 'complete' ||
      adjusted.dispute !== 'none' ||
      !amount(row.principalMinor) ||
      !amount(adjusted.refundedPrincipalMinor) ||
      adjusted.refundedPrincipalMinor >= row.principalMinor
    )
      continue;
    if (chapters.has(row.chapterId)) {
      ambiguousChapters.add(row.chapterId);
      continue;
    }
    chapters.set(row.chapterId, {
      ...row,
      amountMinor: row.principalMinor - adjusted.refundedPrincipalMinor,
    });
  }

  let remainingMinor = offer.unitAmountMinor;
  const contributions = [];
  for (const chapterId of [...chapters.keys()].sort()) {
    if (ambiguousChapters.has(chapterId)) continue;
    const {
      orderId,
      orderRevision,
      entitlementId,
      entitlementRevision,
      settlementEvidenceId,
      chapterBindingRevision,
      amountMinor,
    } = chapters.get(chapterId)!;
    const creditMinor = Math.min(amountMinor, remainingMinor);
    contributions.push({
      chapterId,
      chapterBindingRevision,
      orderId,
      orderRevision,
      entitlementId,
      entitlementRevision,
      settlementEvidenceId,
      eligibleMinor: amountMinor,
      creditMinor,
    });
    remainingMinor -= creditMinor;
    if (remainingMinor === 0) break;
  }

  const quote = {
    offerId: offer.id,
    offerRevision: offer.revision,
    buyerAccountId,
    creatorAccountId: offer.creatorAccountId,
    workId: terms.workId,
    programmeId: terms.programmeId,
    currency: offer.currency,
    moneyUnit: money.moneyUnit,
    workPriceMinor: offer.unitAmountMinor,
    creditMinor: offer.unitAmountMinor - remainingMinor,
    dueMinor: remainingMinor,
    contributions,
  };
  let payment: WorkUpgradePayment = { kind: 'credit-funded' };
  if (remainingMinor > 0) {
    try {
      validateOfferAmount({ currency: offer.currency, amountMinor: remainingMinor }, moneyPolicy);
      payment = { kind: 'checkout', amountMinor: remainingMinor };
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      payment = { kind: 'unavailable', reason: 'residual-outside-payment-policy' };
    }
  }
  const binding = createHash('sha256')
    .update(
      JSON.stringify([
        'work-upgrade-v1',
        quote,
        terms,
        offer.taxBehavior,
        offer.taxCode,
        offer.royaltyBasisPoints,
        payment,
      ]),
    )
    .digest('hex');
  return { ...quote, payment, binding };
}
