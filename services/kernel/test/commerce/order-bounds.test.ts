import { checkoutJob, releaseCheckout } from './support/checkout-jobs.ts';
import { applyFixtureCheckout, claimCheckout, refreshCheckout } from './support/checkout-refresh.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { PoolClient } from 'pg';
import * as model from '../../src/commerce/model.ts';
import { createStripePort } from '../../src/commerce/stripe.ts';
import { CheckoutMismatchError } from '../../src/commerce/settlement.ts';
import { readOrder, readOrderTransactions } from '../../src/commerce/store.ts';
import { createCommerceWork } from '../../src/commerce/work.ts';
import { routeOf } from '../../src/route/route.ts';
import { composeWork } from '../../src/composition/work.ts';
import { COMMAND_STEP_RETRIES } from '../../src/work/retries.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import { until, workFixture } from './support/work-fixture.ts';

let fixture: Awaited<ReturnType<typeof workFixture>>;
let proxy: ReturnType<typeof Bun.serve>;
let worker: Awaited<ReturnType<typeof composeWork>>;
let stripe: ReturnType<typeof createStripePort>;
let transactionCount = 256;
beforeAll(async () => {
  fixture = await workFixture();
  // A dispute can embed many balance transactions even with the existing ten-dispute object cap.
  proxy = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === '/v1/disputes')
        return Response.json({
          object: 'list',
          has_more: false,
          data: [
            {
              id: 'du_bounds',
              status: 'won',
              amount: 0,
              balance_transactions: Array.from({ length: transactionCount - 1 }, (_, n) => ({
                id: `txn_bounds${n}`,
                amount: 1,
                fee: 0,
                net: 1,
                currency: 'usd',
                fee_details: [],
                exchange_rate: null,
                created: 1767225600,
              })),
            },
          ],
        });
      return fetch(`http://127.0.0.1:${fixture.transport.port}${url.pathname}${url.search}`, request);
    },
  });
  stripe = createStripePort({
    apiKey: 'sk_test_bounds',
    managedPayments: false,
    host: '127.0.0.1',
    port: proxy.port!,
    protocol: 'http',
    maxNetworkRetries: 0,
    clock: () => new Date(),
  });
  worker = await composeWork(
    [
      createCommerceWork({
        stripe,
        checkout: { successUrl: 'https://test/success', cancelUrl: 'https://test/cancel' },
      }),
    ],
    {
      pool: fixture.pool,
      client: fixture.client,
      databaseUrl: process.env.DATABASE_URL!,
      executorId: 'order-bounds',
      env: workerTestEnv(),
    },
  );
  await worker.launch();
}, 30_000);
afterAll(async () => {
  await worker?.shutdown();
  await proxy?.stop(true);
  await fixture?.close();
}, 30_000);

async function contents(orderId: string) {
  const result: unknown[] = [];
  for (const table of ['purchase_order', 'order_transaction', 'entitlement']) {
    result.push(
      (
        await fixture.pool.query(`SELECT * FROM commerce.${table} WHERE route=$1 AND order_id=$2 ORDER BY 1,2,3`, [
          routeOf(orderId),
          orderId,
        ])
      ).rows,
    );
  }
  result.push(
    (await fixture.pool.query("SELECT * FROM core.outbox WHERE data->>'orderId'=$1 ORDER BY id", [orderId])).rows,
  );
  result.push((await fixture.pool.query('SELECT * FROM core.receipt ORDER BY partition_no, idempotency_key')).rows);
  return result;
}

test('an order at the 256 transaction cap records every transaction and replay changes nothing', async () => {
  expect(model).toMatchObject({ MAX_ORDER_TRANSACTIONS: 256 });
  transactionCount = 256;
  const { order, session } = await fixture.checkout();
  fixture.transport.fake.pay(session.id);
  const claim = await claimCheckout(fixture.commands, order.id, session.id, 'bounds:cap');
  const snapshot = await stripe.readCheckout(session.id);
  expect(snapshot.transactions).toHaveLength(256);
  await fixture.commands.applyClaimedCheckoutSnapshot(snapshot, claim);
  expect(await readOrderTransactions(fixture.pool, routeOf(order.id)!, order.id)).toHaveLength(256);
  const repeated = await claimCheckout(fixture.commands, order.id, session.id, 'bounds:replay');
  const before = await contents(order.id);
  expect(
    await fixture.commands.applyClaimedCheckoutSnapshot(await stripe.readCheckout(session.id), repeated),
  ).toMatchObject({ changed: false });
  expect(await contents(order.id)).toEqual(before);
});

