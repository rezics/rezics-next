import type { StripeEventRef } from './model.ts';

// Former SDK producers remain in the History inventory. Their old copies need independent proof.
export const STRIPE_EVENT_WORKFLOW = 'commerce.stripeEvent';
export const CHECKOUT_SYNC_WORKFLOW = 'commerce.checkoutSync';
export const ORDER_RECONCILE_WORKFLOW = 'commerce.reconcileOrder';
export const EXPIRY_SYNC_WORKFLOW = 'commerce.expirySync';
export const KNOWN_ORDER_REPAIR_WORKFLOW = 'commerce.repairOrder';

export function checkoutPartitionKey(
  provider: Readonly<{ accountNamespace: string; livemode: boolean }>,
  sessionId: string,
) {
  return `commerce:${provider.accountNamespace}:${provider.livemode ? 'live' : 'test'}:${sessionId}`;
}

export function knownOrderRepairWorkflowId(orderId: string, name: string) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(name)) throw new TypeError('A bounded repair name is required');
  return `order:${orderId}:repair:${name}`;
}

/** Preserve the original trigger identities for event deduplication and command receipt replay. */
export function stripeEventWorkflowId(eventId: string): string {
  return `stripe:${eventId}`;
}

export function checkoutWorkflowId(sessionId: string, eventId: string): string {
  return `checkout:${sessionId}:${eventId}`;
}

export function orderReconcileWorkflowId(orderId: string): string {
  return `order:${orderId}:reconcile`;
}

export function orderExpiryWorkflowId(orderId: string): string {
  return `order:${orderId}:expiry`;
}

/** Signed ingress acknowledges only a committed handoff to the Commerce worker. */
export type CommerceWork = {
  enqueueStripeEvent(event: StripeEventRef): Promise<void>;
};
