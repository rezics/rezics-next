import { checkoutJob, releaseCheckout } from './support/checkout-jobs.ts';
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { StripeUnavailableError } from '../../src/commerce/model.ts';
import { createCommerceWork } from '../../src/commerce/work.ts';
import { createCommerceWork as createEnqueue } from '../../src/commerce/enqueue.ts';
import { orderExpiryWorkflowId } from '../../src/commerce/work-contract.ts';
import { WORK_QUEUES } from '../../src/work/queues.ts';
import { encodeReceiptKey } from '../../src/command/receipt-key.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { routeOf, partitionOf } from '../../src/route/route.ts';
import { refreshUserFixture } from './support/refresh-user-fixture.ts';
import { until, workFixture } from './support/work-fixture.ts';

setDefaultTimeout(30_000);
let fixture: Awaited<ReturnType<typeof workFixture>>;
beforeAll(async () => {
  fixture = await workFixture();
  await fixture.start();
});
afterAll(async () => {
  await fixture?.close();
});

test('createCommerceWork returns the commerce module without altering the queue catalogue', () => {
  const module = createCommerceWork({
    stripe: fixture.stripe,
    checkout: {
      successUrl: 'https://example.test/success',
      cancelUrl: 'https://example.test/cancel',
    },
  });
  expect(module.name).toBe('commerce');
  expect(typeof module.register).toBe('function');
  expect(Object.keys(WORK_QUEUES)).toEqual([
    'governance',
    'effects',
    'locator-effects',
    'media',
    'workflows',
    'delivery',
    'import',
    'maintenance',
    'moderation-assessment',
  ]);
});

test('a verified paid event delivered twice runs one Session refresh and grants once in the buyer partition', async () => {
  const { order, session } = await fixture.checkout();
  fixture.transport.fake.pay(session.id);
  const event = await fixture.deliver('checkout.session.completed', session.id);
  await Promise.all([createEnqueue(fixture.pool).enqueueStripeEvent(event.ref), fixture.finish(event.id)]);
  expect(await checkoutJob(fixture.pool, event.id)).toMatchObject({
    kind: 'event',
    status: 'done',
    intent: null,
    orderId: null,
    payload: null,
    lane: null,
  });
  expect(await fixture.entitlements(order.id)).toMatchObject([
    { account_id: fixture.buyer, route: routeOf(order.id), revoked_at: null },
  ]);
  expect(await fixture.events(order.id, 'entitlement.granted')).toHaveLength(1);
  expect(await fixture.state(order.id)).toMatchObject({ settlement: 'paid' });
  const checkoutId = `checkout:${session.id}:${event.ref.eventId}`;
  const copies = await fixture.pool.query('SELECT 1 FROM dbos.workflow_status WHERE workflow_uuid=ANY($1::text[])', [
    [event.id, checkoutId],
  ]);
  expect(copies.rows).toEqual([]);
  const receiptKey = encodeReceiptKey(
    testReceiptKeys(),
    'commerce.checkout.apply',
    { kind: 'account', id: fixture.buyer },
    `wf:${checkoutId}:apply`,
  );
  const home = partitionOf(routeOf(order.id)!);
  const receipts = await fixture.pool.query(
    `SELECT partition_no FROM core.receipt WHERE partition_no=$1 AND principal_kind='account'
       AND principal_id=$2 AND command_kind='commerce.checkout.apply' AND idempotency_key=$3`,
    [home, fixture.buyer, receiptKey],
  );
  expect(receipts.rows).toEqual([{ partition_no: home }]);
  expect(Date.parse((await fixture.state(order.id)).observed_at)).toBeGreaterThan(Date.parse('2026-01-01'));
});

for (const outcome of ['success', 'failure'])
  test(`async ${outcome} never grants before payment`, async () => {
    const { order, session } = await fixture.checkout();
    fixture.transport.fake.pay(session.id, 'async');
    await fixture.finish((await fixture.deliver('checkout.session.completed', session.id)).id);
    expect(await fixture.entitlements(order.id)).toHaveLength(0);
    expect(await fixture.state(order.id)).toMatchObject({ settlement: 'pending' });
    if (outcome === 'success') fixture.transport.fake.succeedPayment(session.id);
    else fixture.transport.fake.failPayment(session.id);
    await fixture.finish(
      (
        await fixture.deliver(
          `checkout.session.async_payment_${outcome === 'success' ? 'succeeded' : 'failed'}`,
          session.id,
        )
      ).id,
    );
    expect(await fixture.state(order.id)).toMatchObject({ settlement: outcome === 'success' ? 'paid' : 'failed' });
    expect(await fixture.entitlements(order.id)).toHaveLength(outcome === 'success' ? 1 : 0);
  });