test('one over the cap fails visibly and retains only committed refresh admissions', async () => {
  transactionCount = 257;
  const { order, session } = await fixture.checkout();
  fixture.transport.fake.pay(session.id);
  const before = await contents(order.id);
  await expect(stripe.readCheckout(session.id)).rejects.toBeInstanceOf(model.StripeUnavailableError);
  expect(await contents(order.id)).toEqual(before);
  const event = await fixture.deliver('checkout.session.completed', session.id);
  // Advance the deadline only after the real worker has persisted the failed attempt.
  for (let attempt = 1; attempt < COMMAND_STEP_RETRIES.maxAttempts; attempt++) {
    const retry = await until(
      () => checkoutJob(fixture.pool, event.id),
      (job) => job?.status === 'scheduled' || job?.status === 'failed',
    );
    expect(retry).toMatchObject({ status: 'scheduled', attempt });
    await releaseCheckout(fixture.pool, event.id);
  }
  await expect(fixture.finish(event.id)).rejects.toThrow('unavailable');
  expect(await checkoutJob(fixture.pool, event.id)).toMatchObject({ status: 'failed', orderId: null, payload: null });
  const current = await contents(order.id);
  expect(current[0]).toMatchObject([{ settlement: 'pending', observed_at: null }]);
  expect(current.slice(1, 3)).toEqual(before.slice(1, 3));
  const financial = (receipts: unknown) =>
    (receipts as { command_kind: string }[]).filter((row) => row.command_kind !== 'commerce.checkout.refresh');
  expect(financial(current[4])).toEqual(financial(before[4]));
}, 30_000);

test('the trusted snapshot command also rejects an over-cap snapshot before any SQL', async () => {
  transactionCount = 256;
  const { order, session } = await fixture.checkout();
  fixture.transport.fake.pay(session.id);
  const claim = await claimCheckout(fixture.commands, order.id, session.id, 'bounds:command');
  const snapshot = await stripe.readCheckout(session.id);
  snapshot.transactions.push({ ...snapshot.transactions[0]!, id: 'txn_overcap' });
  const before = await contents(order.id);
  let queries = 0;
  const original = fixture.pool.query;
  fixture.pool.query = ((...args: Parameters<typeof original>) => {
    queries++;
    return Reflect.apply(original, fixture.pool, args);
  }) as typeof original;
  try {
    await expect(fixture.commands.applyClaimedCheckoutSnapshot(snapshot, claim)).rejects.toBeInstanceOf(
      CheckoutMismatchError,
    );
    expect(queries).toBe(0);
  } finally {
    fixture.pool.query = original;
  }
  expect(await contents(order.id)).toEqual(before);
});

test('stored order transactions stay within the cap across snapshots with different IDs', async () => {
  transactionCount = 200;
  const rejectedOrder = await fixture.checkout();
  fixture.transport.fake.pay(rejectedOrder.session.id);
  const claim = await claimCheckout(
    fixture.commands,
    rejectedOrder.order.id,
    rejectedOrder.session.id,
    'bounds:seed-rejected',
  );
  const rawInitial = await stripe.readCheckout(rejectedOrder.session.id);
  const initial = {
    ...rawInitial,
    transactions: rawInitial.transactions.map((transaction) => ({
      ...transaction,
      id: `txn_${transaction.id.slice(4)}${rejectedOrder.order.id.replaceAll('-', '')}`,
    })),
  };
  await fixture.commands.applyClaimedCheckoutSnapshot(initial, claim);
  const extra = (count: number) =>
    Array.from({ length: count }, (_, n) => ({
      ...initial.transactions[0]!,
      id: `txn_boundsnew${rejectedOrder.order.id.replaceAll('-', '')}${n}`,
    }));
  const tooMany = {
    ...initial,
    observedAt: new Date(Date.parse(initial.observedAt) + 1_000).toISOString(),
    transactions: extra(57),
  };
  const failed = await claimCheckout(
    fixture.commands,
    rejectedOrder.order.id,
    rejectedOrder.session.id,
    'bounds:stored-over-cap',
  );
  const before = await contents(rejectedOrder.order.id);
  await expect(fixture.commands.applyClaimedCheckoutSnapshot(tooMany, failed)).rejects.toBeInstanceOf(
    CheckoutMismatchError,
  );
  expect(await contents(rejectedOrder.order.id)).toEqual(before);

  const acceptedOrder = await fixture.checkout();
  fixture.transport.fake.pay(acceptedOrder.session.id);
  const accepted = await claimCheckout(
    fixture.commands,
    acceptedOrder.order.id,
    acceptedOrder.session.id,
    'bounds:seed-accepted',
  );
  const rawAcceptedInitial = await stripe.readCheckout(acceptedOrder.session.id);
  const acceptedInitial = {
    ...rawAcceptedInitial,
    transactions: rawAcceptedInitial.transactions.map((transaction) => ({
      ...transaction,
      id: `txn_${transaction.id.slice(4)}${acceptedOrder.order.id.replaceAll('-', '')}`,
    })),
  };
  await fixture.commands.applyClaimedCheckoutSnapshot(acceptedInitial, accepted);
  const acceptedSnapshot = {
    ...acceptedInitial,
    observedAt: new Date(Date.parse(acceptedInitial.observedAt) + 1_000).toISOString(),
    transactions: Array.from({ length: 56 }, (_, n) => ({
      ...acceptedInitial.transactions[0]!,
      id: `txn_boundsaccepted${acceptedOrder.order.id.replaceAll('-', '')}${n}`,
    })),
  };
  await applyFixtureCheckout(fixture.commands, acceptedSnapshot, 'bounds:stored-at-cap');
  expect(
    await readOrderTransactions(fixture.pool, routeOf(acceptedOrder.order.id)!, acceptedOrder.order.id),
  ).toHaveLength(256);
});

