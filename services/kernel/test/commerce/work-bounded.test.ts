import { checkoutJob, releaseCheckout } from './support/checkout-jobs.ts';
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { Pool } from 'pg';
import { checkoutWorkKey } from '../../src/commerce/enqueue.ts';
import { orderReconcileWorkflowId } from '../../src/commerce/work-contract.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { workFixture } from './support/work-fixture.ts';

setDefaultTimeout(60_000);

let fixture: Awaited<ReturnType<typeof workFixture>>;
beforeAll(async () => {
  fixture = await workFixture();
  await fixture.start();
});
afterAll(async () => {
  await fixture?.close();
});

async function enqueueReconciliation(fixture: Awaited<ReturnType<typeof workFixture>>, orderId: string) {
  const id = await fixture.schedule(orderId);
  await releaseCheckout(fixture.pool, id);
  return id;
}

test('a burst of reconciliations respects the physical attempt bound and creates one session per order', async () => {
  const orders = [];
  for (let index = 0; index < 200; index++) orders.push(await fixture.order());

  const lost = orders.slice(0, 100);
  for (const order of orders.slice(100)) {
    const session = await fixture.stripe.createCheckoutSession(fixture.request(order), `order:${order.id}`);
    await fixture.commands.recordCheckout(order.id, { session });
  }

  const keys = orders.map((order) => checkoutWorkKey(orderReconcileWorkflowId(order.id)));
  let maximumPending = 0;
  const monitor = (async () => {
    const deadline = Date.now() + 55_000;
    for (;;) {
      const { rows } = await fixture.pool.query<{
        lease_id: string | null;
        finished_at: Date | null;
        failure: string | null;
      }>('SELECT lease_id,finished_at,failure FROM commerce.checkout_work WHERE trigger_key=ANY($1::text[])', [keys]);
      maximumPending = Math.max(maximumPending, rows.filter((row) => row.lease_id !== null).length);
      if (rows.length === keys.length && rows.every((row) => row.finished_at !== null)) return rows;
      if (Date.now() > deadline) throw new Error('Timed out waiting for the reconciliation burst');
      await Bun.sleep(20);
    }
  })();

  await Promise.all(orders.map((order) => enqueueReconciliation(fixture, order.id)));
  const rows = await monitor;
  expect(rows).toHaveLength(200);
  expect(rows.every((row) => row.failure === null)).toBe(true);
  expect(maximumPending).toBeLessThanOrEqual(8);

  const route = routeOf(orders[0]!.id)!;
  const saved = await fixture.pool.query(
    'SELECT order_id, checkout_session_id FROM commerce.purchase_order WHERE route=$1 AND order_id=ANY($2::uuid[])',
    [route, orders.map((order) => order.id)],
  );
  expect(saved.rows).toHaveLength(200);
  expect(saved.rows.every((row) => row.checkout_session_id !== null)).toBe(true);
  expect(new Set(saved.rows.map((row) => row.checkout_session_id)).size).toBe(200);

  for (const order of lost) {
    const creates = fixture.transport.fake.requests.filter(
      (request) =>
        request.method === 'POST' &&
        request.path === '/v1/checkout/sessions' &&
        request.params.get('client_reference_id') === order.id,
    );
    expect(creates).toHaveLength(1);
    expect(
      [...fixture.transport.fake.sessions.values()].filter((session) => session.client_reference_id === order.id),
    ).toHaveLength(1);
  }
  expect(
    fixture.transport.fake.requests.filter(
      ({ path, params }) =>
        /^\/v1\/checkout\/sessions\/[^/]+$/.test(path) && (params.has('expand[0]') || params.has('expand[]')),
    ),
  ).toHaveLength(200);
});

test('reconciliation finishes after one sync and its delayed expiry turn repairs a missed webhook', async () => {
  const { order, session } = await fixture.checkout();
  const reconcileID = await enqueueReconciliation(fixture, order.id);
  await fixture.finish(reconcileID);

  expect(await checkoutJob(fixture.pool, reconcileID)).toMatchObject({ status: 'done' });
  const expiryID = `order:${order.id}:expiry`;
  const expiry = await checkoutJob(fixture.pool, expiryID);
  expect(expiry).toMatchObject({ status: 'scheduled', kind: 'expiry' });
  const stored = await fixture.pool.query(
    'SELECT checkout_expires_at::text AS expires_at FROM commerce.purchase_order WHERE route=$1 AND order_id=$2',
    [routeOf(order.id), order.id],
  );
  const expectedDelayUntil = Date.parse(stored.rows[0]!.expires_at) + 600_000;
  expect(expiry!.nextRun!.getTime()).toBe(expectedDelayUntil);
  const reads = () =>
    fixture.transport.fake.requests.filter(
      ({ path, params }) =>
        path === `/v1/checkout/sessions/${session.id}` && (params.has('expand[0]') || params.has('expand[]')),
    );
  expect(reads()).toHaveLength(1);

  fixture.transport.fake.expire(session.id);
  await releaseCheckout(fixture.pool, expiryID);
  await fixture.finish(expiryID);
  expect(await checkoutJob(fixture.pool, expiryID)).toMatchObject({ status: 'done' });
  expect(await fixture.state(order.id)).toMatchObject({ settlement: 'failed' });
  expect(await fixture.entitlements(order.id)).toHaveLength(0);
  expect(reads()).toHaveLength(2);
});

test('durable command steps recover after the buyer partition is briefly unavailable', async () => {
  const lost = await fixture.order();
  const paid = await fixture.checkout();
  fixture.transport.fake.pay(paid.session.id);
  const admin = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    options: '-c idle_in_transaction_session_timeout=30000',
  });
  const connection = await admin.connect();
  let lockHeld = false;
  try {
    const partition = partitionOf(routeOf(lost.id)!);
    await connection.query('BEGIN');
    await connection.query('SELECT partition_no FROM core.partition WHERE partition_no=$1 FOR UPDATE', [partition]);
    lockHeld = true;

    const reconcileID = await enqueueReconciliation(fixture, lost.id);
    const event = await fixture.deliver('checkout.session.completed', paid.session.id);
    await Bun.sleep(6_500);
    await connection.query('ROLLBACK');
    lockHeld = false;

    await Promise.all([fixture.finish(reconcileID), fixture.finish(event.id)]);
    expect(await checkoutJob(fixture.pool, reconcileID)).toMatchObject({ status: 'done' });
    expect(await checkoutJob(fixture.pool, event.id)).toMatchObject({ status: 'done' });
    const saved = await fixture.pool.query(
      'SELECT checkout_session_id FROM commerce.purchase_order WHERE route=$1 AND order_id=$2',
      [routeOf(lost.id), lost.id],
    );
    expect(saved.rows[0]!.checkout_session_id).not.toBeNull();
    expect(
      fixture.transport.fake.requests.filter(
        (request) =>
          request.method === 'POST' &&
          request.path === '/v1/checkout/sessions' &&
          request.params.get('client_reference_id') === lost.id,
      ),
    ).toHaveLength(1);
    expect(await fixture.entitlements(paid.order.id)).toHaveLength(1);
    expect(await fixture.events(paid.order.id, 'entitlement.granted')).toHaveLength(1);
  } finally {
    if (lockHeld) await connection.query('ROLLBACK');
    connection.release();
    await admin.end();
  }
});