test('refund and dispute events look up their session and revoke and restore the same entitlement', async () => {
  const { order, session } = await fixture.checkout();
  fixture.transport.fake.pay(session.id);
  await fixture.finish((await fixture.deliver('checkout.session.completed', session.id)).id);
  const original = (await fixture.entitlements(order.id))[0]!;
  const refund = fixture.transport.fake.refund(session.id, { amount: 1200 });
  await fixture.finish((await fixture.deliver('refund.created', refund)).id);
  expect(await fixture.entitlements(order.id)).toMatchObject([
    { entitlement_id: original.entitlement_id, revoke_reason: 'refund', revoked_at: expect.any(Date) },
  ]);
  fixture.transport.fake.failRefund(refund);
  await fixture.finish((await fixture.deliver('refund.failed', refund)).id);
  expect(await fixture.entitlements(order.id)).toMatchObject([
    { entitlement_id: original.entitlement_id, revoked_at: null },
  ]);
  const dispute = fixture.transport.fake.dispute(session.id);
  await fixture.finish((await fixture.deliver('charge.dispute.created', dispute)).id);
  expect(await fixture.entitlements(order.id)).toMatchObject([
    { revoke_reason: 'dispute', revoked_at: expect.any(Date) },
  ]);
  fixture.transport.fake.updateDispute(dispute, 'won');
  await fixture.finish((await fixture.deliver('charge.dispute.closed', dispute)).id);
  expect(await fixture.entitlements(order.id)).toMatchObject([
    { entitlement_id: original.entitlement_id, revoked_at: null },
  ]);
  expect(await fixture.events(order.id, 'entitlement.granted')).toHaveLength(1);
  expect(await fixture.events(order.id, 'entitlement.restored')).toHaveLength(2);
});

test('a refund arriving before completed never grants, even when completed is delivered later', async () => {
  const { order, session } = await fixture.checkout();
  fixture.transport.fake.pay(session.id);
  const completed = await fixture.transport.fake.event('checkout.session.completed', session.id);
  const refund = fixture.transport.fake.refund(session.id, { amount: 1200 });
  await fixture.finish((await fixture.deliver('refund.created', refund)).id);
  expect(await fixture.entitlements(order.id)).toHaveLength(0);
  const { verifyStripeEvent, classifyStripeEvent } = await import('../../src/commerce/webhook.ts');
  const ref = classifyStripeEvent(
    await verifyStripeEvent(
      new TextEncoder().encode(completed.bytes),
      completed.signature,
      [fixture.transport.fake.webhookSecret],
      Date.now(),
    ),
  )!;
  await createEnqueue(fixture.pool).enqueueStripeEvent(ref);
  await fixture.finish(`stripe:${ref.eventId}`);
  expect(await fixture.entitlements(order.id)).toHaveLength(0);
  expect(await fixture.events(order.id, 'entitlement.granted')).toHaveLength(0);
});

test('serialized Session jobs converge when payment is followed by the final refunded state', async () => {
  const { order, session } = await fixture.checkout();
  fixture.transport.fake.pay(session.id);
  const delay = fixture.transport.delayRead();
  const first = await fixture.deliver('checkout.session.completed', session.id);
  let later: Awaited<ReturnType<typeof fixture.deliver>> | undefined;
  try {
    await delay.captured;
    const refund = fixture.transport.fake.refund(session.id, { amount: 1200 });
    later = await fixture.deliver('refund.created', refund);
    const trigger = later.id;
    const pending = await until(
      () => checkoutJob(fixture.pool, trigger),
      (job) => job?.status === 'waiting',
    );
    expect(pending?.lane).toBe((await checkoutJob(fixture.pool, first.id))?.lane);
    expect(await fixture.entitlements(order.id)).toHaveLength(0);
    delay.release();
    await fixture.finish(later.id);
  } finally {
    delay.release();
    await fixture.finish(first.id);
    if (later) await fixture.finish(later.id);
  }
  await fixture.finish(first.id);
  expect(await fixture.entitlements(order.id)).toHaveLength(0);
  expect(await fixture.events(order.id, 'entitlement.granted')).toHaveLength(0);
  expect(
    fixture.transport.fake.requests.filter(
      (request) =>
        request.path === `/v1/checkout/sessions/${session.id}` &&
        (request.params.has('expand[0]') || request.params.has('expand[]')),
    ),
  ).toHaveLength(2);
});

