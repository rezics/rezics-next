import type { AuthoritativeTime } from '../command/command.ts';
import type { Order } from './model.ts';
import { sameMoneyUnit, type CommerceMoneyPolicy } from './money.ts';
import type { WorkBuyoutScope } from './work-buyout.ts';
import { quoteWorkUpgrade, type ChapterCreditEvidence, type WorkUpgradeOffer } from './work-upgrade-quote.ts';
import type { readWorkUpgradeCredit } from './work-upgrade-storage.ts';

type Source = Awaited<ReturnType<typeof readWorkUpgradeCredit>>[number];

/** Private installation must read current buyer-home, Content and payment owner evidence.
 * Settlement supplies the exact reserved orders. Read provider state without advancing their order revisions.
 */
export type ReadWorkUpgradeEvidence = (
  input: WorkBuyoutScope &
    Readonly<{
      buyerAccountId: string;
      creatorAccountId: string;
      sourceOrderIds?: readonly string[];
      time: AuthoritativeTime;
      deadline: number;
    }>,
) => Promise<readonly ChapterCreditEvidence[]>;

export type WorkUpgradeConsent = Readonly<{ offerId: string; offerRevision: number; binding: string }>;
export type WorkUpgradeFunding = 'checkout' | 'credit-funded';

type WorkUpgradeQuote = ReturnType<typeof quoteWorkUpgrade>;
export type WorkUpgradeReceipt = Readonly<
  Pick<WorkUpgradeQuote, 'binding' | 'workPriceMinor' | 'creditMinor' | 'dueMinor'>
>;
export type CreditFundedWorkReceipt = Readonly<{ kind: 'credit-funded'; entitlementId: string }>;

const consentErrorMessages = {
  'quote-changed': 'The accepted Work upgrade quote has changed',
  'checkout-unavailable': 'Work credit Checkout unavailable',
  'credit-funding-unavailable': 'Native Work credit funding unavailable',
};
export class WorkUpgradeConsentError extends Error {
  constructor(readonly reason: keyof typeof consentErrorMessages) {
    super(consentErrorMessages[reason]);
    this.name = 'WorkUpgradeConsentError';
  }
}

export class WorkUpgradeSourceConflictError extends Error {
  constructor() {
    super('Work upgrade credit requires reconciliation');
    this.name = 'WorkUpgradeSourceConflictError';
  }
}

export function requirePayableWorkUpgrade(
  offer: WorkUpgradeOffer,
  buyerAccountId: string,
  evidence: readonly ChapterCreditEvidence[],
  moneyPolicy: CommerceMoneyPolicy,
  binding: string,
) {
  return requireAcceptedWorkUpgrade(offer, buyerAccountId, evidence, moneyPolicy, binding, 'checkout');
}

export function requireAcceptedWorkUpgrade(
  offer: WorkUpgradeOffer,
  buyerAccountId: string,
  evidence: readonly ChapterCreditEvidence[],
  moneyPolicy: CommerceMoneyPolicy,
  binding: string,
  funding: WorkUpgradeFunding,
) {
  const quote = quoteWorkUpgrade(offer, buyerAccountId, evidence, moneyPolicy);
  if (quote.binding !== binding) throw new WorkUpgradeConsentError('quote-changed');
  if (quote.payment.kind !== funding || quote.creditMinor <= 0)
    throw new WorkUpgradeConsentError(funding === 'checkout' ? 'checkout-unavailable' : 'credit-funding-unavailable');
  const receipt: WorkUpgradeReceipt = {
    binding: quote.binding,
    workPriceMinor: quote.workPriceMinor,
    creditMinor: quote.creditMinor,
    dueMinor: quote.dueMinor,
  };
  return { quote, receipt };
}

/** Compare current owner evidence with every reservation before native consumption. */
export function confirmsWorkUpgradeCredit(
  order: Pick<Order, 'buyerAccountId' | 'creatorAccountId' | 'workBuyout' | 'currency' | 'moneyUnit'>,
  reserved: readonly Source[],
  evidence: readonly ChapterCreditEvidence[],
): boolean {
  if (evidence.length !== reserved.length) return false;
  const byOrder = new Map(evidence.map((row) => [row.orderId, row]));
  return (
    byOrder.size === reserved.length &&
    reserved.every((source) => {
      const row = byOrder.get(source.orderId);
      if (source.state !== 'reserved' || !row) return false;
      const adjustment = row.adjustment;
      return (
        row.buyerAccountId === order.buyerAccountId &&
        row.creatorAccountId === order.creatorAccountId &&
        row.workId === order.workBuyout?.workId &&
        row.programmeId === order.workBuyout?.programmeId &&
        row.currency === order.currency &&
        sameMoneyUnit(row.moneyUnit, order.moneyUnit) &&
        row.settlement === 'paid' &&
        row.entitlementState === 'active' &&
        row.orderRevision === source.orderRevision &&
        row.entitlementId === source.entitlementId &&
        row.entitlementRevision === source.entitlementRevision &&
        row.chapterId === source.chapterId &&
        row.chapterBindingRevision === source.chapterBindingRevision &&
        row.settlementEvidenceId === source.settlementEvidenceId &&
        adjustment.state === 'complete' &&
        adjustment.dispute === 'none' &&
        Number.isSafeInteger(row.principalMinor) &&
        Number.isSafeInteger(adjustment.refundedPrincipalMinor) &&
        adjustment.refundedPrincipalMinor >= 0 &&
        row.principalMinor - adjustment.refundedPrincipalMinor >= Number(source.creditMinor)
      );
    })
  );
}
