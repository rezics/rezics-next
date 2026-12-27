import { DBOS } from '@dbos-inc/dbos-sdk';
import { registerSubjectOfferWork } from './subject-offer-work.ts';
import { registerCreatorSales } from './creator-sales-work.ts';
import { registerCommerceErasure } from './erasure-participant.ts';
import type { StripePaymentProfilePort } from './payment-profile-provider.ts';
import { routeOf } from '../route/route.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import { createCheckoutAnchorResolver, type CheckoutAnchor, type CheckoutAnchorResult } from './checkout-anchor.ts';
import { CheckoutMismatchError } from './settlement.ts';
import { readCommerceProviderConfig } from './config.ts';
import type { WorkModule } from '../work/registry.ts';
import { createCommerceCommands, type CheckoutOutcome } from './commands.ts';
import { createCheckoutForOrder } from './creation-attempt.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import {
  StripeUnavailableError,
  type CheckoutLocator,
  type StripeCheckoutLocatorPort,
  type StripeEventRef,
  type StripePort,
} from './model.ts';
import { readOrder, readOrderTransactions } from './store.ts';
import { createPayouts } from './payouts.ts';
import { createCommerceWork as createCommerceEnqueue } from './enqueue.ts';
import {
  CHECKOUT_SYNC_WORKFLOW,
  checkoutWorkflowId,
  EXPIRY_SYNC_WORKFLOW,
  ORDER_RECONCILE_WORKFLOW,
  orderExpiryWorkflowId,
  orderReconcileWorkflowId,
  STRIPE_EVENT_WORKFLOW,
  WORKFLOWS_QUEUE,
  KNOWN_ORDER_REPAIR_WORKFLOW,
  checkoutPartitionKey,
} from './work-contract.ts';
import clockQuery from './work-clock.sql';

export type CommerceWorkDependencies = {
  stripe: StripePort;
  /** Trusted test/service clock for royalty command T; otherwise PostgreSQL supplies it. */
  royaltyClock?: () => Date;
  checkout: { successUrl: string; cancelUrl: string };
  provider?: Readonly<{ accountNamespace: string; livemode: boolean }>;
  buyerPaymentMethods?: Readonly<{ provider: StripePaymentProfilePort; providerNamespace: string }>;
};

