import { expect, test } from 'bun:test';
import type { PoolClient } from 'pg';
import { newId, routeOf } from '../../src/route/route.ts';
import { createWorkClient } from '../../src/work/client.ts';
import { checkGrowth } from '../support/growth.ts';
import { nativeAnchorFixture } from './support/checkout-anchor.ts';
import { paymentGrowthJobs } from './support/payment-growth-workflows.ts';

test('paid refresh stays anchored as unrelated order, provider and checkout job histories grow separately', async () => {
  const f = await nativeAnchorFixture();
  const db = f.db;
  // Install the SDK tables for the no-history assertion without launching an executor.
  const client = await createWorkClient(db.url, db.pool);
  let nativeClients = 0,
    maximumNativeClients = 0,
    retries = 0,
    attempts = 0;
  const instruments = new WeakSet<PoolClient>();
  db.pool.on('acquire', (connection) => {
    if (instruments.has(connection)) return;
    instruments.add(connection);
    const query = connection.query.bind(connection);
    let native = false;
    connection.query = (async (...args: unknown[]) => {
      const config = args[0] as { text?: string };
      const text = typeof args[0] === 'string' ? args[0] : (config?.text ?? '');
      if (/^BEGIN.*SERIALIZABLE/i.test(text)) {
        native = true;
        nativeClients++;
        attempts++;
        maximumNativeClients = Math.max(maximumNativeClients, nativeClients);
      }
      try {
        return await (query as (...args: unknown[]) => Promise<unknown>)(...args);
      } catch (e) {
        if ((e as { code?: string }).code === '40001') retries++;
        throw e;
      } finally {
        if (native && /^(COMMIT|ROLLBACK)/i.test(text)) {
          native = false;
          nativeClients--;
        }
      }
    }) as PoolClient['query'];
  });
  const sends: { requestBytes: number; responseBytes: number; nativeClients: number }[] = [];
  const proxy = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      const response = await fetch(`http://127.0.0.1:${f.fake.port}${url.pathname}${url.search}`, {
        headers: request.headers,
      });
      const bytes = await response.arrayBuffer();
      sends.push({
        requestBytes: Buffer.byteLength(url.pathname + url.search),
        responseBytes: bytes.byteLength,
        nativeClients,
      });
      expect(nativeClients).toBe(0); // Both native transactions release their client before provider I/O.
      return new Response(bytes, { status: response.status, headers: response.headers });
    },
  });
  try {
    const selected = await f.checkout(true, true);
    const jobs = paymentGrowthJobs(f, proxy.port!);
    let sequence = 0;
    for (const axis of ['native', 'provider', 'job'] as const) {
      const report = await checkGrowth(db, {
        name: `Combined checkout refresh / unrelated ${axis} history`,
        scales: [64, 512, 4096],
        includeBackends: true,
        bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
        byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
        counted: {
          read: (value) => value as Record<string, number>,
          // Paid no-op: one locator, one expanded Session, one refund page and one dispute page.
          limits: { maximumNativeClients: 1, heldNativeAtProvider: 0, retries: 0, nativeAttempts: 2, providerSends: 4 },
          bounds: { providerSends: 'constant', providerRequestBytes: 'constant', providerResponseBytes: 'constant' },
        },
        async grow(_, scale, previous) {
          if (axis === 'job') return jobs.unrelatedHistory(selected.id, previous, scale);
          for (let i = previous; i < scale; i++) {
            if (axis === 'native') {
              // Each unrelated native request authenticates again. The fixture's original actor
              // belongs to its setup request and must not be reused beyond that request deadline.
              const actor = await f.f.access.authenticate(f.buyer.bearer, {
                pool: db.pool,
                deadline: Date.now() + 5000,
              });
              await f.commands.createOrder(actor, f.offer.id, f.offer.revision, crypto.randomUUID());
            } else
              await f.stripe.createCheckoutSession(
                {
                  orderId: newId(routeOf(selected.id)!),
                  buyerAccountId: selected.buyerAccountId,
                  title: selected.title,
                  currency: selected.currency,
                  unitAmountMinor: selected.unitAmountMinor,
                  taxCode: selected.taxCode,
                  successUrl: 'https://web.test/success',
                  cancelUrl: 'https://web.test/cancel',
                  expiresAt: Math.floor(Date.now() / 1000) + 3600,
                },
                `unrelated:${i}`,
              );
          }
        },
        async operation() {
          sends.length = 0;
          maximumNativeClients = nativeClients;
          retries = 0;
          attempts = 0;
          const id = await jobs.enqueue.enqueueKnownOrderRepair(
            selected.id,
            `measurement-${String(sequence++).padStart(8, '0')}`,
          );
          await jobs.finish('repair', [id]);
          expect(nativeClients).toBe(0);
          return {
            providerSends: sends.length,
            providerRequestBytes: sends.reduce((n, s) => n + s.requestBytes, 0),
            providerResponseBytes: sends.reduce((n, s) => n + s.responseBytes, 0),
            maximumNativeClients,
            heldNativeAtProvider: Math.max(0, ...sends.map((s) => s.nativeClients)),
            retries,
            nativeAttempts: attempts,
          };
        },
      });
      await jobs.assertNoSdkHistory();
      expect(report.samples.map((s) => s.scale)).toEqual([64, 512, 4096]);
      for (const sample of report.samples) {
        expect(sample.cost.rows).toBeGreaterThan(0);
        expect(sample.cost.statements).toBeGreaterThan(0);
        expect(Object.keys(sample.cost.relations).some((name) => name.includes('purchase_order'))).toBe(true);
        expect(sample.occurrenceRepetitions.every((run) => run.statements.every((s) => s.backend !== undefined))).toBe(
          true,
        );
      }
      console.log(JSON.stringify({ axis, orderId: selected.id, sessionId: selected.checkoutSessionId, report }));
    }
  } finally {
    await client.close();
    proxy.stop(true);
    await f.close();
  }
}, 600000);