test('Stripe unavailability retries the provider attempt; a paid-order mismatch fails visibly without retrying it', async () => {
  const { order, session } = await fixture.checkout();
  fixture.transport.fake.pay(session.id);
  const before = fixture.transport.reads;
  const servedBefore = fixture.transport.fake.requests.filter(
    (r) => r.path === `/v1/checkout/sessions/${session.id}`,
  ).length;
  fixture.transport.failRead();
  await fixture.finish((await fixture.deliver('checkout.session.completed', session.id)).id);
  const served = fixture.transport.fake.requests.filter((r) => r.path === `/v1/checkout/sessions/${session.id}`);
  expect(fixture.transport.reads - before).toBe(served.length - servedBefore + 1);
  expect(served.filter((r) => r.params.has('expand[0]') || r.params.has('expand[]'))).toHaveLength(1);
  fixture.transport.fake.sessions.get(session.id)!.metadata = { order_id: 'another-order' };
  const mismatch = await fixture.deliver('checkout.session.completed', session.id);
  await expect(fixture.finish(mismatch.id)).rejects.toThrow();
  expect(await checkoutJob(fixture.pool, mismatch.id)).toMatchObject({
    status: 'failed',
    failure: 'mismatch',
    attempt: 0,
  });
  expect(await fixture.entitlements(order.id)).toHaveLength(1);
});

test('a worker killed after a full provider read recovers with a fresh read and grants exactly once', async () => {
  await fixture.stop();
  const native = await refreshUserFixture(fixture.transport.fake);
  try {
    await native.start();
    const { order, session } = await native.checkout();
    native.fake.pay(session);
    const event = await native.event('checkout.session.completed', session);
    const hold = await native.arm(event.child, 'read');
    await event.submit();
    const captured = await hold.captured();
    expect((await native.stop())?.pid).toBe(captured.pid);
    expect(await native.receipts(event.child)).toHaveLength(0);
    await releaseCheckout(native.pool, event.id);
    await native.start();
    await native.finish(event.id);
    expect(native.reads(event.child)).toHaveLength(2);
    const response = await native.request(`/v1/orders/${order.id}`);
    expect(response.status).toBe(200);
    expect((await response.json()).order).toMatchObject({ settlement: 'paid', entitlementId: expect.any(String) });
    const listed = await native.request('/v1/entitlements');
    expect(listed.status).toBe(200);
    expect(
      (await listed.json()).entitlements.filter((row: { orderId: string }) => row.orderId === order.id),
    ).toMatchObject([{ active: true }]);
    expect(await native.events(order.id, 'entitlement.granted')).toHaveLength(1);
    expect(await native.receipts(event.child)).toHaveLength(1);
  } finally {
    await native.close();
    await fixture.start();
  }
});

for (const lost of [false, true])
  test(`${lost ? 'lost' : 'abandoned'} checkout is reconciled by one delayed job and repairs a missed completed webhook`, async () => {
    const order = await fixture.order();
    if (lost) {
      fixture.transport.fake.nextCreateFault = 'lost';
      await expect(fixture.stripe.createCheckoutSession(fixture.request(order), `order:${order.id}`)).rejects.toThrow();
      await fixture.commands.recordCheckout(order.id, { kind: 'unknown' });
    }
    const id = await fixture.schedule(order.id);
    await fixture.schedule(order.id);
    const delayed = await checkoutJob(fixture.pool, id);
    expect(delayed).toMatchObject({ status: 'scheduled', kind: 'reconcile' });
    expect(delayed!.nextRun!.getTime() - Date.now()).toBeGreaterThan(890_000);
    expect(delayed!.nextRun!.getTime() - Date.now()).toBeLessThanOrEqual(900_000);
    await releaseCheckout(fixture.pool, id);
    await fixture.finish(id);
    const expiryID = orderExpiryWorkflowId(order.id);
    await until(
      () => checkoutJob(fixture.pool, expiryID),
      (workflow) => workflow?.status === 'scheduled',
    );
    const saved = (
      await fixture.pool.query(
        'SELECT checkout_session_id FROM commerce.purchase_order WHERE route=$1 AND order_id=$2',
        [routeOf(order.id), order.id],
      )
    ).rows[0]!.checkout_session_id;
    const creates = fixture.transport.fake.requests.filter(
      (request) => request.method === 'POST' && request.params.get('client_reference_id') === order.id,
    );
    expect(creates).toHaveLength(lost ? 2 : 1);
    expect(creates.every((request) => request.headers.get('idempotency-key') === `order:${order.id}`)).toBe(true);
    expect(
      [...fixture.transport.fake.sessions.values()].filter((session) => session.client_reference_id === order.id),
    ).toHaveLength(1);
    expect(await fixture.entitlements(order.id)).toHaveLength(0);
    fixture.transport.fake.pay(saved);
    await fixture.stop();
    await releaseCheckout(fixture.pool, expiryID);
    await fixture.start();
    await fixture.finish(expiryID);
    expect(await fixture.state(order.id)).toMatchObject({ settlement: 'paid' });
    expect(await fixture.entitlements(order.id)).toHaveLength(1);
    expect(
      fixture.transport.fake.requests.filter(
        (request) =>
          request.path === `/v1/checkout/sessions/${saved}` &&
          (request.params.has('expand[0]') || request.params.has('expand[]')),
      ),
    ).toHaveLength(2);
    await fixture.stop();
    await fixture.start();
  });

