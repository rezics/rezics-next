import { expect } from 'bun:test';
import { systemClock } from '../../../src/clock.ts';
import { runCheckoutTurn } from '../../../src/commerce/checkout-work.ts';
import claim from '../../../src/commerce/checkout-work-claim.sql';
import { readCommerceWorkerConfig } from '../../../src/commerce/config.ts';
import { checkoutWorkKey, createCommerceWork } from '../../../src/commerce/enqueue.ts';
import { createStripePort } from '../../../src/commerce/stripe.ts';
import { createCheckoutRunner } from '../../../src/commerce/work.ts';
import { knownOrderRepairWorkflowId, stripeEventWorkflowId } from '../../../src/commerce/work-contract.ts';
import { newId, routeOf } from '../../../src/route/route.ts';
import { createWorkerAuthorization } from '../../../src/work/authorization.ts';
import { WORK_QUEUES } from '../../../src/work/queues.ts';
import type { NativeAnchorFixture } from './checkout-anchor.ts';
import { checkoutJob } from './checkout-jobs.ts';

/** Drive the production claim and transition inside capture, without idle polls
 * or concurrent services. Only fixture observations use the unmeasured pool. */
export function paymentGrowthJobs(fixture: NativeAnchorFixture, port: number) {
  const { pool, admin } = fixture.db;
  const env = {
    ...fixture.f.workerEnv,
    STRIPE_SECRET_KEY: 'sk_test_payment_growth',
    STRIPE_MANAGED_PAYMENTS: 'false',
    STRIPE_API_HOST: `http://127.0.0.1:${port}`,
    STRIPE_ACCOUNT_NAMESPACE: 'payment-growth',
    STRIPE_LIVEMODE: 'false',
    CHECKOUT_SUCCESS_URL: 'https://web.test/success',
    CHECKOUT_CANCEL_URL: 'https://web.test/cancel',
  };
  const config = readCommerceWorkerConfig(env)!;
  const context = { pool, env, clock: systemClock };
  const stripe = createStripePort({ ...config.stripe, clock: systemClock });
  const run = createCheckoutRunner(
    {
      stripe,
      checkout: { successUrl: config.successUrl, cancelUrl: config.cancelUrl },
    },
    { ...context, getAuthorization: () => createWorkerAuthorization(context) },
  );
  const enqueue = createCommerceWork(pool);

  async function finish(kind: 'repair' | 'event', ids: readonly string[]) {
    const pending = new Map(ids.map((id) => [checkoutWorkKey(id), id] as const));
    expect(pending.size).toBe(ids.length);
    // A trigger resolves its anchor once and takes at most one more turn in its Session.
    let turns = 2 * ids.length;
    while (pending.size) {
      const jobs = await claim.run(pool, { capacity: WORK_QUEUES.effects.workerConcurrency });
      turns -= jobs.length;
      if (!jobs.length || turns < 0) throw new Error('Checkout growth batch did not progress');
      await Promise.all(
        jobs.map(async (job) => {
          const id = pending.get(job.key);
          if (!id || job.kind !== kind) throw new Error('Unexpected job during checkout growth');
          await runCheckoutTurn(pool, job, run);
          const row = await checkoutJob(admin, id);
          if (row?.status === 'waiting' || row?.status === 'due') return;
          expect(row).toMatchObject({
            kind,
            status: 'done',
            intent: null,
            orderId: null,
            lane: null,
            nextRun: null,
            payload: null,
            failure: null,
          });
          pending.delete(job.key);
        }),
      );
    }
  }

  return {
    enqueue,
    stripe,
    finish,
    async providerEvents(sessionId: string, from: number, to: number) {
      const created = Math.floor(Date.now() / 1000);
      for (let start = from; start < to; start += 64) {
        const events = Array.from(
          { length: Math.min(64, to - start) },
          () => `evt_growth${Bun.randomUUIDv7().replaceAll('-', '')}`,
        );
        await Promise.all(
          events.map((eventId) =>
            enqueue.enqueueStripeEvent({
              eventId,
              type: 'checkout.session.completed',
              created,
              livemode: false,
              sessionId,
              paymentIntentId: null,
            }),
          ),
        );
        await finish('event', events.map(stripeEventWorkflowId));
      }
    },
    async unrelatedHistory(orderIdSeed: string, from: number, to: number) {
      const route = routeOf(orderIdSeed);
      if (route === null) throw new Error('Payment growth repair seed must have a route');
      for (let start = from; start < to; start += 64) {
        const ids = await Promise.all(
          Array.from({ length: Math.min(64, to - start) }, async () => {
            const orderId = newId(route);
            const name = `growth${Bun.randomUUIDv7().replaceAll('-', '')}`;
            const id = await enqueue.enqueueKnownOrderRepair(orderId, name);
            expect(id).toBe(knownOrderRepairWorkflowId(orderId, name));
            return id;
          }),
        );
        await finish('repair', ids);
      }
    },
    async assertNoSdkHistory() {
      const copies = await admin.query(
        `SELECT 1 FROM dbos.workflow_status
         UNION ALL SELECT 1 FROM dbos.workflow_input
         UNION ALL SELECT 1 FROM dbos.workflow_output
         UNION ALL SELECT 1 FROM dbos.operation_outputs
         UNION ALL SELECT 1 FROM dbos.workflow_events
         UNION ALL SELECT 1 FROM dbos.workflow_events_history
         UNION ALL SELECT 1 FROM dbos.notifications
         UNION ALL SELECT 1 FROM dbos.streams LIMIT 1`,
      );
      expect(copies.rows).toEqual([]);
    },
  };
}
