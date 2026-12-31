import { afterAll, expect, test } from 'bun:test';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { createNativeEconomyLedger } from '../../src/composition/economy.ts';
import { createNativeInferenceMeter } from '../../src/composition/economy-inference.ts';
import { createNativeEconomyInferenceReview } from '../../src/composition/economy-inference-review.ts';
import { createPool } from '../../src/database/pool.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { accountToken, admittedAccess } from '../support/admitted-access.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated test database');
const pool = createPool(process.env.DATABASE_URL);
afterAll(() => pool.end());

const queue = '/v1/economy/inference/reviews';
const action = 'inference:reconcile';
const gate = 'gate:economy';

test('staff can reconcile lost responses once, and losing either grant also denies a receipt replay', async () => {
  const operatorId = newId(0x6312);
  const accountId = newId(0x6313);
  const binding = { bookId: `test:${crypto.randomUUID()}`, node: 'b' };
  const assetId = 'fixture';
  const limits = { model: 'fixture', maxInputTokens: 10, maxOutputTokens: 10 };
  const meter = createNativeInferenceMeter(pool, {
    ...binding,
    ...limits,
    assetId,
    recipientId: crypto.randomUUID(),
    priceVersion: 'fixture',
    inputPerMillion: '1000000',
    outputPerMillion: '2000000',
    dailyLimit: '100',
    quoteSeconds: 60,
    reviewSeconds: 300,
  });
  const app = createKernel({
    pool,
    routeKey: new Uint8Array(32),
    receiptKeys: testReceiptKeys(),
    inferenceMeter: meter,
    economyInferenceReview: createNativeEconomyInferenceReview(pool, binding),
    access: admittedAccess,
    writeRate: {
      async spend() {
        return { allowed: true as const };
      },
    },
  });
  for (const id of [operatorId, accountId]) {
    await pool.query(
      "INSERT INTO access.account (route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',$2)",
      [routeOf(id), id],
    );
  }
  const grant = (id: string, permission: string) => installIdentityGrants(pool, PLATFORM_RESOURCE.id, id, [permission]);
  const revoke = (permission: string) =>
    pool.query('DELETE FROM access.resource_grant WHERE route=0 AND resource_id=$1 AND subject_id=$2 AND action=$3', [
      PLATFORM_RESOURCE.id,
      operatorId,
      permission,
    ]);
  await grant(accountId, gate);
  await grant(accountId, 'gate:platform_agent');
  const reviewer = await accountToken({ accountId: operatorId, clientId: 'web', scopes: [action] });
  const reader = await accountToken({ accountId, clientId: 'web', scopes: [action] });
  const call = (token: string, path: string, body?: object, key = crypto.randomUUID()) =>
    app.handle(
      new Request(`http://kernel.test${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          ...(body === undefined ? {} : { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(key) }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );

  const ledger = createNativeEconomyLedger(pool, binding.bookId);
  expect(await ledger.provisionAsset({ id: assetId, scale: 0, transferable: true })).toMatchObject({ kind: 'ok' });
  expect(await ledger.issue({ accountId, assetId, operationId: 'fixture', amount: '100' })).toMatchObject({
    kind: 'ok',
  });
  const deadline = Date.now() + 30_000;
  async function reserve(requestHash: string) {
    const task = { accountId, authnEpoch: 1, deadline, requestHash };
    const { quoteId, maximum } = await meter.quote({ ...task, ...limits, purpose: 'book_preview' });
    await meter.reserve({ ...task, quoteId, authorizedMaximum: maximum, idempotencyKey: crypto.randomUUID() });
    return quoteId;
  }
  const lost = await reserve('a'.repeat(64));
  const uncertain = await reserve('b'.repeat(64));
  await meter.settle({ accountId, deadline, quoteId: uncertain, outcome: { kind: 'uncertain' } });
  const path = `${queue}/${lost}:reconcile`;
  const key = crypto.randomUUID();
  const evidence = { evidenceId: crypto.randomUUID(), outcome: { kind: 'verified', inputTokens: 3, outputTokens: 1 } };
  const reconcile = () => call(reviewer, path, evidence, key);
  const operations = async (token: string) => {
    const response = await call(token, '/v1/openapi.json?view=index');
    expect(response.status).toBe(200);
    return (await response.json()).paths;
  };
  const operation = `${queue}/{quoteId}:reconcile`;
  await grant(operatorId, action);
  expect((await call(reviewer, queue)).status).toBe(403);
  expect((await reconcile()).status).toBe(403);
  expect((await call(reader, queue)).status).toBe(403);
  expect((await call(reader, path, evidence)).status).toBe(403);
  expect((await operations(reviewer))[queue]).toBeUndefined();
  expect((await operations(reader))[operation]).toBeUndefined();
  await grant(operatorId, gate);
  // A live reservation cannot be taken over before its deadline.
  expect((await call(reviewer, path, evidence)).status).toBe(409);
  const documents = await operations(reviewer);
  expect(documents[queue].get['x-action']).toBe(action);
  expect(documents[operation].post['x-action']).toBe(action);
  expect(await (await call(reviewer, queue)).json()).toMatchObject({ entries: [{ quoteId: uncertain }], next: null });

  await pool.query(
    "UPDATE economy.inference SET review_at=date_trunc('milliseconds', statement_timestamp()) - interval '1 minute' WHERE book_id=$1 AND quote_id=$2",
    [binding.bookId, lost],
  );
  const first = await call(reviewer, `${queue}?limit=1`);
  expect(first.headers.get('cache-control')).toBe('private, no-store');
  const page = await first.json();
  expect(page).toMatchObject({ entries: [{ quoteId: lost }], next: expect.any(String) });
  expect(JSON.stringify(page)).not.toContain(accountId);
  expect(JSON.stringify(page)).not.toContain('a'.repeat(64));
  const rest = await call(reviewer, `${queue}?limit=1&after=${encodeURIComponent(page.next)}`);
  expect(await rest.json()).toMatchObject({ entries: [{ quoteId: uncertain }], next: null });

  const receipt = await (await reconcile()).json();
  expect(receipt).toMatchObject({ quoteId: lost, status: 'captured', cost: '5' });
  expect(await (await reconcile()).json()).toEqual(receipt);
  expect((await call(reviewer, path, { ...evidence, evidenceId: crypto.randomUUID() }, key)).status).toBe(422);
  // A duplicate evidence reference rolls back both the posting and the budget adjustment.
  expect((await call(reviewer, `${queue}/${uncertain}:reconcile`, evidence)).status).toBe(409);
  expect(await ledger.readBalance({ accountId, assetId })).toMatchObject({ value: { posted: '95', held: '30' } });
  const release = await call(reviewer, `${queue}/${uncertain}:reconcile`, {
    evidenceId: crypto.randomUUID(),
    outcome: { kind: 'failed' },
  });
  expect(await release.json()).toMatchObject({ quoteId: uncertain, status: 'released' });
  expect(await (await call(reviewer, queue)).json()).toEqual({ entries: [], next: null });
  expect(await ledger.readBalance({ accountId, assetId })).toMatchObject({ value: { posted: '95', held: '0' } });

  await revoke(action);
  expect((await reconcile()).status).toBe(403);
  await grant(operatorId, action);
  await revoke(gate);
  expect((await reconcile()).status).toBe(403);
}, 90_000);
