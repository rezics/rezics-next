import { refreshCheckout } from './support/checkout-refresh.ts';
import { expect, test } from 'bun:test';
import Stripe from 'stripe';
import { stripeEventWorkflowId } from '../../src/commerce/work-contract.ts';
import type { Order } from '../../src/commerce/model.ts';
import { stripeWebhookRoutes } from '../../src/commerce/webhook-routes.ts';
import { createApp } from '../../src/http/app.ts';
import { declareKernelWriteRates } from '../../src/http/write-rate-routes.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { createWorkClient } from '../../src/work/client.ts';
import { checkGrowth, type GrowthDatabase, type GrowthReport } from '../support/growth.ts';
import { nativeAnchorFixture, type NativeAnchorFixture } from './support/checkout-anchor.ts';
import { paymentGrowthJobs } from './support/payment-growth-workflows.ts';
import { observeProviderBytes, type ProviderByteObserver } from './support/provider-byte-observation.ts';

const scales = [1, 8, 64] as const;
const axes = ['unrelated orders', 'provider events', 'receipts', 'checkout job history'] as const;
type GrowthAxis = (typeof axes)[number];
type Operation = (db: GrowthDatabase, scale: number, repetition: number) => Promise<unknown>;

async function growUnrelatedOrders(db: GrowthDatabase, anchor: Order, from: number, to: number) {
  if (from === to) return;
  const route = routeOf(anchor.id);
  if (route === null) throw new Error('Growth anchor order has no route');
  const createdAt = new Date().toISOString();
  const rows = Array.from({ length: to - from }, () => ({
    route,
    order_id: newId(route),
    buyer_account_id: anchor.buyerAccountId,
    offer_id: anchor.offerId,
    offer_revision: anchor.offerRevision,
    creator_account_id: anchor.creatorAccountId,
    title: anchor.title,
    currency: anchor.currency,
    unit_amount_minor: anchor.unitAmountMinor,
    tax_code: anchor.taxCode,
    royalty_basis_points: anchor.royaltyBasisPoints,
    settlement: 'pending',
    checkout_session_id: null,
    checkout_url: null,
    checkout_expires_at: null,
    payment_intent_id: null,
    observed_at: null,
    created_at: createdAt,
    updated_at: createdAt,
    revision: 1,
    transaction_id: crypto.randomUUID(),
    amount_tax_minor: null,
    target_subject_id: anchor.targetSubjectId,
  }));
  await db.admin.query(
    `INSERT INTO commerce.purchase_order (
       route, order_id, buyer_account_id, offer_id, offer_revision, creator_account_id, title,
       currency, unit_amount_minor, tax_code, royalty_basis_points, settlement, checkout_session_id,
       checkout_url, checkout_expires_at, payment_intent_id, observed_at, created_at, updated_at,
       revision, transaction_id, amount_tax_minor, target_subject_id
     )
     SELECT route, order_id, buyer_account_id, offer_id, offer_revision, creator_account_id, title,
       currency, unit_amount_minor, tax_code, royalty_basis_points, settlement, checkout_session_id,
       checkout_url, checkout_expires_at, payment_intent_id, observed_at, created_at, updated_at,
       revision, transaction_id, amount_tax_minor, target_subject_id
     FROM jsonb_to_recordset($1::jsonb) AS x(
       route int, order_id uuid, buyer_account_id uuid, offer_id uuid, offer_revision int,
       creator_account_id uuid, title text, currency text, unit_amount_minor bigint, tax_code text,
       royalty_basis_points int, settlement text, checkout_session_id text, checkout_url text,
       checkout_expires_at timestamptz, payment_intent_id text, observed_at timestamptz,
       created_at timestamptz, updated_at timestamptz, revision int, transaction_id uuid,
       amount_tax_minor bigint, target_subject_id uuid
     )`,
    [JSON.stringify(rows)],
  );
}

async function growReceipts(db: GrowthDatabase, prefix: string, principalId: string, from: number, to: number) {
  if (from === to) return;
  const rows = Array.from({ length: to - from }, (_, offset) => ({
    idempotency_key: `payment-path-growth:${prefix}:${from + offset}`,
    transaction_id: crypto.randomUUID(),
    position: from + offset + 1,
  }));
  const route = routeOf(principalId);
  if (route === null) throw new Error('Receipt principal has no route');
  await db.admin.query(
    `INSERT INTO core.receipt (
       partition_no, principal_kind, principal_id, command_kind, idempotency_key,
       request_digest, epoch, position, transaction_id, response
     )
     SELECT $2, 'account', $3, 'commerce.paymentPathGrowth', idempotency_key,
       decode(repeat('00', 32), 'hex'), 1, position, transaction_id, '{}'::jsonb
     FROM jsonb_to_recordset($1::jsonb) AS x(idempotency_key text, transaction_id uuid, position bigint)`,
    [JSON.stringify(rows), route >>> 4, principalId],
  );
}