test('reconciliation sleeps durably through expiry and repairs a missed expired webhook', async () => {
  const { order, session } = await fixture.checkout();
  const id = await fixture.schedule(order.id);
  await releaseCheckout(fixture.pool, id);
  await fixture.finish(id);
  const expiryID = orderExpiryWorkflowId(order.id);
  await until(
    () => checkoutJob(fixture.pool, expiryID),
    (workflow) => workflow?.status === 'scheduled',
  );
  expect(await fixture.state(order.id)).toMatchObject({ settlement: 'pending' });
  fixture.transport.fake.expire(session.id);
  await fixture.stop();
  await releaseCheckout(fixture.pool, expiryID);
  await fixture.start();
  await fixture.finish(expiryID);
  expect(await fixture.state(order.id)).toMatchObject({ settlement: 'failed' });
  expect(await fixture.entitlements(order.id)).toHaveLength(0);
  expect(
    fixture.transport.fake.requests.filter(
      (request) =>
        request.path === `/v1/checkout/sessions/${session.id}` &&
        (request.params.has('expand[0]') || request.params.has('expand[]')),
    ),
  ).toHaveLength(2);
  await fixture.stop();
  await fixture.start();
});

test('a rejected reconciliation create marks the order failed; terminal orders finish without Stripe calls', async () => {
  const order = await fixture.order();
  fixture.transport.fake.nextCreateFault = 'rejected';
  const id = await fixture.schedule(order.id);
  await releaseCheckout(fixture.pool, id);
  await fixture.finish(id);
  expect(await fixture.state(order.id)).toMatchObject({ settlement: 'failed' });
  const paid = await fixture.checkout();
  fixture.transport.fake.pay(paid.session.id);
  await fixture.finish((await fixture.deliver('checkout.session.completed', paid.session.id)).id);
  const before = fixture.transport.fake.requests.length;
  for (const orderId of [order.id, paid.order.id]) {
    const terminal = await fixture.schedule(orderId);
    if ((await checkoutJob(fixture.pool, terminal))?.status === 'scheduled')
      await releaseCheckout(fixture.pool, terminal);
    await fixture.finish(terminal);
  }
  expect(fixture.transport.fake.requests).toHaveLength(before);
});

test('a session outside commerce and a PaymentIntent without a session write nothing', async () => {
  const order = await fixture.order();
  const session = await fixture.stripe.createCheckoutSession(
    { ...fixture.request(order), orderId: 'not-ours' },
    'order:not-ours',
  );
  fixture.transport.fake.pay(session.id);
  const before = await fixture.pool.query(
    'SELECT (SELECT count(*) FROM core.outbox) AS events, (SELECT count(*) FROM core.receipt) AS receipts',
  );
  await fixture.finish((await fixture.deliver('checkout.session.completed', session.id)).id);
  const id = 'stripe:evt_unrelated';
  await createEnqueue(fixture.pool).enqueueStripeEvent({
    eventId: 'evt_unrelated',
    type: 'refund.created',
    created: 0,
    livemode: false,
    sessionId: null,
    paymentIntentId: 'pi_missing',
  });
  await fixture.finish(id);
  expect(
    (
      await fixture.pool.query(
        'SELECT (SELECT count(*) FROM core.outbox) AS events, (SELECT count(*) FROM core.receipt) AS receipts',
      )
    ).rows,
  ).toEqual(before.rows);
  expect(await checkoutJob(fixture.pool, id)).toMatchObject({ status: 'done', lane: null, payload: null });
});

