import { checkoutJob, releaseCheckout } from './support/checkout-jobs.ts';
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { routeOf, partitionOf } from '../../src/route/route.ts';
import { enqueueCheckout } from '../../src/commerce/enqueue.ts';
import { orderExpiryWorkflowId, orderReconcileWorkflowId } from '../../src/commerce/work-contract.ts';
import { refreshUserFixture } from './support/refresh-user-fixture.ts';
import { until } from './support/work-fixture.ts';

setDefaultTimeout(30_000);
let f: Awaited<ReturnType<typeof refreshUserFixture>>;
beforeAll(async () => {
  f = await refreshUserFixture();
  await f.start();
});
afterAll(async () => {
  await f?.close();
});

async function view(orderId: string, active: boolean) {
  const order = await f.request(`/v1/orders/${orderId}`);
  expect(order.status).toBe(200);
  const body = (await order.json()).order;
  expect(body.settlement).toBe('paid');
  const listed = await f.request('/v1/entitlements');
  expect(listed.status).toBe(200);
  const entitlement = (await listed.json()).entitlements.find((row: { orderId: string }) => row.orderId === orderId);
  expect(entitlement).toMatchObject({ orderId, active });
  expect(body.entitlementId).toBe(entitlement.id);
  const response = await f.request(`/v1/entitlements/${entitlement.id}`);
  expect(response.status).toBe(200);
  expect((await response.json()).entitlement).toEqual(entitlement);
  return entitlement;
}
async function paid() {
  const checkout = await f.checkout();
  f.fake.pay(checkout.session);
  const event = await f.event('checkout.session.completed', checkout.session);
  await event.submit();
  await f.finish(event.id);
  const entitlement = await view(checkout.order.id, true);
  expect(await f.events(checkout.order.id, 'entitlement.granted')).toHaveLength(1);
  return { ...checkout, event, entitlement };
}

test('same-Session refreshes serialize while another Session progresses and distinct triggers survive', async () => {
  const first = await f.checkout(),
    other = await f.checkout();
  f.fake.pay(first.session);
  f.fake.pay(other.session);
  const a = await f.event('checkout.session.completed', first.session);
  const hold = await f.arm(a.child, 'read');
  await a.submit();
  await hold.captured();
  try {
    const b = await f.event('checkout.session.completed', first.session);
    await b.submit();
    const independent = await f.event('checkout.session.completed', other.session);
    await independent.submit();
    await f.finish(independent.id);
    const aRow = await checkoutJob(f.pool, a.id);
    const bRow = await until(
      () => checkoutJob(f.pool, b.id),
      (job) => job?.status === 'waiting',
    );
    expect(aRow).toMatchObject({ status: 'leased', payload: null, intent: a.id });
    expect(aRow?.lane).toMatch(/^[a-f0-9]{64}$/);
    expect(bRow).toMatchObject({ status: 'waiting', lane: aRow!.lane });
    expect(a.child).not.toBe(b.child);
    expect(f.reads(b.child)).toHaveLength(0);
    expect(await checkoutJob(f.pool, independent.id)).toMatchObject({
      status: 'done',
      orderId: null,
      intent: null,
      payload: null,
      lane: null,
    });
    await view(other.order.id, true);
    hold.release();
    await f.finish(a.id);
    await f.finish(b.id);
    expect(f.reads(a.child)).toHaveLength(1);
    expect(f.reads(b.child)).toHaveLength(1);
    await view(first.order.id, true);
    expect(await f.events(first.order.id, 'entitlement.granted')).toHaveLength(1);
  } finally {
    hold.release();
  }
});

test('order reconciliation and expiry revalidate the same Session in separate bounded turns', async () => {
  const { order, session } = await f.checkout();
  const reconcile = orderReconcileWorkflowId(order.id);
  await enqueueCheckout(f.pool, reconcile, { kind: 'reconcile', orderId: order.id });
  await releaseCheckout(f.pool, reconcile);
  await f.finish(reconcile);
  const expiry = orderExpiryWorkflowId(order.id);
  expect(f.reads(`${reconcile}:initial`)).toMatchObject([{ session }]);
  expect(await checkoutJob(f.pool, expiry)).toMatchObject({ status: 'scheduled', lane: null });
  f.fake.expire(session);
  await releaseCheckout(f.pool, expiry);
  await f.finish(expiry);
  expect(f.reads(expiry)).toMatchObject([{ session }]);
  expect(await f.state(order.id)).toMatchObject({ settlement: 'failed' });
});

