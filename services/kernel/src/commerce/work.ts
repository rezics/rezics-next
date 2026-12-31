import type { Pool, PoolClient } from 'pg';
import { registerSubjectOfferWork } from './subject-offer-work.ts';
import { registerCreatorSales } from './creator-sales-work.ts';
import { registerCommerceErasure } from './erasure-participant.ts';
import type { StripePaymentProfilePort } from './payment-profile-provider.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { jsonParameter } from '../database/json.ts';
import type { CloudEvent } from '../events/log.ts';
import type { NativeEffect } from '../events/effects.ts';
import { createCheckoutAnchorResolver } from './checkout-anchor.ts';
import { assertTransactionBound, CheckoutMismatchError } from './settlement.ts';
import { readCommerceProviderConfig } from './config.ts';
import type { WorkContext, WorkModule } from '../work/registry.ts';
import { createCommerceCommands } from './commands.ts';
import { createCheckoutForOrder } from './creation-attempt.ts';
import {
  StripeUnavailableError,
  type CheckoutLocator,
  type StripeCheckoutLocatorPort,
  type StripeEventRef,
  type StripePort,
} from './model.ts';
import { readOrder, readOrderTransactions } from './store.ts';
import { createPayouts } from './payouts.ts';
import { checkoutWorkKey, enqueueCheckout } from './enqueue.ts';
import { startCheckoutService, type CheckoutJob, type CheckoutProgress } from './checkout-work.ts';
import {
  checkoutWorkflowId,
  orderReconcileWorkflowId,
  knownOrderRepairWorkflowId,
  checkoutPartitionKey,
} from './work-contract.ts';
import original from './checkout-work-source.sql';
import captureTransactions from './checkout-work-transactions.sql';

export type CommerceWorkDependencies = {
  stripe: StripePort;
  /** Trusted test/service clock for royalty command T. Otherwise PostgreSQL supplies it. */
  royaltyClock?: () => Date;
  checkout: { successUrl: string; cancelUrl: string };
  provider?: Readonly<{ accountNamespace: string; livemode: boolean }>;
  buyerPaymentMethods?: Readonly<{ provider: StripePaymentProfilePort; providerNamespace: string }>;
};

const repair = 'com.rezics.commerce.order.repair_requested.v1';
const created = 'com.rezics.commerce.order.created.v1';

/** Transfer from the original relay slot in the same transaction as the consumer receipt.
 * An already queued generic delivery has to present that same original and receipt. */
function paymentEffect(pool: Pool, name: string, types: string[]): NativeEffect {
  async function admit(db: Pool | PoolClient, event: CloudEvent) {
    const {
      orderId,
      testOnly,
      transactionIds,
      name: repairName,
    } = event.data as {
      orderId: string;
      testOnly?: boolean;
      transactionIds?: string[];
      name?: string;
    };
    const route = routeOf(orderId);
    const epoch = Number(event.source.split('.').at(-1));
    if (
      route === null ||
      event.subject !== orderId ||
      !types.includes(event.type) ||
      !Number.isSafeInteger(epoch) ||
      epoch < 1 ||
      event.source !== `urn:rezics:log:${partitionOf(route)}.${epoch}` ||
      !/^\d{19}$/.test(event.sequence)
    )
      throw new TypeError('Invalid Commerce event coordinates');
    const source = await original.run(db, {
      home: partitionOf(route),
      position: event.sequence,
      subject: orderId,
      epoch,
      id: event.id,
      type: event.type,
      data: jsonParameter(event.data),
      consumer: name,
    });
    if (!source) throw new TypeError('Commerce requires its original payment event');
    if (!source.pending || testOnly === true) return;
    if (event.type === created) {
      await enqueueCheckout(db, orderReconcileWorkflowId(orderId), { kind: 'reconcile', orderId });
    } else if (event.type === repair) {
      if (!repairName) throw new TypeError('Missing repair name');
      await enqueueCheckout(db, knownOrderRepairWorkflowId(orderId, repairName), { kind: 'repair', orderId });
    } else {
      if (transactionIds) assertTransactionBound(transactionIds);
      await enqueueCheckout(db, `effect:${event.id}:royalty`, {
        kind: 'royalty',
        orderId,
        ...(transactionIds && { payload: transactionIds }),
      });
    }
  }
  return { name, types, delivery: 'native', admit, run: (event) => admit(pool, event) };
}

