import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { jsonParameter } from '../database/json.ts';
import { knownOrderRepairWorkflowId, stripeEventWorkflowId, type CommerceWork } from './work-contract.ts';
import { classifyStripeEvent, verifyStripeEvent } from './webhook.ts';
import { routeOf } from '../route/route.ts';
import admit from './checkout-work-admit.sql';

export function checkoutWorkKey(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

type CheckoutTrigger =
  | { kind: 'event'; payload: Parameters<CommerceWork['enqueueStripeEvent']>[0] }
  | { kind: 'expiry'; orderId: string; expiresAt: string }
  | { kind: 'royalty'; orderId: string; payload?: readonly string[] }
  | { kind: 'repair' | 'reconcile'; orderId: string };

/** One insert in the caller's transaction. A duplicate cannot re-arm a finished or leased trigger. */
export async function enqueueCheckout(db: Pool | PoolClient, intent: string, trigger: CheckoutTrigger) {
  const orderId = 'orderId' in trigger ? trigger.orderId : null;
  if (orderId !== null && routeOf(orderId) === null) throw new TypeError('A routable order is required');
  await admit.run(db, {
    key: checkoutWorkKey(intent),
    intent,
    kind: trigger.kind,
    order_id: orderId,
    payload: 'payload' in trigger && trigger.payload ? jsonParameter(trigger.payload) : null,
    expires_at: trigger.kind === 'expiry' ? trigger.expiresAt : null,
  });
}

export function createCommerceWork(pool: Pool) {
  const work: CommerceWork = {
    async enqueueStripeEvent({ eventId, type, created, livemode, sessionId, paymentIntentId }) {
      await enqueueCheckout(pool, stripeEventWorkflowId(eventId), {
        kind: 'event',
        payload: { eventId, type, created, livemode, sessionId, paymentIntentId },
      });
    },
  };
  return {
    ...work,
    /** Internal service operation. No buyer identity or public action is synthesized. */
    async enqueueKnownOrderRepair(orderId: string, name: string): Promise<string> {
      const intent = knownOrderRepairWorkflowId(orderId, name);
      await enqueueCheckout(pool, intent, { kind: 'repair', orderId });
      return intent;
    },
    /** A finite outage page of original signed deliveries. Retain only its event-ID continuation. */
    async recoverSignedEventPage(
      page: readonly { raw: Uint8Array; signature: string }[],
      secrets: readonly string[],
      receivedAt = Date.now(),
    ) {
      if (
        page.length > 100 ||
        page.some(({ raw, signature }) => raw.byteLength > 256 * 1024 || signature.length > 16 * 1024)
      )
        throw new TypeError('Stripe recovery page exceeds the intake bounds');
      // Verify/classify the whole bounded page before durable dispatch; never trust saved event state.
      const refs = [];
      for (const delivery of page) {
        const event = await verifyStripeEvent(delivery.raw, delivery.signature, secrets, receivedAt);
        const ref = classifyStripeEvent(event);
        if (ref) refs.push(ref);
      }
      for (const ref of refs) await work.enqueueStripeEvent(ref);
      return { count: refs.length, afterEventId: refs.at(-1)?.eventId ?? null };
    },
  };
}
