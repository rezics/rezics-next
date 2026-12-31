import { inferencePrompt, inferencePromptFingerprint, type InferenceTask } from '@rezics/operations/inference';
import { expect, test } from 'bun:test';
import type { InferenceProvider } from '../../src/ai/provider.ts';
import { hostedInference } from '../../src/ai/run.ts';
import type { InferenceMeter, InferenceReceipt } from '../../src/economy/inference.ts';
import { Admission } from '../../src/http/admission.ts';
import { ProblemError } from '../../src/http/problem-error.ts';

const task = {
  purpose: 'feed_tuning',
  ticket: '0099aabb',
  request: 'Prefer mysteries',
  items: [{ number: 1, kind: 'book', title: 'Night train', excerpt: 'A missing key' }],
} satisfies InferenceTask;
const quoteId = '10000000-0000-4000-8000-000000000001';
const accountId = '10000000-0000-7000-8000-000000000002';
const counts = { inputTokens: 283, outputTokens: 17 };
const verified = { kind: 'verified', ...counts, text: '{"ticket":"0099aabb","order":[1]}' } as const;

// Script the meter's dispatch decisions. The Economy cases own the ledger and key checks.
async function approved(provider: InferenceProvider) {
  const quotes: Parameters<InferenceMeter['quote']>[0][] = [];
  const reservations: Parameters<InferenceMeter['reserve']>[0][] = [];
  const settlements: Parameters<InferenceMeter['settle']>[0][] = [];
  const calls: Parameters<InferenceProvider>[0][] = [];
  const viewer = { accountId, authnEpoch: 1, job: { deadline: Date.now() + 10_000 }, admission: new Admission() };
  let current: InferenceReceipt;
  let dispatch = true;
  const meter: InferenceMeter = {
    model: 'gpt-5.4-mini-2026-03-17',
    maxInputTokens: 32_768,
    maxOutputTokens: 256,
    async quote(input) {
      quotes.push(input);
      const { purpose, model, maxInputTokens, maxOutputTokens } = input;
      return {
        quoteId,
        purpose,
        model,
        maxInputTokens,
        maxOutputTokens,
        assetId: 'credit',
        priceVersion: 'v1',
        scale: 2,
        inputPerMillion: '1000000',
        outputPerMillion: '1000000',
        maximum: String(maxInputTokens + maxOutputTokens),
        expiresAt: '2030-01-01T00:05:00.000Z',
      };
    },
    async reserve(input) {
      reservations.push(input);
      if (input.requestHash !== quotes[0]!.requestHash) throw new ProblemError('idempotency_conflict');
      const result = { dispatch, receipt: current };
      dispatch = false;
      return result;
    },
    async settle(input) {
      settlements.push(input);
      const { outcome } = input;
      if (outcome.kind === 'verified') {
        const { inputTokens, outputTokens } = outcome;
        current = {
          ...current,
          status: 'captured',
          inputTokens,
          outputTokens,
          cost: String(inputTokens + outputTokens),
        };
      } else if (outcome.kind === 'uncertain') current = { ...current, status: 'uncertain' };
      else current = { ...current, status: 'released', cost: '0' };
      return current;
    },
    async canReturnAnswer(input) {
      return input.accountId === viewer.accountId && input.authnEpoch === viewer.authnEpoch;
    },
    async history() {
      throw new Error('Unexpected history query');
    },
  };
  const send: InferenceProvider = (input) => {
    calls.push(input);
    return provider(input);
  };
  const service = hostedInference(meter, send);
  const displayed = await inferencePromptFingerprint(inferencePrompt(task));
  const { promptFingerprint, ...quote } = await service.quote(viewer, { task, promptFingerprint: displayed });
  const approval = {
    task,
    promptFingerprint,
    quoteId,
    authorizedMaximum: quote.maximum,
    idempotencyKey: 'one approval',
  };
  current = {
    ...quote,
    reservedAt: '2030-01-01T00:01:00.000Z',
    status: 'reserved',
    inputTokens: null,
    outputTokens: null,
    cost: null,
  };
  return { service, meter, send, viewer, approval, quotes, reservations, settlements, calls };
}

test('duplicates during dispatch and after model rotation only receive the latest receipt', async () => {
  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  let dispatched = false;
  const f = await approved(async () => {
    if (dispatched) throw new Error('Duplicate dispatch');
    dispatched = true;
    started.resolve();
    await finish.promise;
    return { ...verified, raw: { providerId: 'private' } };
  });
  const { viewer, approval } = f;
  const caller = new AbortController();
  const first = f.service.run({ ...viewer, job: { ...viewer.job, signal: caller.signal } }, approval);
  await Promise.race([started.promise, first]);
  try {
    expect(viewer.admission.running.normal).toBe(0);
    caller.abort();
    expect(f.calls[0]!.signal.aborted).toBe(false);
    const pending = await f.service.run(viewer, approval);
    expect(pending).toMatchObject({ replayed: true, text: null, receipt: { status: 'reserved' } });
    expect(f.settlements).toHaveLength(0);
  } finally {
    finish.resolve();
  }
  const answer = await first;
  expect(answer).toMatchObject({ replayed: false, text: verified.text, receipt: { status: 'captured' } });
  const rotated = hostedInference(
    { ...f.meter, model: 'other-2030-01-01', maxInputTokens: 1, maxOutputTokens: 16 },
    f.send,
  );
  expect(await rotated.run(viewer, approval)).toEqual({ replayed: true, text: null, receipt: answer.receipt });
  expect(f.calls).toHaveLength(1);
  expect(f.calls[0]).toMatchObject({ requestId: quoteId, prompt: inferencePrompt(task) });
  expect(f.settlements).toEqual([
    { accountId, quoteId, deadline: expect.any(Number), outcome: { kind: 'verified', ...counts } },
  ]);
});