for (const truth of ['pending full refund without balance', 'dispute without withdrawal'] as const) {
  test(`live obsolete ${truth} A loses native authority after lease recovery records current paid metadata`, async () => {
    const { order, session, entitlement } = await paid();
    const before = await f.state(order.id);
    const transactions = await f.transactions(order.id);
    const pending = truth.startsWith('pending') ? f.pendingRefund(session) : undefined;
    const dispute = pending ? undefined : f.fake.dispute(session, { withdraw: false });
    const a = await f.event('checkout.session.completed', session);
    const hold = await f.arm(a.child, 'read');
    await a.submit();
    await hold.captured();
    try {
      const captured = f.reads(a.child)[0]!;
      expect(captured.transactions).toHaveLength(1); // Charge only: the entire real multi-GET read returned.
      expect(captured.observedAt).toBe(f.instant);
      if (pending) expect(captured.refunds).toMatchObject([{ status: 'pending', amountMinor: 1200 }]);
      else expect(captured.disputes).toMatchObject([{ status: 'needs_response' }]);
      if (pending) pending.cancel();
      else f.fake.updateDispute(dispute!, 'won');
      await releaseCheckout(f.pool, a.id);
      await f.finish(a.id);
      const admitted = await f.state(order.id);
      const currentReceipts = await f.receipts(a.child);
      expect(currentReceipts).toHaveLength(1);
      expect(f.reads(a.child)[1]?.observedAt).toBe(captured.observedAt);
      const after = f.notices.length;
      hold.release();
      await hold.released();
      await f.notice((n) => n.kind === 'checkpoint' && n.workflow === a.child, after);
      expect(await view(order.id, true)).toEqual(entitlement);
      expect(await f.events(order.id, 'entitlement.revoked')).toHaveLength(0);
      expect(await f.transactions(order.id)).toEqual(transactions);
      expect(await f.receipts(a.child)).toEqual(currentReceipts);
      expect((await f.state(order.id)).revision).toBe(admitted.revision);
      expect(admitted.revision).toBe(before.revision + 3);
      expect(await f.ownReceiptEvents(order.id, admitted.revision - 1)).toEqual([
        { command_kind: 'commerce.checkout.refresh', idempotency_key: expect.any(String) },
      ]);
      expect(await f.ownReceiptEvents(order.id, admitted.revision)).toEqual([
        { command_kind: 'commerce.checkout.apply', idempotency_key: currentReceipts[0]!.idempotency_key },
      ]);
    } finally {
      hold.release();
    }
  });
}

test('redelivery of completed A cannot rearm it or claim over held B', async () => {
  const { order, session, event: a } = await paid();
  const aReceipts = await f.receipts(a.child);
  expect(aReceipts).toMatchObject([{ principal_id: f.buyer, partition_no: partitionOf(routeOf(order.id)!) }]);
  f.fake.refund(session, { amount: 1200 });
  const b = await f.event('checkout.session.completed', session);
  const hold = await f.arm(b.child, 'read');
  await b.submit();
  await hold.captured();
  try {
    const revision = (await f.state(order.id)).revision;
    const aReads = f.reads(a.child).length;
    await a.submit();
    expect(await checkoutJob(f.pool, a.id)).toMatchObject({ status: 'done', intent: null, orderId: null });
    expect((await f.state(order.id)).revision).toBe(revision);
    expect(f.reads(a.child)).toHaveLength(aReads);
    expect(await f.receipts(a.child)).toEqual(aReceipts);
    expect(await f.events(order.id, 'entitlement.granted')).toHaveLength(1);
    expect(await f.events(order.id, 'entitlement.revoked')).toHaveLength(0);
    hold.release();
    await f.finish(b.id);
    await view(order.id, false);
    expect(await f.events(order.id, 'entitlement.revoked')).toHaveLength(1);
    expect(await f.receipts(b.child)).toHaveLength(1);
    expect((await f.state(order.id)).revision).toBeGreaterThan(revision);
  } finally {
    hold.release();
  }
});

test('physical worker death after complete provider read forces fresh refund reversal truth and one native application', async () => {
  const { order, session, entitlement } = await paid();
  const refund = f.fake.refund(session, { amount: 1200 });
  const a = await f.event('checkout.session.completed', session);
  // Inside the real apply transaction: old split implementations have already memoized their provider
  // bytes here; a combined implementation has not checkpointed an admission/read prefix.
  const hold = await f.arm(a.child, 'order-lock');
  await a.submit();
  const captured = await hold.captured();
  const previous = await f.state(order.id);
  expect(f.reads(a.child)[0]?.refunds).toMatchObject([{ status: 'succeeded' }]);
  expect(await f.receipts(a.child)).toHaveLength(0);
  const death = await f.stop();
  expect(death).toMatchObject({ pid: captured.pid, signal: 'SIGKILL' });
  f.fake.failRefund(refund);
  await releaseCheckout(f.pool, a.id);
  const restart = await f.start();
  expect(restart.pid).not.toBe(captured.pid);
  await f.finish(a.id);
  expect(f.reads(a.child)).toHaveLength(2);
  expect(f.reads(a.child)[1]?.refunds).toMatchObject([{ status: 'failed' }]);
  expect((await f.state(order.id)).revision).toBeGreaterThan(previous.revision);
  expect(await view(order.id, true)).toEqual(entitlement);
  expect(await f.events(order.id, 'entitlement.granted')).toHaveLength(1);
  expect(await f.events(order.id, 'entitlement.revoked')).toHaveLength(0);
  expect(await f.receipts(a.child)).toHaveLength(1);
  expect(await f.transactions(order.id)).toHaveLength(3);
});

