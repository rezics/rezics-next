import type { CommandTransaction } from '../command/command.ts';
import { routeOf } from '../route/contract.ts';
import { decodeWorkBuyoutTerms, type WorkBuyoutTerms } from './work-buyout.ts';
import type { quoteWorkUpgrade } from './work-upgrade-quote.ts';
import type { WorkUpgradeFunding } from './work-upgrade-checkout.ts';
import finalize from './work-upgrade-finalize.sql';
import read from './work-upgrade-credit-read.sql';
import reserve from './work-upgrade-reserve.sql';
import sourceLock from './work-upgrade-source-lock.sql';

type WorkQuote = ReturnType<typeof quoteWorkUpgrade>;

function anchor(buyerAccountId: string, orderId: string) {
  const route = routeOf(buyerAccountId);
  if (route === null || routeOf(orderId) !== route) throw new TypeError('Invalid Work upgrade order anchor');
  return { route, order_id: orderId, buyer_account_id: buyerAccountId };
}

export function readWorkUpgradeCredit(client: CommandTransaction, buyerAccountId: string, orderId: string) {
  return read.run(client, anchor(buyerAccountId, orderId));
}

/** Hold the exact native sources until the provider attempt is admitted. The destination order is already locked. */
export async function countLockedWorkUpgradeSources(
  client: CommandTransaction,
  buyerAccountId: string,
  orderId: string,
): Promise<number> {
  return (await sourceLock.run(client, anchor(buyerAccountId, orderId))).length;
}

/** Internal command effect only. Caller owns current authority and admission,
 * chooses the canonical Work programme, and re-reads financial/membership evidence.
 * Source contention rolls the native command back via the unique live-source key. */
export async function reserveWorkUpgradeCredit(
  client: CommandTransaction,
  orderId: string,
  acceptedTerms: WorkBuyoutTerms,
  quote: WorkQuote,
  funding: WorkUpgradeFunding = 'checkout',
): Promise<boolean> {
  const binding = anchor(quote.buyerAccountId, orderId);
  const terms = decodeWorkBuyoutTerms(acceptedTerms);
  if (
    quote.workId !== terms.workId ||
    quote.programmeId !== terms.programmeId ||
    quote.payment.kind !== funding ||
    (quote.payment.kind === 'checkout'
      ? quote.dueMinor <= 0 || quote.payment.amountMinor !== quote.dueMinor
      : quote.dueMinor !== 0) ||
    !Number.isSafeInteger(quote.dueMinor) ||
    !Number.isSafeInteger(quote.creditMinor) ||
    quote.creditMinor <= 0 ||
    quote.dueMinor + quote.creditMinor !== quote.workPriceMinor ||
    new Set(quote.contributions.map((c) => c.chapterId)).size !== quote.contributions.length ||
    new Set(quote.contributions.map((c) => c.orderId)).size !== quote.contributions.length ||
    quote.contributions.some(
      (c) =>
        routeOf(c.chapterId) === null ||
        c.orderId === orderId ||
        routeOf(c.orderId) !== binding.route ||
        routeOf(c.entitlementId) !== binding.route ||
        !Number.isSafeInteger(c.creditMinor) ||
        c.creditMinor <= 0,
    )
  )
    return false;

  const rows = await reserve.run(client, {
    ...binding,
    offer_id: quote.offerId,
    offer_revision: quote.offerRevision,
    creator_account_id: quote.creatorAccountId,
    work_buyout: JSON.stringify(terms),
    work_id: terms.workId,
    programme_id: terms.programmeId,
    currency: quote.currency,
    money_unit: JSON.stringify(quote.moneyUnit),
    order_amount_minor: (funding === 'credit-funded' ? quote.workPriceMinor : quote.dueMinor).toString(),
    credit_minor: quote.creditMinor.toString(),
    contributions: quote.contributions.map((row) => ({
      chapter_id: row.chapterId,
      source_order_id: row.orderId,
      source_order_revision: row.orderRevision,
      source_entitlement_id: row.entitlementId,
      source_entitlement_revision: row.entitlementRevision,
      settlement_evidence_id: row.settlementEvidenceId,
      chapter_binding_revision: row.chapterBindingRevision,
      credit_minor: row.creditMinor,
    })),
  });
  return rows.length === quote.contributions.length && rows.length > 0;
}

/** Process after native settlement or its verified release update in the same command.
 * Unknown status never releases a source. Consumed credit never silently becomes spendable again. */
export async function finalizeWorkUpgradeCredit(
  client: CommandTransaction,
  buyerAccountId: string,
  orderId: string,
  destination: 'consumed' | 'released',
): Promise<number> {
  const rows = await finalize.run(client, { ...anchor(buyerAccountId, orderId), destination });
  return rows.length;
}