async function growAxis(
  db: GrowthDatabase,
  anchor: Order,
  axis: GrowthAxis,
  prefix: string,
  principalId: string,
  from: number,
  to: number,
) {
  if (axis === 'unrelated orders') return growUnrelatedOrders(db, anchor, from, to);
  if (axis === 'receipts') return growReceipts(db, prefix, principalId, from, to);
  throw new Error(`Growth axis ${axis} requires the checkout job seeder`);
}

async function checkAxis(
  fixture: NativeAnchorFixture,
  provider: ProviderByteObserver,
  anchor: Order,
  axis: GrowthAxis,
  operationName: string,
  principalId: string,
  operation: Operation,
  jobs: ReturnType<typeof paymentGrowthJobs>,
  historySessionId: string,
  finishDelivery?: () => Promise<void>,
): Promise<GrowthReport> {
  const prefix = `${operationName.replaceAll(' ', '-')}-${axis.replaceAll(' ', '-')}-${Bun.randomUUIDv7().replaceAll('-', '')}`;
  const expectsProvider = operationName === 'order reconciliation' || operationName === 'payment settlement';
  const observations: unknown[] = [];
  const observe = async (db: GrowthDatabase, scale: number, repetition: number, phase: string) => {
    const measured = await provider.run(
      { operationId: `${prefix}:${repetition}`, scale, repetition },
      expectsProvider,
      () => operation(db, scale, repetition),
    );
    const { observation } = measured;
    observations.push({
      phase,
      ...observation,
      triggerId: operationName === 'order reconciliation' ? measured.value : undefined,
    });
    expect(observation.status).toBe(expectsProvider ? 'measured' : 'no-provider-calls');
    if (expectsProvider) {
      expect(observation.totals!.providerSends).toBeGreaterThan(0);
      expect(observation.totals!.providerRequestBytes).toBeGreaterThan(0);
      expect(observation.totals!.providerResponseBytes).toBeGreaterThan(0);
    } else expect(observation.totals).toBeNull();
    return measured;
  };
  const grow = async (db: GrowthDatabase, scale: number, previous: number) => {
    await finishDelivery?.();
    if (axis === 'provider events') return jobs.providerEvents(historySessionId, previous, scale);
    if (axis === 'checkout job history') return jobs.unrelatedHistory(anchor.id, previous, scale);
    await growAxis(db, anchor, axis, prefix, principalId, previous, scale);
  };
  const report = await checkGrowth(fixture.db, {
    name: `Commerce ${operationName} / unrelated ${axis}`,
    scales,
    bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
    grow,
    // The existing counted series compares retained repetitions, alongside unchanged native counters.
    ...(expectsProvider
      ? {
          counted: {
            read: (value: unknown) => (value as Awaited<ReturnType<typeof observe>>).observation.totals!,
            bounds: {
              providerSends: 'constant' as const,
              providerRequestBytes: 'constant' as const,
              providerResponseBytes: 'constant' as const,
            },
          },
        }
      : {}),
    operation: (db, scale, repetition) => observe(db, scale, repetition, 'measurement candidate'),
    ...(finishDelivery && { prepare: finishDelivery }),
    warmup: (db, scale, repetition) => observe(db, scale, repetition, 'warmup'),
  });
  await finishDelivery?.();
  await jobs.assertNoSdkHistory();
  expect(report.samples.map(({ scale }) => scale)).toEqual([...scales]);
  expect(report.samples.every(({ cost }) => cost.rows > 0 && cost.statements > 0)).toBe(true);
  console.log(JSON.stringify({ axis, operationName, providerObservations: observations, report }));
  return report;
}

