import { WEBSITE_CLIENT_ID } from '@rezics/auth-contract';
import {
  inferencePrompt,
  inferencePromptFingerprint,
  type ListOrderTask,
  type ShortlistTask,
} from '@rezics/operations/inference';
import { openAIProvider } from '../../src/ai/provider.ts';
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
    await installIdentityGrants(pool, GLOBAL_CONTEXT.id, id, ['gate:economy', 'gate:platform_agent']);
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
    authnEpoch: 1,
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
      authnEpoch: task.authnEpoch,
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

test('paid comparisons and list orders require current grants through answer delivery and retry', async () => {
  const { binding, accountId, wallet, ledger, task: quoteTask, meter: direct, request: freshQuote } = await fixture();
  const model = 'fixture-2026-10-01';
  const meter = createNativeInferenceMeter(pool, {
    ...binding,
    model,
    priceVersion: 'compare-v1',
    inputPerMillion: '1000',
    outputPerMillion: '2000',
    maxInputTokens: 8192,
    maxOutputTokens: 512,
  });
  const book = {
    title: 'River',
    languages: ['en'],
    characterCount: null,
    moods: [],
    pace: null,
    difficulty: null,
    focus: [],
  };
  const task = {
    purpose: 'book_shortlist',
    request: 'A quick read',
    ticket: '1234abcd',
    books: [book, { ...book, characterCount: 12000 }],
  } satisfies ShortlistTask;
  const text = JSON.stringify({
    ticket: task.ticket,
    ranking: [
      { number: 2, fact: 'characterCount', reason: 'Shorter than a typical novel.' },
      { number: 1, fact: 'unknown', reason: 'Length unknown.' },
    ],
  });
  const list = {
    purpose: 'list_order',
    ticket: 'fa'.repeat(16),
    request: 'Separate repeats.',
    items: [
      { number: 4, title: 'River' },
      { number: 100, title: 'River' },
    ],
  } satisfies ListOrderTask;
  const proposed = JSON.stringify({
    version: 1,
    ticket: list.ticket,
    kind: 'list',
    order: [100, 4].map((number) => ({ number, uncertain: true, reason: 'The titles are identical.' })),
  });
  const revoke = (gate: string) =>
    pool.query('DELETE FROM access.resource_grant WHERE route=0 AND resource_id=$1 AND subject_id=$2 AND action=$3', [
      GLOBAL_CONTEXT.id,
      accountId,
      gate,
    ]);
  const prompts: string[] = [];
  let withdrawDuringDispatch = false;
  const transport = (async (_url, init) => {
    const prompt = JSON.parse(String(init?.body)).input;
    prompts.push(prompt);
    if (withdrawDuringDispatch) await revoke('gate:platform_agent');
    return Response.json({
      model,
      object: 'response',
      status: 'completed',
      output: [
        {
          type: 'message',
          role: 'assistant',
          status: 'completed',
          content: [{ type: 'output_text', text: prompt === inferencePrompt(list) ? proposed : text }],
        },
      ],
      usage: { input_tokens: 300, output_tokens: 50, total_tokens: 350 },
    });
  }) as typeof fetch;
  const app = createKernel({
    pool,
    routeKey: new Uint8Array(32),
    receiptKeys: receiptRing(2),
    access: admittedAccess,
    inferenceMeter: meter,
    inferenceProvider: openAIProvider('fixture-only', transport),
    writeRate: {
      async spend() {
        return { allowed: true as const };
      },
    },
  });
  const scopes = [
    'inference:quote',
    'inference:run',
    'viewer_actions:read',
    'account:read_public_identity',
    'openapi:read',
  ];
  const user = await accountToken({ accountId, clientId: WEBSITE_CLIENT_ID, scopes });
  const otherClient = await accountToken({ accountId, clientId: 'agent', scopes });
  const key = crypto.randomUUID();
  const call = (path: string, body?: object, token = user, idempotencyKey = key) =>
    app.handle(
      new Request('http://kernel.test/v1/' + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          authorization: 'Bearer ' + token,
          ...(body && { 'content-type': 'application/json' }),
          ...(path === 'inference/run' && { 'idempotency-key': JSON.stringify(idempotencyKey) }),
        },
        ...(body && { body: JSON.stringify(body) }),
      }),
    );
  const discovered = async () => {
    const response = await call('openapi.json?view=index&operationId=inference.run');
    expect(response.status).toBe(200);
    return (await response.json()).paths['/v1/inference/run']?.post;
  };
  const advice = async () => {
    const response = await call('viewerActions', { resources: [{ type: 'access.account', id: accountId }] });
    expect(response.status).toBe(200);
    const { resources } = await response.json();
    return resources[0].viewerActions
      .flatMap((a: { operations: string[] }) => a.operations)
      .filter((op: string) => op.startsWith('inference.'))
      .sort();
  };
  const body = { task, promptFingerprint: await inferencePromptFingerprint(inferencePrompt(task)) };
  const reservation = await freshQuote();
  await installIdentityGrants(pool, GLOBAL_CONTEXT.id, accountId, ['gate:any']);
  await revoke('gate:platform_agent');
  expect(await advice()).toEqual([]);
  expect(await discovered()).toBeUndefined();
  expect((await call('inference/quote', body)).status).toBe(403);
  await expect(direct.quote(quoteTask)).rejects.toMatchObject({ code: 'platform_closed' });
  await expect(direct.reserve(reservation)).rejects.toMatchObject({ code: 'platform_closed' });
  await installIdentityGrants(pool, GLOBAL_CONTEXT.id, accountId, ['gate:platform_agent']);
  await revoke('gate:economy');
  expect(await advice()).toEqual([]);
  expect(await discovered()).toBeUndefined();
  expect((await call('inference/quote', body)).status).toBe(403);
  await installIdentityGrants(pool, GLOBAL_CONTEXT.id, accountId, ['gate:economy']);
  expect((await call('inference/quote', body, otherClient)).status).toBe(403);
  await expect(direct.quote({ ...quoteTask, authnEpoch: 2 })).rejects.toMatchObject({ code: 'platform_closed' });
  expect(await advice()).toEqual(['inference.quote', 'inference.run']);
  expect(await discovered()).toMatchObject({
    operationId: 'inference.run',
    'x-required-exposures': ['gate:platform_agent', 'gate:economy'],
  });
  const quote = await (await call('inference/quote', body)).json();
  expect(quote).toMatchObject({ purpose: task.purpose, model, promptFingerprint: body.promptFingerprint });
  const approval = { ...body, quoteId: quote.quoteId, authorizedMaximum: quote.maximum };
  await revoke('gate:platform_agent');
  expect((await call('inference/run', approval)).status).toBe(403);
  expect(prompts).toEqual([]);
  expect(await ledger.readBalance(wallet)).toMatchObject({ value: { posted: '100', held: '0' } });

  await installIdentityGrants(pool, GLOBAL_CONTEXT.id, accountId, ['gate:platform_agent']);
  const result = await call('inference/run', approval);
  expect(result.headers.get('cache-control')).toBe('private, no-store');
  const answer = await result.json();
  expect(answer).toMatchObject({ replayed: false, text, receipt: { status: 'captured', cost: '1' } });
  expect(await (await call('inference/run', approval)).json()).toEqual({
    replayed: true,
    text: null,
    receipt: answer.receipt,
  });
  const orderRequest = { task: list, promptFingerprint: await inferencePromptFingerprint(inferencePrompt(list)) };
  const price = await (await call('inference/quote', orderRequest)).json();
  expect(price).toMatchObject({ purpose: list.purpose, promptFingerprint: orderRequest.promptFingerprint });
  const orderApproval = { ...orderRequest, quoteId: price.quoteId, authorizedMaximum: price.maximum };
  const orderKey = crypto.randomUUID();
  const pay = (body = orderApproval) => call('inference/run', body, user, orderKey);
  const changed = { ...list, items: [list.items[0]!, { number: 100, title: 'A new title' }] };
  expect((await pay({ ...orderApproval, task: changed })).status).toBe(412);
  await revoke('gate:economy');
  expect((await pay()).status).toBe(403);
  expect(prompts).toEqual([inferencePrompt(task)]);
  await installIdentityGrants(pool, GLOBAL_CONTEXT.id, accountId, ['gate:economy']);
  const order = await (await pay()).json();
  expect(order).toMatchObject({
    replayed: false,
    text: proposed,
    receipt: { purpose: list.purpose, status: 'captured', cost: '1' },
  });
  expect(await (await pay()).json()).toEqual({ replayed: true, text: null, receipt: order.receipt });

  const next = await (await call('inference/quote', body)).json();
  const pending = { ...body, quoteId: next.quoteId, authorizedMaximum: next.maximum };
  const pendingKey = crypto.randomUUID();
  withdrawDuringDispatch = true;
  const withdrawn = await (await call('inference/run', pending, user, pendingKey)).json();
  expect(withdrawn).toMatchObject({
    replayed: false,
    text: null,
    receipt: { quoteId: next.quoteId, status: 'captured', cost: '1' },
  });
  expect((await call('inference/run', pending, user, pendingKey)).status).toBe(403);
  expect((await pay()).status).toBe(403);
  expect(prompts).toEqual([inferencePrompt(task), inferencePrompt(list), inferencePrompt(task)]);
  expect(await ledger.readBalance(wallet)).toMatchObject({ value: { posted: '97', held: '0' } });
  expect(await meter.history({ accountId, deadline: Date.now() + 5000, limit: 3 })).toEqual({
    entries: [withdrawn.receipt, order.receipt, answer.receipt],
    next: null,
  });
}, 90_000);