test('older displayed instructions cannot obtain a quote or start a hold, even with the same task', async () => {
  const f = await approved(async () => verified);
  const promptFingerprint = await inferencePromptFingerprint(inferencePrompt(task) + '\n');
  await expect(f.service.quote(f.viewer, { task, promptFingerprint })).rejects.toMatchObject({
    code: 'precondition_failed',
  });
  await expect(f.service.run(f.viewer, { ...f.approval, promptFingerprint })).rejects.toMatchObject({
    code: 'precondition_failed',
  });
  expect(f.quotes).toHaveLength(1);
  expect(f.reservations).toHaveLength(0);
  expect(f.calls).toHaveLength(0);
});

test('the approval binds equal-length changes in item text and preserves its original output limit', async () => {
  const f = await approved(async () => ({ ...verified, text: null }));
  const changed = { ...task, items: [{ ...task.items[0]!, excerpt: 'A missing map' }] };
  const service = hostedInference({ ...f.meter, maxOutputTokens: 512 }, f.send);
  const promptFingerprint = await inferencePromptFingerprint(inferencePrompt(changed));
  await expect(service.run(f.viewer, { ...f.approval, task: changed, promptFingerprint })).rejects.toMatchObject({
    code: 'idempotency_conflict',
  });
  expect(f.calls).toHaveLength(0);
  const answer = await service.run(f.viewer, f.approval);
  expect(answer).toMatchObject({ replayed: false, text: null, receipt: { status: 'captured' } });
  expect(f.calls[0]!.maxOutputTokens).toBe(256);
  expect(f.reservations[1]).toEqual({
    accountId,
    authnEpoch: f.viewer.authnEpoch,
    deadline: f.viewer.job.deadline,
    quoteId,
    requestHash: f.quotes[0]!.requestHash,
    authorizedMaximum: f.approval.authorizedMaximum,
    idempotencyKey: f.approval.idempotencyKey,
  });
  expect(JSON.stringify(f.quotes)).not.toContain(task.request);
  expect(f.settlements[0]!.outcome).toEqual({ kind: 'verified', ...counts });
});

test('disconnect after reservation but before dispatch releases the unspent hold', async () => {
  const f = await approved(async () => verified);
  const caller = new AbortController();
  const reserve = f.meter.reserve;
  f.meter.reserve = async (input) => {
    const reservation = await reserve(input);
    caller.abort();
    return reservation;
  };
  const canceled = { ...f.viewer, job: { ...f.viewer.job, signal: caller.signal } };
  const answer = await f.service.run(canceled, f.approval);
  expect(answer).toMatchObject({ text: null, receipt: { status: 'released', cost: '0' } });
  expect(f.calls).toHaveLength(0);
  expect(f.settlements.map(({ outcome }) => outcome)).toEqual([{ kind: 'failed' }]);
});

test('ambiguous provider usage and a lost response retain the hold without redispatch', async () => {
  const outcomes: InferenceProvider[] = [
    async () => ({ kind: 'uncertain', raw: 'unverified usage' }),
    async () => {
      throw new Error('Lost reply with private details');
    },
  ];
  for (const provider of outcomes) {
    const f = await approved(provider);
    const answer = await f.service.run(f.viewer, f.approval);
    expect(answer).toMatchObject({ replayed: false, text: null, receipt: { status: 'uncertain', cost: null } });
    expect(await f.service.run(f.viewer, f.approval)).toEqual({ ...answer, replayed: true });
    expect(f.calls).toHaveLength(1);
    expect(f.settlements.map(({ outcome }) => outcome)).toEqual([{ kind: 'uncertain' }]);
  }
});

test('a lost settlement acknowledgement yields a pending receipt, then the charge alone on replay', async () => {
  const f = await approved(async () => verified);
  const commit = f.meter.settle;
  f.meter.settle = async (input) => {
    await commit(input);
    throw new ProblemError('dependency_unavailable');
  };
  const pending = await f.service.run(f.viewer, f.approval);
  expect(pending).toMatchObject({ replayed: false, text: null, receipt: { status: 'reserved', cost: null } });
  const replay = await f.service.run(f.viewer, f.approval);
  expect(replay).toMatchObject({ replayed: true, text: null, receipt: { status: 'captured', cost: '300' } });
  expect(f.calls).toHaveLength(1);
  expect(f.settlements).toHaveLength(1);
});

test('an access outage after capture withholds the answer and keeps the confirmed charge', async () => {
  const f = await approved(async () => verified);
  const settle = f.meter.settle;
  f.meter.settle = async (input) => {
    const receipt = await settle(input);
    f.meter.canReturnAnswer = async () => {
      throw new ProblemError('dependency_unavailable');
    };
    return receipt;
  };
  const result = await f.service.run(f.viewer, f.approval);
  expect(result).toMatchObject({ replayed: false, text: null, receipt: { quoteId, status: 'captured', cost: '300' } });
});
