import type { createCommerceCommands } from '../../../src/commerce/commands.ts';
import type { CheckoutSnapshot, Order, StripePort } from '../../../src/commerce/model.ts';

type Commands = Pick<
  ReturnType<typeof createCommerceCommands>,
  'beginCheckoutRefresh' | 'applyClaimedCheckoutSnapshot'
>;

export async function claimCheckout(commands: Commands, orderId: string, sessionId: string, workflowId: string) {
  const admission = await commands.beginCheckoutRefresh({ orderId, sessionId, workflowId });
  if (admission.kind !== 'claimed') throw new Error('Expected a new checkout refresh admission');
  return admission.command.value;
}

export async function refreshCheckout(
  commands: Commands,
  order: Pick<Order, 'id' | 'checkoutSessionId'>,
  stripe: Pick<StripePort, 'readCheckout'>,
  workflowId: string,
) {
  const session = order.checkoutSessionId;
  if (!session) throw new Error('Expected a Checkout Session');
  const claim = await claimCheckout(commands, order.id, session, workflowId);
  return commands.applyClaimedCheckoutSnapshot(await stripe.readCheckout(session), claim);
}

/** Static test evidence only. Use refreshCheckout for actual provider reads. */
export async function applyFixtureCheckout(commands: Commands, snapshot: CheckoutSnapshot, workflowId: string) {
  if (!snapshot.clientReferenceId) throw new Error('Expected an order locator');
  const admission = await commands.beginCheckoutRefresh({
    orderId: snapshot.clientReferenceId,
    sessionId: snapshot.sessionId,
    workflowId,
  });
  if (admission.kind === 'completed') return { changed: false } as const;
  return commands.applyClaimedCheckoutSnapshot(snapshot, admission.command.value);
}