test('lease interruption after actual native commit replays stable completion without another claim or provider read', async () => {
  const { order, session } = await f.checkout();
  f.fake.pay(session);
  const a = await f.event('checkout.session.completed', session);
  const hold = await f.arm(a.child, 'commit');
  await a.submit();
  const committed = await hold.captured();
  const receipt = await f.receipts(a.child);
  expect(receipt).toHaveLength(1); // Independent connection sees the committed envelope before SIGKILL.
  await view(order.id, true);
  const revision = (await f.state(order.id)).revision;
  expect((await checkoutJob(f.pool, a.id))?.status).toBe('leased');
  const death = await f.stop();
  expect(death).toMatchObject({ pid: committed.pid, signal: 'SIGKILL' });
  await releaseCheckout(f.pool, a.id);
  const restart = await f.start();
  expect(restart.pid).not.toBe(committed.pid);
  await f.finish(a.id);
  expect(f.reads(a.child)).toHaveLength(1);
  expect((await f.state(order.id)).revision).toBe(revision);
  expect(await f.receipts(a.child)).toEqual(receipt);
  expect(await f.events(order.id, 'entitlement.granted')).toHaveLength(1);
  expect(await f.transactions(order.id)).toHaveLength(1);
  await view(order.id, true);
});

test('native SQL serialization retry retains admitted revision with old bytes while fresh physical retry claims and rereads', async () => {
  const { order, session, entitlement } = await paid();
  const pending = f.pendingRefund(session);
  const a = await f.event('checkout.session.completed', session);
  const lock = await f.arm(a.child, 'order-lock');
  await a.submit();
  await lock.captured();
  const aSnapshot = f.reads(a.child)[0]!;
  const admittedA = (await f.state(order.id)).revision;
  const after = f.notices.length;
  try {
    pending.cancel();
    const holdB = await f.arm(a.child, 'read');
    await releaseCheckout(f.pool, a.id);
    await holdB.captured();
    try {
      expect(f.reads(a.child)[1]?.observedAt).toBe(aSnapshot.observedAt);
      const admittedB = (await f.state(order.id)).revision;
      expect(admittedB).toBeGreaterThan(admittedA);
      lock.release();
      await lock.released();
      // Real PostgreSQL 40001, not a thrown test exception or a timeout taken as proof of a retry.
      await f.notice((n) => n.kind === 'serialization' && n.workflow === a.child, after);
      await f.notice((n) => n.kind === 'checkpoint' && n.workflow === a.child, after);
      expect(f.reads(a.child)).toHaveLength(2);
      expect(await f.receipts(a.child)).toHaveLength(0);
      expect(await f.events(order.id, 'entitlement.revoked')).toHaveLength(0);
      expect((await f.state(order.id)).revision).toBe(admittedB);
      expect(await view(order.id, true)).toEqual(entitlement);
    } finally {
      holdB.release();
    }
    await f.finish(a.id);
    f.fake.refund(session, { amount: 1200 });
    const previous = (await f.state(order.id)).revision;
    const current = await f.event('checkout.session.completed', session);
    await current.submit();
    await f.finish(current.id);
    expect(f.reads(current.child)).toHaveLength(1);
    expect((await f.state(order.id)).revision).toBeGreaterThan(previous);
    expect(await f.receipts(a.child)).toHaveLength(1);
    expect(await f.events(order.id, 'entitlement.revoked')).toHaveLength(1);
    await view(order.id, false);
  } finally {
    lock.release();
  }
});

test('new paid refund dispute and legitimate later restore remain usable with identical provider and kernel clocks', async () => {
  const { order, session, entitlement } = await paid();
  const pending = f.pendingRefund(session);
  const refunded = await f.event('checkout.session.completed', session);
  await refunded.submit();
  await f.finish(refunded.id);
  await view(order.id, false);
  pending.cancel();
  const restore = await f.event('checkout.session.completed', session);
  await restore.submit();
  await f.finish(restore.id);
  await view(order.id, true);
  const dispute = f.fake.dispute(session, { withdraw: false });
  const disputed = await f.event('checkout.session.completed', session);
  await disputed.submit();
  await f.finish(disputed.id);
  await view(order.id, false);
  f.fake.updateDispute(dispute, 'won');
  const won = await f.event('checkout.session.completed', session);
  await won.submit();
  await f.finish(won.id);
  const final = await view(order.id, true);
  expect(final.id).toBe(entitlement.id);
  expect(await f.events(order.id, 'entitlement.granted')).toHaveLength(1);
  expect(await f.events(order.id, 'entitlement.revoked')).toHaveLength(2);
  expect(await f.events(order.id, 'entitlement.restored')).toHaveLength(2);
  for (const event of [refunded, restore, disputed, won]) expect(f.reads(event.child)[0]?.observedAt).toBe(f.instant);
  // Provider/kernel fixture clocks are one value. Order authority comes from native revisions, never time.
  expect((await f.state(order.id)).revision).toBeGreaterThan(order.revision);
});