test('lost HTTP creation recovers through a restarted durable worker with the identical Session request', async () => {
  const key = Bun.randomUUIDv7();
  fixture.transport.fake.nextCreateFault = 'lost';
  await expect(fixture.checkoutRequest(key)).rejects.toBeInstanceOf(StripeUnavailableError);
  const order = await fixture.orderForRequest(key);
  const first = fixture.transport.fake.requests.find((r) => r.params.get('client_reference_id') === order.id)!;
  const session = [...fixture.transport.fake.sessions.values()].find((s) => s.client_reference_id === order.id)!;
  await fixture.stop();
  try {
    await fixture.start(0, { successUrl: 'https://changed.test/success', cancelUrl: 'https://changed.test/cancel' });
    const id = await fixture.schedule(order.id);
    await releaseCheckout(fixture.pool, id);
    await fixture.finish(id);
    const calls = fixture.transport.fake.requests.filter((r) => r.params.get('client_reference_id') === order.id);
    expect(calls).toHaveLength(2);
    expect(calls.map((r) => r.rawParams)).toEqual([first.rawParams, first.rawParams]);
    expect(calls.every((r) => r.headers.get('idempotency-key') === `order:${order.id}`)).toBe(true);
    expect((await fixture.commands.readOrderForAccount(fixture.buyer, order.id))?.checkoutSessionId).toBe(session.id);
    expect(
      [...fixture.transport.fake.sessions.values()].filter((s) => s.client_reference_id === order.id),
    ).toHaveLength(1);
  } finally {
    await fixture.stop();
    await fixture.start();
  }
});

test('Expired uncertain intent makes no new provider create and remains unknown rather than proving no prior Session', async () => {
  const key = Bun.randomUUIDv7();
  fixture.transport.fake.nextCreateFault = 'lost';
  await expect(fixture.checkoutRequest(key)).rejects.toBeInstanceOf(StripeUnavailableError);
  const order = await fixture.orderForRequest(key);
  const first = fixture.transport.fake.requests.find((r) => r.params.get('client_reference_id') === order.id)!;
  const attempt = (
    await fixture.pool.query('SELECT * FROM commerce.checkout_creation_attempt WHERE route=$1 AND order_id=$2', [
      routeOf(order.id),
      order.id,
    ])
  ).rows;
  await fixture.stop();
  try {
    await fixture.start(25 * 60 * 60 * 1000);
    const id = await fixture.schedule(order.id);
    await releaseCheckout(fixture.pool, id);
    await expect(fixture.finish(id)).rejects.toThrow();
    expect((await checkoutJob(fixture.pool, id))?.status).toBe('failed');
    expect(await fixture.state(order.id)).toMatchObject({ settlement: 'unknown' });
    const calls = fixture.transport.fake.requests.filter((r) => r.params.get('client_reference_id') === order.id);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.rawParams).toBe(first.rawParams);
    expect(
      [...fixture.transport.fake.sessions.values()].filter((s) => s.client_reference_id === order.id),
    ).toHaveLength(1);
    expect(
      (
        await fixture.pool.query('SELECT * FROM commerce.checkout_creation_attempt WHERE route=$1 AND order_id=$2', [
          routeOf(order.id),
          order.id,
        ])
      ).rows,
    ).toEqual(attempt);
    expect(await fixture.entitlements(order.id)).toHaveLength(0);
  } finally {
    await fixture.stop();
    await fixture.start();
  }
});

test('a never-started order outside captured creation validity fails without renewing terms', async () => {
  const order = await fixture.order();
  await fixture.stop();
  try {
    await fixture.start(31 * 60 * 1000);
    const id = await fixture.schedule(order.id);
    await releaseCheckout(fixture.pool, id);
    await fixture.finish(id);
    expect(await fixture.state(order.id)).toMatchObject({ settlement: 'failed' });
    expect(
      fixture.transport.fake.requests.filter((r) => r.params.get('client_reference_id') === order.id),
    ).toHaveLength(0);
    expect(
      (
        await fixture.pool.query('SELECT * FROM commerce.checkout_creation_attempt WHERE route=$1 AND order_id=$2', [
          routeOf(order.id),
          order.id,
        ])
      ).rows,
    ).toHaveLength(0);
  } finally {
    await fixture.stop();
    await fixture.start();
  }
});