/** Registration owns closures over explicit ports; the worker supplies its pool and queue registry. */
export function createCommerceWork(deps: CommerceWorkDependencies): WorkModule {
  const { stripe } = deps;
  const checkout = { ...deps.checkout };
  return {
    name: 'commerce',
    async register(context) {
      const { pool, queues, client, addEffects, env, clock: workClock } = context;
      registerCommerceErasure(context, deps.buyerPaymentMethods);
      registerSubjectOfferWork(context);
      await registerCreatorSales(context);
      const provider = { ...(deps.provider ?? readCommerceProviderConfig(env)) };
      const locator: StripeCheckoutLocatorPort = {
        readCheckoutLocator(sessionId) {
          if (!('readCheckoutLocator' in stripe) || typeof stripe.readCheckoutLocator !== 'function')
            throw new StripeUnavailableError('Checkout locator is unavailable');
          return stripe.readCheckoutLocator(sessionId) as Promise<CheckoutLocator>;
        },
      };
      const resolver = createCheckoutAnchorResolver({
        pool,
        stripe: { ...locator, findCheckoutSession: stripe.findCheckoutSession.bind(stripe) },
        provider,
      });
      if (!Object.hasOwn(queues, WORKFLOWS_QUEUE)) throw new Error('Commerce requires the workflows queue');
      const { access, readConsent } = context.getAuthorization();
      const commands = createCommerceCommands({ pool, access, readConsent, clock: workClock });
      const stripeRetries = {
        retriesAllowed: true,
        intervalSeconds: 1,
        backoffRate: 2,
        maxAttempts: 5,
        shouldRetry: (error: unknown) => error instanceof StripeUnavailableError,
      };
      const refreshRetries = {
        ...COMMAND_STEP_RETRIES,
        shouldRetry: (error: unknown) => stripeRetries.shouldRetry(error) || COMMAND_STEP_RETRIES.shouldRetry(error),
      };
      // The limit covers the actual physical body, even if DBOS abandons its checkpoint.
      let physical = 0;
      async function attempt<T>(run: () => Promise<T>): Promise<T> {
        if (physical >= queues.effects.workerConcurrency)
          throw new StripeUnavailableError('Checkout capacity unavailable');
        physical++;
        try {
          return await withRequestDeadline(deadlineFor(20_000), run);
        } finally {
          physical--;
        }
      }
      const resolveCheckout = DBOS.registerStep(
        (ref: StripeEventRef): Promise<CheckoutAnchorResult> =>
          attempt(async () => {
            let identity: CheckoutLocator | undefined;
            const eventResolver = createCheckoutAnchorResolver({
              pool,
              provider,
              stripe: {
                findCheckoutSession: stripe.findCheckoutSession.bind(stripe),
                async readCheckoutLocator(sessionId) {
                  identity = await locator.readCheckoutLocator(sessionId);
                  return identity;
                },
              },
            });
            const result = await eventResolver.resolveEvent(ref);
            // Unrelated malformed correlation is a refused wake-up. A contradictory native locator
            // fails visibly, without admitting a claim or reading financial children.
            if (
              result.kind === 'mismatch' &&
              identity?.clientReferenceId &&
              routeOf(identity.clientReferenceId) !== null
            )
              throw new CheckoutMismatchError('Checkout correlation differs from the order');
            return result;
          }),
        { name: 'commerce.resolveCheckout', ...stripeRetries },
      );
      const expiryDelay = DBOS.registerStep(
        async (checkoutExpiresAt: string) => {
          const row = await clockQuery.run(pool);
          if (!row) throw new Error('PostgreSQL clock is unavailable');
          const remaining = Date.parse(checkoutExpiresAt) + 600_000 - Date.parse(row.observedAt);
          return remaining <= 0 ? 0 : Math.ceil(remaining / 1000);
        },
        { name: 'commerce.expiryDelay' },
      );
      async function sessionAnchor(sessionId: string): Promise<CheckoutAnchor | null> {
        const identity = await locator.readCheckoutLocator(sessionId);
        const id = identity.clientReferenceId;
        if (
          identity.sessionId !== sessionId ||
          identity.livemode !== provider.livemode ||
          identity.mode !== 'payment' ||
          !id ||
          id !== identity.metadataOrderId
        )
          return null;
        const result = await resolver.resolveKnownOrder({ orderId: id });
        return result.kind === 'anchor' && result.anchor.sessionId === sessionId ? result.anchor : null;
      }
      type Refresh = { anchor: CheckoutAnchor; intent: string };
      const refresh = DBOS.registerStep(
        (input: Refresh) =>
          attempt(async () => {
            const result = await resolver.resolveKnownOrder({ orderId: input.anchor.orderId });
            if (result.kind !== 'anchor' || result.anchor.sessionId !== input.anchor.sessionId)
              throw new CheckoutMismatchError('Checkout binding differs from the order');
            const admission = await commands.beginCheckoutRefresh({
              ...input.anchor,
              workflowId: `wf:${input.intent}`,
            });
            if (admission.kind === 'completed') return;
            // Admission/completion uses native evidence only. A replay of completed A sends nothing to Stripe.
            const current = await sessionAnchor(input.anchor.sessionId);
            if (!current || current.orderId !== input.anchor.orderId)
              throw new CheckoutMismatchError('Checkout correlation differs from the order');
            const snapshot = await stripe.readCheckout(input.anchor.sessionId);
            const order = admission.command.value.order;
            if (
              snapshot.livemode !== provider.livemode ||
              snapshot.sessionId !== order.checkoutSessionId ||
              snapshot.clientReferenceId !== order.id ||
              snapshot.metadataOrderId !== order.id ||
              snapshot.currency !== order.currency ||
              snapshot.amountSubtotalMinor !== order.unitAmountMinor
            )
              throw new CheckoutMismatchError('Checkout identity or price differs from the order');
            await commands.applyClaimedCheckoutSnapshot(
              { ...snapshot, observedAt: workClock().toISOString() },
              admission.command.value,
            );
          }),
        { name: 'commerce.refreshCheckout', ...refreshRetries },
      );
      const checkoutSync = DBOS.registerWorkflow(async (input: Refresh) => refresh(input), {
        name: CHECKOUT_SYNC_WORKFLOW,
      });
      async function sync(anchor: CheckoutAnchor, intent: string, workflowID = intent) {
        const child = await DBOS.startWorkflow(checkoutSync, {
          workflowID,
          workflowIDReusePolicy: 'return-existing',
          queueName: 'effects',
          enqueueOptions: { queuePartitionKey: checkoutPartitionKey(provider, anchor.sessionId) },
        })({ anchor, intent });
        await child.getResult();
      }
      DBOS.registerWorkflow(
        async (ref: StripeEventRef) => {
          const resolved = await resolveCheckout(ref);
          if (resolved.kind === 'anchor') {
            await sync(resolved.anchor, checkoutWorkflowId(resolved.anchor.sessionId, ref.eventId));
          }
        },
        { name: STRIPE_EVENT_WORKFLOW },
      );
      DBOS.registerWorkflow(
        async (orderId: string) => {
          const result = await DBOS.runStep(() => resolver.resolveKnownOrder({ orderId }), {
            name: 'commerce.resolveRepair',
            ...stripeRetries,
          });
          if (result.kind === 'anchor') await sync(result.anchor, `${DBOS.workflowID!}:refresh`);
        },
        { name: KNOWN_ORDER_REPAIR_WORKFLOW },
      );
      const getOrder = DBOS.registerStep(
        async (orderId: string) => {
          const route = routeOf(orderId);
          if (route === null) return null;
          const order = await readOrder(pool, route, orderId);
          if (!order || order.workBuyout) return null;
          const { settlement, checkoutSessionId, checkoutExpiresAt } = order;
          return { settlement, checkoutSessionId, checkoutExpiresAt };
        },
        { name: 'commerce.readOrder' },
      );
      const createCheckout = DBOS.registerStep(
        (orderId: string): Promise<CheckoutOutcome | null> =>
          attempt(() => createCheckoutForOrder({ commands, stripe, urls: checkout }, orderId)),
        { name: 'commerce.createCheckout', ...stripeRetries },
      );
      const recordCheckout = DBOS.registerStep(
        async (orderId: string, outcome: CheckoutOutcome) => {
          await commands.recordCheckout(orderId, outcome);
        },
        { name: 'commerce.recordCheckout', ...COMMAND_STEP_RETRIES },
      );
      const expirySync = DBOS.registerWorkflow(
        async (orderId: string) => {
          const order = await getOrder(orderId);
          if (
            !order ||
            order.settlement === 'paid' ||
            order.settlement === 'failed' ||
            !order.checkoutSessionId ||
            !order.checkoutExpiresAt
          )
            return;
          await sync({ orderId, sessionId: order.checkoutSessionId }, DBOS.workflowID!, `${DBOS.workflowID!}:refresh`);
        },
        { name: EXPIRY_SYNC_WORKFLOW },
      );
      DBOS.registerWorkflow(
        async (orderId: string) => {
          let order = await getOrder(orderId);
          if (!order || order.settlement === 'paid' || order.settlement === 'failed') return;
          if (!order.checkoutSessionId) {
            const outcome = await createCheckout(orderId);
            if (outcome) await recordCheckout(orderId, outcome);
            order = await getOrder(orderId);
            if (!order || order.settlement === 'paid' || order.settlement === 'failed') return;
          }
          if (!order.checkoutSessionId || !order.checkoutExpiresAt) return;
          const workflowId = DBOS.workflowID!;
          await sync({ orderId, sessionId: order.checkoutSessionId }, `${workflowId}:initial`);
          order = await getOrder(orderId);
          if (
            !order ||
            order.settlement === 'paid' ||
            order.settlement === 'failed' ||
            !order.checkoutSessionId ||
            !order.checkoutExpiresAt
          )
            return;
          const delaySeconds = await expiryDelay(order.checkoutExpiresAt);
          await DBOS.startWorkflow(expirySync, {
            workflowID: orderExpiryWorkflowId(orderId),
            workflowIDReusePolicy: 'return-existing',
            queueName: WORKFLOWS_QUEUE,
            enqueueOptions: { delaySeconds },
          })(orderId);
        },
        { name: ORDER_RECONCILE_WORKFLOW },
      );
      const payouts = createPayouts({ pool, clock: deps.royaltyClock });
      addEffects([
        {
          name: 'commerce_repair_order',
          types: ['com.rezics.commerce.order.repair_requested.v1'],
          async run(event) {
            const { orderId, name } = event.data as { orderId: string; name: string };
            await createCommerceEnqueue(client).enqueueKnownOrderRepair(orderId, name);
          },
        },
        {
          name: 'commerce_royalty',
          types: [
            'com.rezics.commerce.transactions.recorded.v1',
            'com.rezics.commerce.money.observed.v1',
            'com.rezics.commerce.order.updated.v1',
          ],
          async run(event) {
            const { orderId, transactionIds, testOnly } = event.data as {
              orderId: string;
              transactionIds?: string[];
              testOnly?: boolean;
            };
            if (testOnly === true) return;
            // A later paid decision or ordinary known-order repair can release a prior pending source obligation.
            const route = routeOf(orderId);
            if (route === null) return;
            const ids = transactionIds ?? (await readOrderTransactions(pool, route, orderId)).map((t) => t.id);
            await payouts.recordTransactions(orderId, ids, `effect:${event.id}:royalty`);
          },
        },
        {
          name: 'commerce_reconcile_order',
          types: ['com.rezics.commerce.order.created.v1'],
          async run(event) {
            const { orderId, testOnly } = event.data as { orderId: string; testOnly?: boolean };
            if (testOnly === true) return;
            await client.enqueue(
              {
                workflowName: ORDER_RECONCILE_WORKFLOW,
                workflowID: orderReconcileWorkflowId(orderId),
                workflowIDReusePolicy: 'return-existing',
                queueName: WORKFLOWS_QUEUE,
                delaySeconds: 900,
              },
              orderId,
            );
          },
        },
      ]);
    },
  };
}
