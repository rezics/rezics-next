import { finishCheckout } from './support/checkout-jobs.ts';
import { expect, test } from 'bun:test';
import { createCommerceWork } from '../../src/commerce/enqueue.ts';
import { commerceWorkModule } from '../../src/commerce/work-module.ts';
import { createPool } from '../../src/database/pool.ts';
import { startWorker, readWorkerConfig } from '../../src/worker.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import { startFakeStripe } from './support/fake-stripe.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const elapsedSeconds = (started: number) => Math.round(((performance.now() - started) / 1000) * 10_000) / 10_000;
const reportFixturePhases = (phases: Record<string, number>) =>
  process.stdout.write(`REZICS_KERNEL_FIXTURE_PHASES=${JSON.stringify(phases)}\n`);

test('the configured commerce module processes a signed event reference using the worker environment', async () => {
  const stripe = startFakeStripe();
  const env = {
    ...process.env,
    ...workerTestEnv({
      DATABASE_URL: databaseUrl,
      STRIPE_SECRET_KEY: 'sk_test_commerce_worker',
      STRIPE_MANAGED_PAYMENTS: 'false',
      STRIPE_API_HOST: `http://127.0.0.1:${stripe.port}`,
      CHECKOUT_SUCCESS_URL: 'https://web.example.test/success',
      CHECKOUT_CANCEL_URL: 'https://web.example.test/cancel',
      STRIPE_WEBHOOK_SECRETS: undefined,
    }),
  };

  let worker: Awaited<ReturnType<typeof startWorker>> | undefined;
  const pool = createPool(databaseUrl);
  const fixturePhases: Record<string, number> = {};
  try {
    const workerBootStarted = performance.now();
    worker = await startWorker(readWorkerConfig(env), undefined, env);
    fixturePhases.workerBoot = elapsedSeconds(workerBootStarted);
    reportFixturePhases({ workerBoot: fixturePhases.workerBoot });
    const eventId = `evt_${crypto.randomUUID().replaceAll('-', '')}`;
    await createCommerceWork(pool).enqueueStripeEvent({
      eventId,
      type: 'refund.created',
      created: 0,
      livemode: false,
      sessionId: null,
      paymentIntentId: 'pi_missing',
    });
    await finishCheckout(pool, `stripe:${eventId}`);
    expect(
      stripe.requests.some((request) => request.method === 'GET' && request.path === '/v1/checkout/sessions'),
    ).toBe(true);
  } finally {
    const workerShutdownStarted = performance.now();
    await worker?.stop();
    if (worker) fixturePhases.workerShutdown = elapsedSeconds(workerShutdownStarted);
    await pool.end();
    stripe.stop();
    if (Object.keys(fixturePhases).length) reportFixturePhases(fixturePhases);
  }
  expect(commerceWorkModule.name).toBe('commerce');
}, 30_000);
