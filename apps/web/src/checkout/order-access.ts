import { capturedBenefit, sameCapturedBenefit } from './benefit';
import type { BuyerEntitlement } from './entitlement-read';
import type { CurrentEntitlement, OrderPageData } from './order';

export type CurrentAccess = { entitlement: CurrentEntitlement; canUseBenefit: boolean };

/** Only the exact grant for the captured order and terms can authorize a reader link. */
export function orderAccess(order: OrderPageData, row: BuyerEntitlement | undefined): CurrentAccess {
  const unavailable = { entitlement: { kind: 'unavailable' as const }, canUseBenefit: false };
  if (
    !order.entitlementId ||
    row?.id !== order.entitlementId ||
    row.orderId !== order.id ||
    row.offerId !== order.offerId ||
    row.targetSubjectId !== order.subject.subject.id ||
    typeof row.active !== 'boolean'
  )
    return unavailable;
  const grant = capturedBenefit(row.contentEdition, row.targetSubjectId, row.contentPost);
  const matches = sameCapturedBenefit(order.benefit, grant);
  if (order.benefit?.kind === 'mapped' && !matches) return unavailable;
  const active = row.active && row.revokedAt === null && row.revokeReason === null;
  return { entitlement: { kind: 'current', active }, canUseBenefit: active && matches };
}