test('signed webhook, reconciliation, settlement and offer revision stay bounded across unrelated commerce history', async () => {
  const fixture = await nativeAnchorFixture();
  const db = fixture.db;
  // Install the SDK tables for the no-history assertion without launching an executor.
  const client = await createWorkClient(db.url, db.pool);
  const provider = observeProviderBytes(`http://127.0.0.1:${fixture.fake.port}`);
  try {
    const anchor = await fixture.checkout(true, false);
    fixture.fake.pay(anchor.checkoutSessionId!);
    const snapshot = await fixture.stripe.readCheckout(anchor.checkoutSessionId!);
    const buyerId = fixture.buyer.actor.accountId;
    const sellerId = fixture.seller.actor.accountId;
    // Unrelated events still require an authentic native Session binding.
    const historySessionId = (await fixture.checkout(true, false)).checkoutSessionId!;
    const jobs = paymentGrowthJobs(fixture, fixture.fake.port);
    const { enqueue } = jobs;

    let reconcileSequence = 0;
    const reconcile: Operation = async () => {
      const id = await enqueue.enqueueKnownOrderRepair(anchor.id, `payment-path-${reconcileSequence++}`);
      await jobs.finish('repair', [id]);
      return id;
    };
    for (const axis of axes)
      await checkAxis(
        fixture,
        provider,
        anchor,
        axis,
        'order reconciliation',
        buyerId,
        reconcile,
        jobs,
        historySessionId,
      );

    let settlementSequence = 0;
    const settle: Operation = async () =>
      refreshCheckout(fixture.commands, anchor, jobs.stripe, `payment-path-settlement-${settlementSequence++}`);
    for (const axis of axes)
      await checkAxis(fixture, provider, anchor, axis, 'payment settlement', buyerId, settle, jobs, historySessionId);

    let revisionSequence = 0;
    for (const axis of axes) {
      const seller = await fixture.f.access.authenticate(fixture.seller.bearer, {
        pool: db.pool,
        deadline: Date.now() + 300_000,
      });
      const reviseOffer: Operation = async () =>
        fixture.commands.reviseOffer(
          seller,
          fixture.offer.id,
          { unitAmountMinor: 1300 },
          `payment-path-offer-revision-${revisionSequence++}`,
        );
      await checkAxis(
        fixture,
        provider,
        anchor,
        axis,
        'offer price revision',
        sellerId,
        reviseOffer,
        jobs,
        historySessionId,
      );
    }

    const secret = 'whsec_payment_path_growth';
    const timestamp = Math.floor(Date.now() / 1000);
    const stripe = new Stripe('sk_test_payment_path_growth');
    const app = createApp({
      pool: db.pool,
      writeRate: {
        async spend() {
          return { allowed: true as const };
        },
      },
    });
    const webhook = stripeWebhookRoutes(app, {
      secrets: [secret],
      work: enqueue,
      clock: () => timestamp * 1000,
    });
    declareKernelWriteRates(webhook);
    // Measure admission with a fresh signed ID. Complete its real refresh outside
    // the capture before the next sample or unrelated history population.
    let pending: string | undefined;
    const finishDelivery = async () => {
      if (!pending) return;
      await jobs.finish('event', [pending]);
      pending = undefined;
    };
    const deliver = async () => {
      const eventId = `evt_delivery${Bun.randomUUIDv7().replaceAll('-', '')}`;
      const payload = JSON.stringify({
        id: eventId,
        object: 'event',
        api_version: '2026-10-01',
        created: timestamp,
        livemode: false,
        pending_webhooks: 1,
        request: { id: null, idempotency_key: null },
        type: 'checkout.session.completed',
        data: {
          object: {
            id: anchor.checkoutSessionId,
            object: 'checkout.session',
            payment_intent: snapshot.paymentIntentId,
            client_reference_id: anchor.id,
            mode: 'payment',
            status: 'complete',
            payment_status: 'paid',
            metadata: {},
          },
        },
      });
      const signature = await stripe.webhooks.generateTestHeaderStringAsync({
        payload,
        secret,
        timestamp,
        cryptoProvider: Stripe.createSubtleCryptoProvider(),
      });
      const response = await webhook.handle(
        new Request('http://kernel.test/v1/webhooks/stripe', {
          method: 'POST',
          body: payload,
          headers: { 'content-type': 'application/json', 'stripe-signature': signature },
        }),
      );
      expect(response.status).toBe(200);
      expect(JSON.parse(await response.text())).toEqual({ received: true });
      pending = stripeEventWorkflowId(eventId);
      return response.status;
    };
    for (const axis of axes)
      await checkAxis(
        fixture,
        provider,
        anchor,
        axis,
        'signed webhook ingest',
        buyerId,
        deliver,
        jobs,
        historySessionId,
        finishDelivery,
      );
  } finally {
    await client.close();
    provider.close();
    await fixture.close();
  }
}, 600_000);
