import { afterAll, expect, test } from 'bun:test';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { createNativeEconomyLedger } from '../../src/composition/economy.ts';
import { createNativeInferenceMeter, readEconomyInferenceConfig } from '../../src/composition/economy-inference.ts';
import { bindEconomyInference } from '../../src/composition/economy-inference-binding.ts';
import { createPool } from '../../src/database/pool.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { accountToken, admittedAccess } from '../support/admitted-access.ts';
import { configureTestReceiptKeys, testReceiptKeys } from '../support/receipt-keys.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated test database');
const pool = createPool(process.env.DATABASE_URL);
afterAll(() => pool.end());

function receiptRing(current: number) {
  const keys = new Map(testReceiptKeys().keys);
  keys.set(2, new Uint8Array(32).fill(19));
  return { current, keys };
}

const fixturePolicy = {
  assetId: 'test-credit',
  model: 'fixture',
  priceVersion: 'test-v1',
  recipientId: crypto.randomUUID(),
  inputPerMillion: '1000001',
  outputPerMillion: '999999',
  dailyLimit: '50',
  maxInputTokens: 20,
  maxOutputTokens: 20,
  quoteSeconds: 300,
  reviewSeconds: 300,
};

async function fixture() {
  const bookId = 'test:' + crypto.randomUUID();
  const binding = { ...fixturePolicy, bookId, node: 'b' };
  const accountId = newId(0x6310);
  const other = newId(0x6311);
  for (const id of [accountId, other]) {
    await pool.query(
      "INSERT INTO access.account (route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',$2)",
      [routeOf(id), id],
    );
    await installIdentityGrants(pool, GLOBAL_CONTEXT.id, id, ['gate:economy']);
  }
  const ledger = createNativeEconomyLedger(pool, bookId);
  const wallet = { accountId, assetId: binding.assetId };
  expect(await ledger.provisionAsset({ id: binding.assetId, scale: 2, transferable: true })).toMatchObject({
    kind: 'ok',
  });
  expect(await ledger.issue({ ...wallet, operationId: 'seed', amount: '100' })).toMatchObject({ kind: 'ok' });
  const meter = createNativeInferenceMeter(pool, binding);
  const task = {
    accountId,
    deadline: Date.now() + 60_000,
    purpose: 'book_preview' as const,
    model: meter.model,
    maxInputTokens: 20,
    maxOutputTokens: 20,
    requestHash: 'a'.repeat(64),
  };
  const request = async (owner = accountId) => {
    const { quoteId, maximum } = await meter.quote({ ...task, accountId: owner });
    expect(maximum).toBe('40');
    return {
      accountId: owner,
      deadline: task.deadline,
      quoteId,
      authorizedMaximum: maximum,
      requestHash: task.requestHash,
      idempotencyKey: crypto.randomUUID(),
    };
  };
  return { accountId, binding, other, ledger, wallet, meter, task, request };
}

test('one dispatch survives retries, key rotation and price changes, and settlement retains the quoted rates', async () => {
  configureTestReceiptKeys(pool, receiptRing(1));
  const { binding, other, ledger, wallet, meter, task, request } = await fixture();
  const largeRate = '9007199254740993';
  const exact = createNativeInferenceMeter(pool, {
    ...binding,
    inputPerMillion: largeRate,
    outputPerMillion: '0',
    dailyLimit: largeRate,
    maxInputTokens: 1_000_000,
    priceVersion: 'test-large',
  });
  expect((await exact.quote({ ...task, maxInputTokens: 1_000_000 })).maximum).toBe(largeRate);
  const first = await request();
  const expired = crypto.randomUUID();
  await pool.query(
    `INSERT INTO economy.inference
       (book_id, quote_id, account_id, purpose, request_hash, price_version, max_input_tokens, max_output_tokens, maximum, expires_at)
     SELECT book_id, $2, account_id, purpose, request_hash, price_version, max_input_tokens, max_output_tokens, maximum, statement_timestamp()
     FROM economy.inference WHERE book_id=$1 AND quote_id=$3`,
    [binding.bookId, expired, first.quoteId],
  );
  await expect(meter.reserve({ ...first, quoteId: expired })).rejects.toMatchObject({ code: 'conflict' });
  await expect(meter.reserve({ ...first, accountId: other })).rejects.toMatchObject({ code: 'not_found' });
  for (const changed of [{ requestHash: 'b'.repeat(64) }, { authorizedMaximum: '41' }])
    await expect(meter.reserve({ ...first, ...changed })).rejects.toMatchObject({ code: 'idempotency_conflict' });
  const parallel = await Promise.all([meter.reserve(first), meter.reserve(first)]);
  expect(parallel.map(({ dispatch }) => dispatch).sort()).toEqual([false, true]);
  expect(parallel[0]!.receipt).toEqual(parallel[1]!.receipt);
  configureTestReceiptKeys(pool, receiptRing(2));
  const second = await request();
  await expect(meter.reserve({ ...second, idempotencyKey: first.idempotencyKey })).rejects.toMatchObject({
    code: 'idempotency_conflict',
  });
  await expect(meter.reserve(second)).rejects.toMatchObject({ code: 'conflict' });
  expect(await ledger.readBalance(wallet)).toMatchObject({ value: { held: '40', available: '60' } });

  const changed = { ...binding, inputPerMillion: '500000' };
  await expect(createNativeInferenceMeter(pool, changed).quote(task)).rejects.toMatchObject({
    code: 'dependency_unavailable',
  });
  const restarted = createNativeInferenceMeter(pool, { ...changed, priceVersion: 'test-v2' });
  const verified = { ...first, outcome: { kind: 'verified' as const, inputTokens: 2, outputTokens: 1 } };
  const settled = await restarted.settle(verified);
  expect(settled).toMatchObject({ status: 'captured', cost: '4', priceVersion: 'test-v1' });
  expect(await restarted.settle(verified)).toEqual(settled);
  await expect(restarted.settle({ ...first, outcome: { kind: 'failed' } })).rejects.toMatchObject({ code: 'conflict' });
  expect(await restarted.reserve(first)).toEqual({ dispatch: false, receipt: settled });
  // The earlier denial remains authoritative even though another 40 would now fit.
  await expect(restarted.reserve(second)).rejects.toMatchObject({ code: 'conflict' });
  expect(await ledger.readBalance(wallet)).toMatchObject({ value: { posted: '96', held: '0' } });
  expect(await ledger.readBalance({ ...wallet, accountId: binding.recipientId })).toMatchObject({
    value: { posted: '4' },
  });
}, 90_000);

