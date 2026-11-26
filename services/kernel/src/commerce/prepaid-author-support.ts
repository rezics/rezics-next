// Server-only policy. Neither a checkout redirect nor an entitlement supplied by a client is payment evidence.
export const prepaidAuthorSupportTerms = ['30-days', '90-days', 'one-year'] as const;
export type PrepaidAuthorSupportTerm = (typeof prepaidAuthorSupportTerms)[number];

type Binding = Readonly<{
  orderId: string;
  offerId: string;
  offerRevision: number;
  buyerAccountId: string;
  creatorAccountId: string;
}>;

/** Captured by Commerce on the buyer home when the customer accepts the exact offer revision. */
export type CapturedPrepaidAuthorSupport = Binding &
  Readonly<{
    kind: 'prepaid-author-support';
    term: PrepaidAuthorSupportTerm;
  }>;

/** Current buyer-home evidence from the settlement owner. firstPaidAt is immutable on replay or reinstatement. */
export type PrepaidSupportSettlement = Binding &
  Readonly<{
    firstPaidAt: string | null;
    state: 'pending' | 'paid' | 'failed' | 'unknown' | 'refunded' | 'disputed';
  }>;

export type PrepaidSupportStatus =
  | { state: 'inactive' }
  | { state: 'active' | 'expired'; startsAt: string; expiresAt: string };

const dayMs = 86_400_000;

export function isPrepaidAuthorSupportTerm(value: unknown): value is PrepaidAuthorSupportTerm {
  return prepaidAuthorSupportTerms.some((term) => term === value);
}

/** Use a UTC anniversary for a year; a leap-day purchase ends on February 28 in a non-leap year. */
function termEnd(start: Date, term: PrepaidAuthorSupportTerm): Date {
  if (term !== 'one-year') return new Date(Number(start) + (term === '30-days' ? 30 : 90) * dayMs);
  const expiry = new Date(start);
  expiry.setUTCFullYear(expiry.getUTCFullYear() + 1);
  if (start.getUTCMonth() === 1 && start.getUTCDate() === 29 && expiry.getUTCMonth() === 2)
    expiry.setUTCDate(0);
  return expiry;
}

/**
 * A prepaid purchase never renews or changes an existing purchase. This computes term status only.
 * Creator eligibility, current membership or private content access still belong to their respective owners.
 */
export function prepaidAuthorSupportStatus(
  terms: CapturedPrepaidAuthorSupport,
  settlement: PrepaidSupportSettlement | null,
  supporterAccountId: string,
  creatorAccountId: string,
  now: Date,
): PrepaidSupportStatus {
  if (
    terms.kind !== 'prepaid-author-support' ||
    !isPrepaidAuthorSupportTerm(terms.term) ||
    settlement?.state !== 'paid' ||
    !settlement.firstPaidAt ||
    terms.orderId.length === 0 ||
    terms.offerId.length === 0 ||
    !Number.isSafeInteger(terms.offerRevision) ||
    terms.offerRevision < 1 ||
    supporterAccountId.length === 0 ||
    creatorAccountId.length === 0 ||
    supporterAccountId === creatorAccountId ||
    terms.buyerAccountId !== supporterAccountId ||
    terms.creatorAccountId !== creatorAccountId ||
    settlement.orderId !== terms.orderId ||
    settlement.offerId !== terms.offerId ||
    settlement.offerRevision !== terms.offerRevision ||
    settlement.buyerAccountId !== terms.buyerAccountId ||
    settlement.creatorAccountId !== terms.creatorAccountId
  )
    return { state: 'inactive' };

  const start = new Date(settlement.firstPaidAt);
  const expiry = termEnd(start, terms.term);
  if (
    !Number.isFinite(Number(expiry)) ||
    start.toISOString() !== settlement.firstPaidAt ||
    !Number.isFinite(Number(now)) ||
    Number(now) < Number(start)
  )
    return { state: 'inactive' };

  return {
    state: Number(now) < Number(expiry) ? 'active' : 'expired',
    startsAt: start.toISOString(),
    expiresAt: expiry.toISOString(),
  };
}
