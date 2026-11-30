import type { Pool } from 'pg';
import { GrantDeniedError } from '../access/grant-commands.ts';
import type { Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { createCommerceCommands } from './commands.ts';
import { createCheckoutForOrder } from './creation-attempt.ts';
import type { Order, StripePort } from './model.ts';
import { readOrder } from './store.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import { isLoopbackCheckoutPort } from './stripe.ts';
import { sameWorkBuyoutTerms } from './work-buyout.ts';
import { WorkUpgradeSourceConflictError, type WorkUpgradeConsent } from './work-upgrade-checkout.ts';

type Commands = ReturnType<typeof createCommerceCommands>;
type CheckoutDependencies = {
  pool: Pool;
  commands: Commands;
  stripe: StripePort;
  successUrl: string;
  cancelUrl: string;
};

/** Commands release their connections before the provider call. Replays must read
 * the current order because the create receipt predates its Checkout outcome.
 */
export async function checkout(
  deps: CheckoutDependencies,
  actor: Actor,
  offerId: string,
  expectedOfferRevision: number,
  requestKey: string,
): Promise<Order> {
  return withRequestDeadline(deadlineFor(20_000), async () => {
    const created = await deps.commands.createOrder(actor, offerId, expectedOfferRevision, requestKey);
    return checkoutCreatedOrder(deps, created.value.id);
  });
}

/** Explicit private composition. No order is written against a live provider. */
export async function checkoutWorkUpgrade(
  deps: CheckoutDependencies,
  actor: Actor,
  consent: WorkUpgradeConsent,
  requestKey: string,
) {
  if (!isLoopbackCheckoutPort(deps.stripe) || deps.stripe.managedPayments) throw new GrantDeniedError();
  return withRequestDeadline(deadlineFor(20_000), async () => {
    const { value } = await deps.commands.createWorkUpgradeOrder(actor, consent, requestKey);
    const order = await checkoutCreatedOrder(deps, value.order.id, (current) => {
      if (
        !current.workBuyout ||
        !value.order.workBuyout ||
        !sameWorkBuyoutTerms(current.workBuyout, value.order.workBuyout) ||
        current.buyerAccountId !== value.order.buyerAccountId ||
        current.creatorAccountId !== value.order.creatorAccountId ||
        current.offerId !== consent.offerId ||
        current.offerRevision !== consent.offerRevision ||
        current.unitAmountMinor !== value.quote.dueMinor ||
        value.quote.binding !== consent.binding
      )
        throw new WorkUpgradeSourceConflictError();
    });
    return { order, quote: value.quote };
  });
}

async function checkoutCreatedOrder(
  { pool, commands, stripe, successUrl, cancelUrl }: CheckoutDependencies,
  id: string,
  verify?: (order: Order) => void,
): Promise<Order> {
  const current = async () => {
    const order = await readOrder(pool, routeOf(id)!, id);
    if (!order) throw new Error('Created order is missing');
    verify?.(order);
    return order;
  };
  const order = await current();
  if (order.checkoutSessionId !== null || order.settlement === 'failed' || order.settlement === 'paid') return order;
  await createCheckoutForOrder({ commands, stripe, urls: { successUrl, cancelUrl } }, id);
  return current();
}
