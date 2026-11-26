import type { StripeMoneyUnit } from './money.ts';

/** Internal pricing inputs, never a caller-provided discount or authorization. */
export type WorkUpgradeOffer = Readonly<{
  offerId: string;
  offerRevision: number;
  workId: string;
  creatorAccountId: string;
  currency: string;
  moneyUnit: StripeMoneyUnit;
  amountMinor: number;
}>;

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

function sameUnit(left: StripeMoneyUnit | null, right: StripeMoneyUnit) {
  return (
    left !== null &&
    left.system === right.system &&
    left.exponent === right.exponent &&
    left.factsVersion === right.factsVersion
  );
}

/** This calculator does not earmark credit, create an order or grant access.
 * Checkout must later re-admit and reserve these exact evidence revisions on
 * the buyer home before issuing or settling any order. */
export function quoteWorkUpgrade(
  offer: WorkUpgradeOffer,
  buyerAccountId: string,
  evidence: Iterable<ChapterCreditEvidence>,
) {
  if (!amount(offer.amountMinor) || offer.amountMinor === 0 || !amount(offer.offerRevision) || !buyerAccountId)
    throw new RangeError('invalid-work-upgrade-terms');

  const orders = new Map<string, ChapterCreditEvidence>();
  const duplicateOrders = new Set<string>();
  const chapters = new Map<string, ChapterCreditEvidence & { amountMinor: number }>();
  const ambiguousChapters = new Set<string>();

  for (const row of evidence) {
    if (
      row.buyerAccountId !== buyerAccountId ||
      row.creatorAccountId !== offer.creatorAccountId ||
      row.workId !== offer.workId ||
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
      !row.orderId ||
      !row.chapterId ||
      !row.entitlementId ||
      !row.settlementEvidenceId ||
      !row.chapterBindingRevision ||
      duplicateOrders.has(row.orderId) ||
      !amount(row.orderRevision) ||
      !amount(row.entitlementRevision) ||
      !sameUnit(row.moneyUnit, offer.moneyUnit) ||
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

  let remainingMinor = offer.amountMinor;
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
      creditMinor,
    });
    remainingMinor -= creditMinor;
    if (remainingMinor === 0) break;
  }

  return {
    offerId: offer.offerId,
    offerRevision: offer.offerRevision,
    buyerAccountId,
    workId: offer.workId,
    currency: offer.currency,
    moneyUnit: offer.moneyUnit,
    workPriceMinor: offer.amountMinor,
    creditMinor: offer.amountMinor - remainingMinor,
    dueMinor: remainingMinor,
    contributions,
  };
}