test('independent quotes compete for one daily cap and Wallet history stays private in recovery mode', async () => {
  const { accountId, binding, other, ledger, wallet, meter, request } = await fixture();
  const recovery = bindEconomyInference(pool, {
    economyBookId: binding.bookId,
    economyNode: binding.node,
    economyInference: 'recovery',
  });
  expect(recovery.inferenceMeter).toBeUndefined();
  const app = createKernel({
    pool,
    ...recovery,
    routeKey: new Uint8Array(32),
    receiptKeys: receiptRing(2),
    access: admittedAccess,
  });
  const history = async (id: string, after?: string) => {
    const token = await accountToken({ accountId: id, clientId: 'agent', scopes: ['wallet:read'] });
    const url = new URL('http://kernel.test/v1/economy/inference?limit=1');
    if (after) url.searchParams.set('after', after);
    return app.handle(new Request(url, { headers: { authorization: 'Bearer ' + token } }));
  };

  const emptyWallet = await request(other);
  await expect(meter.reserve(emptyWallet)).rejects.toMatchObject({ code: 'conflict' });
  await ledger.issue({ ...wallet, accountId: other, operationId: 'top-up', amount: '80' });
  await expect(meter.reserve(emptyWallet)).rejects.toMatchObject({ code: 'conflict' });
  const choices = await Promise.all([request(), request()]);
  const attempts = await Promise.allSettled(choices.map((approval) => meter.reserve(approval)));
  const winner = attempts.findIndex((attempt) => attempt.status === 'fulfilled');
  expect(attempts[1 - winner]).toMatchObject({ status: 'rejected', reason: { code: 'conflict' } });
  expect(winner).toBeGreaterThanOrEqual(0);
  const rejected = await meter.settle({ ...choices[winner]!, outcome: { kind: 'failed' } });
  expect(rejected).toMatchObject({ cost: '0', status: 'released' });
  const latest = await request();
  await meter.reserve(latest);
  const receipt = await meter.settle({ ...latest, outcome: { kind: 'verified', inputTokens: 21, outputTokens: 0 } });
  expect(receipt).toMatchObject({ cost: null, status: 'uncertain' });
  expect(await ledger.readBalance(wallet)).toMatchObject({ value: { posted: '100', held: '40' } });

  const response = await history(accountId);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  const first = await response.json();
  expect(first).toEqual({ entries: [receipt], next: expect.any(String) });
  expect(await (await history(accountId, first.next)).json()).toEqual({ entries: [rejected], next: null });
  expect(await (await history(other)).json()).toEqual({ entries: [], next: null });
  for (const secret of [binding.recipientId, accountId, latest.requestHash, latest.idempotencyKey])
    expect(JSON.stringify(first)).not.toContain(secret);

  await pool.query(
    'DELETE FROM access.resource_grant WHERE route=0 AND resource_id=$1 AND subject_id=$2 AND action=$3',
    [GLOBAL_CONTEXT.id, accountId, 'gate:economy'],
  );
  expect((await history(accountId)).status).toBe(403);
  await expect(meter.reserve(latest)).rejects.toMatchObject({ code: 'platform_closed' });
  await meter.settle({ ...latest, outcome: { kind: 'failed' } });
  expect(await ledger.readBalance(wallet)).toMatchObject({ value: { held: '0' } });
}, 90_000);

test('spending requires an installed, exact policy and an unrouted recipient', () => {
  expect(readEconomyInferenceConfig({})).toBeUndefined();
  expect(bindEconomyInference(pool, { economyBookId: 'test:closed', economyNode: 'b' })).toEqual({});
  for (const invalid of [
    { recipientId: newId(32) },
    { inputPerMillion: 0.5 },
    { dailyLimit: '9223372036854775808' },
    { reviewSeconds: 1 },
    { maxInputTokens: 1.25 },
    { priceVersion: '' },
  ]) {
    expect(() =>
      readEconomyInferenceConfig({ KERNEL_ECONOMY_INFERENCE: JSON.stringify({ ...fixturePolicy, ...invalid }) }),
    ).toThrow('KERNEL_ECONOMY_INFERENCE');
  }
});
