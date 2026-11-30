import {
  authenticatedContentBenefitBinding,
  type AuthenticatedContentBenefit,
} from '../access/authenticated-benefit.ts';
import { routeOf } from '../route/contract.ts';
import { sameCapturedContentBenefit } from './benefit.ts';
import type { CheckoutSnapshot, Entitlement, Order } from './model.ts';
import type { WorkBuyoutScope } from './work-buyout.ts';
import { observeChapterCreditPayment } from './work-upgrade-payment.ts';
import type { ChapterCreditEvidence } from './work-upgrade-quote.ts';

/** Current Content-owner assertion for the exact purchased benefit and programme. */
export type PurchasedChapterMembership = WorkBuyoutScope &
  Readonly<{
    benefit: AuthenticatedContentBenefit;
    creatorAccountId: string;
    chapterId: string;
    revision: string;
  }>;

/**
 * Join current owner observations into a quote operand. Content supplies the
 * canonical identity shared by explicitly bound releases and translations.
 * Final acquisition must obtain and fence these inputs again.
 */
export function chapterCreditEvidence(
  order: Readonly<Order>,
  entitlement: Readonly<Entitlement>,
  membership: PurchasedChapterMembership,
  snapshot: CheckoutSnapshot,
): ChapterCreditEvidence | null {
  const buyerRoute = routeOf(order.buyerAccountId);
  const sellerRoute = routeOf(order.creatorAccountId);
  const workRoute = routeOf(membership.workId);
  const capture = order.contentPost ?? order.contentEdition;
  if (
    buyerRoute === null ||
    sellerRoute === null ||
    workRoute === null ||
    routeOf(order.id) !== buyerRoute ||
    routeOf(entitlement.id) !== buyerRoute ||
    routeOf(order.offerId) !== sellerRoute ||
    routeOf(membership.programmeId) !== workRoute ||
    routeOf(membership.chapterId) === null ||
    !membership.revision ||
    !capture ||
    order.workBuyout ||
    entitlement.workBuyout ||
    (order.contentPost != null && order.contentEdition != null) ||
    membership.creatorAccountId !== order.creatorAccountId ||
    capture.creatorAccountId !== order.creatorAccountId ||
    capture.targetSubjectId !== order.targetSubjectId ||
    entitlement.targetSubjectId !== order.targetSubjectId ||
    entitlement.accountId !== order.buyerAccountId ||
    entitlement.orderId !== order.id ||
    entitlement.offerId !== order.offerId ||
    entitlement.revokedAt !== null ||
    entitlement.revokeReason !== null
  )
    return null;
  try {
    if (
      !sameCapturedContentBenefit(order, entitlement) ||
      authenticatedContentBenefitBinding(capture.benefit) !== authenticatedContentBenefitBinding(membership.benefit)
    )
      return null;
  } catch (error) {
    if (error instanceof TypeError) return null;
    throw error;
  }

  const payment = observeChapterCreditPayment(order, snapshot);
  if (!payment) return null;
  return {
    orderId: order.id,
    orderRevision: order.revision,
    entitlementId: entitlement.id,
    entitlementRevision: entitlement.revision,
    chapterBindingRevision: membership.revision,
    buyerAccountId: order.buyerAccountId,
    creatorAccountId: order.creatorAccountId,
    workId: membership.workId,
    programmeId: membership.programmeId,
    chapterId: membership.chapterId,
    currency: order.currency,
    moneyUnit: order.moneyUnit ?? null,
    settlement: 'paid',
    entitlementState: 'active',
    ...payment,
  };
}
