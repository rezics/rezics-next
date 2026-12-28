import { inferencePrompt, inferencePromptFingerprint, type InferenceTask } from '@rezics/operations/inference';
import { PROBLEMS, PROBLEM_TYPE_BASE } from '@rezics/operations/problem';
import { expect, test } from 'bun:test';
import { quoteInference, runInference, type InferenceQuote } from '../src/inference.ts';
import { json, recordingClient } from './recording-client.ts';

test('an intermediary preserves the displayed prompt even when its own instructions differ', async () => {
  const task = { purpose: 'book_plan', ticket: '0001aabb', request: '詩集を探して' } satisfies InferenceTask;
  const prompt = inferencePrompt(task);
  const displayed = await inferencePromptFingerprint(prompt + '\n');
  const quote: InferenceQuote = {
    quoteId: crypto.randomUUID(),
    purpose: task.purpose,
    promptFingerprint: displayed,
    model: 'fixture-2026-01-01',
    assetId: 'credit',
    scale: 2,
    priceVersion: 'v1',
    inputPerMillion: '1000',
    outputPerMillion: '2000',
    maxInputTokens: 4096,
    maxOutputTokens: 512,
    maximum: '6',
    expiresAt: '2030-01-01T00:05:00.000Z',
  };
  const refusal = json(412, {
    ...PROBLEMS.precondition_failed,
    type: PROBLEM_TYPE_BASE + 'precondition_failed',
    code: 'precondition_failed',
    effect_status: 'not_applied',
    request_id: crypto.randomUUID(),
  });
  const { client, sent } = recordingClient([Response.json(quote), refusal, Response.json(quote)]);
  const offer = await quoteInference(client, task, { promptFingerprint: displayed });
  const approval = {
    task,
    promptFingerprint: offer.promptFingerprint,
    quoteId: offer.quoteId,
    authorizedMaximum: offer.maximum,
    idempotencyKey: crypto.randomUUID(),
  };
  const stale = { status: 412, code: 'precondition_failed', uncertain: false };
  await expect(runInference(client, approval)).rejects.toMatchObject(stale);
  expect(await sent[0]!.json()).toEqual({ task, promptFingerprint: displayed });
  expect(await sent[1]!.json()).toEqual({
    task,
    promptFingerprint: displayed,
    quoteId: quote.quoteId,
    authorizedMaximum: quote.maximum,
  });

  // A direct caller uses its own text and must refuse a different fingerprint in the response.
  await expect(quoteInference(client, task)).rejects.toMatchObject(stale);
  expect(await sent[2]!.json()).toEqual({ task, promptFingerprint: await inferencePromptFingerprint(prompt) });
});