test('fulfilment without new transactions does not add a transaction-count statement', async () => {
  transactionCount = 2;
  const { order, session } = await fixture.checkout();
  fixture.transport.fake.pay(session.id);
  const claim = await claimCheckout(fixture.commands, order.id, session.id, 'bounds:statement-seed');
  const rawSnapshot = await stripe.readCheckout(session.id);
  const snapshot = {
    ...rawSnapshot,
    transactions: rawSnapshot.transactions.map((transaction) => ({
      ...transaction,
      id: `txn_${transaction.id.slice(4)}${order.id.replaceAll('-', '')}`,
    })),
  };
  await fixture.commands.applyClaimedCheckoutSnapshot(snapshot, claim);
  const later = {
    ...snapshot,
    observedAt: new Date(Date.parse(snapshot.observedAt) + 1_000).toISOString(),
    disputes: [{ ...snapshot.disputes[0]!, status: 'lost' }],
  };
  const next = await claimCheckout(fixture.commands, order.id, session.id, 'bounds:no-new-transaction');
  const queries: string[] = [];
  const tracked = new WeakSet<object>();
  const onAcquire = (client: PoolClient) => {
    if (tracked.has(client)) return;
    tracked.add(client);
    const originalQuery = client.query.bind(client);
    client.query = ((...queryArgs: [string | { text: string }, ...unknown[]]) => {
      const query = queryArgs[0];
      queries.push(typeof query === 'string' ? query : query.text);
      return Reflect.apply(originalQuery, client, queryArgs);
    }) as typeof client.query;
  };
  fixture.pool.on('acquire', onAcquire);
  try {
    await fixture.commands.applyClaimedCheckoutSnapshot(later, next);
  } finally {
    fixture.pool.removeListener('acquire', onAcquire);
  }
  expect(queries.some((sql) => /FROM commerce\.order_transaction\b/i.test(sql))).toBe(true);
  expect(queries.some((sql) => /FROM commerce\.order_transaction\b[\s\S]*LIMIT\s+257\b/i.test(sql))).toBe(false);
  expect(await readOrderTransactions(fixture.pool, routeOf(order.id)!, order.id)).toHaveLength(
    snapshot.transactions.length,
  );
});

test('grant uses the target captured at order creation when the creator offer is gone', async () => {
  transactionCount = 1;
  const { order, session } = await fixture.checkout();
  const offer = (
    await fixture.pool.query('SELECT target_subject_id FROM commerce.offer WHERE route=$1 AND offer_id=$2', [
      routeOf(order.offerId),
      order.offerId,
    ])
  ).rows[0]!;
  expect(await readOrder(fixture.pool, routeOf(order.id)!, order.id)).toMatchObject({
    targetSubjectId: offer.target_subject_id,
  });
  await fixture.pool.query('DELETE FROM commerce.offer WHERE route=$1 AND offer_id=$2', [
    routeOf(order.offerId),
    order.offerId,
  ]);
  fixture.transport.fake.pay(session.id);
  await refreshCheckout(fixture.commands, { ...order, checkoutSessionId: session.id }, stripe, 'bounds:missing-offer');
  expect(await fixture.entitlements(order.id)).toMatchObject([
    { target_subject_id: offer.target_subject_id, revoked_at: null },
  ]);
});