export function createCheckoutRunner(
  deps: CommerceWorkDependencies,
  context: Pick<WorkContext, 'pool' | 'env' | 'clock' | 'getAuthorization'>,
) {
  const { pool, env, clock } = context;
  const { stripe } = deps;
  const checkout = { ...deps.checkout };
  const provider = { ...(deps.provider ?? readCommerceProviderConfig(env)) };
  const locator: StripeCheckoutLocatorPort = {
    readCheckoutLocator(sessionId) {
      if (!('readCheckoutLocator' in stripe) || typeof stripe.readCheckoutLocator !== 'function')
        throw new StripeUnavailableError('Checkout locator is unavailable');
      return stripe.readCheckoutLocator(sessionId) as Promise<CheckoutLocator>;
    },
  };
  const findCheckoutSession = stripe.findCheckoutSession.bind(stripe);
  const resolver = createCheckoutAnchorResolver({ pool, stripe: { ...locator, findCheckoutSession }, provider });
  const { access, readConsent } = context.getAuthorization();
  const commands = createCommerceCommands({ pool, access, readConsent, clock });
  const payouts = createPayouts({ pool, clock: deps.royaltyClock });
  const done = { kind: 'done' } as const;
  const laneFor = (session: string) => checkoutWorkKey(checkoutPartitionKey(provider, session));

  async function resolveEvent(ref: StripeEventRef) {
    let identity: CheckoutLocator | undefined;
    const eventResolver = createCheckoutAnchorResolver({
      pool,
      provider,
      stripe: {
        findCheckoutSession,
        async readCheckoutLocator(sessionId) {
          identity = await locator.readCheckoutLocator(sessionId);
          return identity;
        },
      },
    });
    const result = await eventResolver.resolveEvent(ref);
    if (result.kind === 'mismatch' && identity?.clientReferenceId && routeOf(identity.clientReferenceId) !== null)
      throw new CheckoutMismatchError('Checkout correlation differs from the order');
    return result;
  }

  async function refresh(orderId: string, intent: string, lane: string) {
    const result = await resolver.resolveKnownOrder({ orderId });
    if (result.kind !== 'anchor' || laneFor(result.anchor.sessionId) !== lane)
      throw new CheckoutMismatchError('Checkout binding differs from the order');
    const { sessionId } = result.anchor;
    // Derive the original receipt key only in memory. Never checkpoint an order + Session pair.
    const receipt = intent.startsWith('stripe:')
      ? checkoutWorkflowId(sessionId, intent.slice('stripe:'.length))
      : intent;
    const admission = await commands.beginCheckoutRefresh({ ...result.anchor, workflowId: `wf:${receipt}` });
    // Stable native completion under the order lock precedes any new provider read.
    if (admission.kind === 'completed') return;
    const identity = await locator.readCheckoutLocator(sessionId);
    if (
      identity.sessionId !== sessionId ||
      identity.livemode !== provider.livemode ||
      identity.mode !== 'payment' ||
      identity.clientReferenceId !== orderId ||
      identity.metadataOrderId !== orderId
    )
      throw new CheckoutMismatchError('Checkout correlation differs from the order');
    const current = await resolver.resolveKnownOrder({ orderId });
    if (current.kind !== 'anchor' || current.anchor.sessionId !== sessionId)
      throw new CheckoutMismatchError('Checkout binding differs from the order');
    const snapshot = await stripe.readCheckout(sessionId);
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
      { ...snapshot, observedAt: clock().toISOString() },
      admission.command.value,
    );
  }

  async function pending(orderId: string) {
    const route = routeOf(orderId);
    const order = route === null ? null : await readOrder(pool, route, orderId);
    return order && !order.workBuyout && order.settlement !== 'paid' && order.settlement !== 'failed' ? order : null;
  }

  async function advance(job: CheckoutJob): Promise<CheckoutProgress> {
    const { kind, intent, lane, payload, orderId } = job;
    if (!intent) throw new Error('Missing Checkout intent');
    if (!lane && kind === 'event') {
      const ref = payload as StripeEventRef;
      const result = await resolveEvent(ref);
      if (result.kind !== 'anchor') return done;
      const { sessionId, orderId } = result.anchor;
      return { kind: 'refresh', orderId, intent, lane: laneFor(sessionId) };
    }
    if (!orderId) throw new Error('Missing Checkout order');
    if (kind === 'royalty') {
      let ids = payload as string[] | null;
      if (ids === null) {
        if (!job.lease) throw new Error('Missing royalty lease');
        ids = (await readOrderTransactions(pool, routeOf(orderId)!, orderId)).map((t) => t.id);
        assertTransactionBound(ids);
        if (!ids.length) return done;
        const saved = await captureTransactions.run(pool, {
          key: job.key,
          lease: job.lease,
          transactions: jsonParameter(ids),
        });
        if (!saved?.applied) return done;
      }
      await payouts.recordTransactions(orderId, ids, intent);
      return done;
    }
    if (lane) {
      await refresh(orderId, intent, lane);
      const order = kind === 'reconcile' && (await pending(orderId));
      return order && order.checkoutSessionId && order.checkoutExpiresAt
        ? { kind: 'expiry', orderId, expiresAt: order.checkoutExpiresAt }
        : done;
    }
    if (kind === 'repair') {
      const result = await resolver.resolveKnownOrder({ orderId });
      return result.kind === 'anchor'
        ? { kind: 'refresh', orderId, intent: `${intent}:refresh`, lane: laneFor(result.anchor.sessionId) }
        : done;
    }
    if (kind !== 'reconcile' && kind !== 'expiry') throw new Error('Unexpected Checkout task');
    let order = await pending(orderId);
    if (kind === 'reconcile' && order && !order.checkoutSessionId) {
      // The creation command records every outcome before returning, including a lost reply.
      await createCheckoutForOrder({ commands, stripe, urls: checkout }, orderId);
      order = await pending(orderId);
    }
    if (!order?.checkoutSessionId || !order.checkoutExpiresAt) return done;
    return {
      kind: 'refresh',
      orderId,
      intent: kind === 'reconcile' ? `${intent}:initial` : intent,
      lane: laneFor(order.checkoutSessionId),
    };
  }
  return advance;
}

export function createCommerceWork(deps: CommerceWorkDependencies): WorkModule {
  return {
    name: 'commerce',
    async register(context) {
      const { pool, queues } = context;
      registerCommerceErasure(context, deps.buyerPaymentMethods);
      registerSubjectOfferWork(context);
      await registerCreatorSales(context);
      const advance = createCheckoutRunner(deps, context);
      if (!context.addNativeEffects) throw new Error('Commerce requires native payment admission');
      context.addNativeEffects([
        paymentEffect(pool, 'commerce_repair_order', [repair]),
        paymentEffect(pool, 'commerce_royalty', [
          'com.rezics.commerce.transactions.recorded.v1',
          'com.rezics.commerce.money.observed.v1',
          'com.rezics.commerce.order.updated.v1',
        ]),
        paymentEffect(pool, 'commerce_reconcile_order', [created]),
      ]);
      context.addService(() => startCheckoutService(pool, queues.effects.workerConcurrency, advance));
    },
  };
}
