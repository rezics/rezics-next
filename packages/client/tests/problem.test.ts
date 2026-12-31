import { expect, test } from 'bun:test';
import { decodeKernelFailure } from '@rezics/client';
import { AgentError, rezicsAgent } from '@rezics/client/agent';
import { PROBLEMS, PROBLEM_TYPE_BASE, type ProblemCode } from '@rezics/operations/problem';
import { json, recordingClient } from './recording-client.ts';
import { agentAccount } from './agent-token.ts';

function problem(code: ProblemCode, effect_status: string) {
  return {
    ...PROBLEMS[code],
    code,
    type: PROBLEM_TYPE_BASE + code,
    effect_status,
    request_id: crypto.randomUUID(),
  };
}

test('only a matching native Problem can establish an effect, including when Eden reports 503', async () => {
  const body = { ...problem('deadline_exceeded', 'unknown'), progress: { revision: '7' } };
  const { client } = recordingClient([
    json(503, body, { 'retry-after': '7' }),
    json(503, { ...body, status: 500 }),
    json(503, { ...body, effect_status: 'pending' }),
    json(503, { ...body, code: 'not_found' }),
    Response.json(body, { status: 503 }),
    // Exhausting recordingClient throws from fetch: Eden returns a synthetic 503.
  ]);
  const read = async () => decodeKernelFailure(await client.subjects({ id: crypto.randomUUID() }).get());
  expect(await read()).toEqual({ kind: 'problem', status: 503, retryAfter: '7', problem: body });
  for (let i = 0; i < 3; i++) expect(await read()).toMatchObject({ kind: 'malformed', status: 503 });
  expect(await read()).toEqual({ kind: 'http', status: 503, retryAfter: null });
  expect(await read()).toEqual({ kind: 'transport', status: null, retryAfter: null });
});

test('an Agent write distinguishes a lost reply, delayed refusal and applied effect without reflecting private detail', async () => {
  const limited = { ...problem('rate_limited', 'not_applied'), detail: 'private text', selection: 'private extension' };
  const applied = problem('command_result_erased', 'applied');
  const replies = [null, json(429, limited, { 'retry-after': '15' }), json(410, applied)];
  const agent = rezicsAgent({
    origin: 'https://kernel.test',
    ...agentAccount(),
    access: 'draft',
    fetch: (async () => {
      const reply = replies.shift();
      if (!reply) throw new Error('private transport detail');
      return reply;
    }) as typeof fetch,
  });
  const input = { key: crypto.randomUUID(), subjectId: crypto.randomUUID(), title: 'Reading' };
  const write = async () => {
    try {
      await agent.call('knowledge_create_notebook', input);
    } catch (error) {
      if (!(error instanceof AgentError)) throw error;
      expect(error.message).not.toContain('private');
      expect(JSON.stringify(error)).not.toContain('private');
      return error;
    }
    throw new Error('Expected a write failure');
  };
  const lost = await write();
  expect(lost.toJSON()).toMatchObject({ code: 'transport', next: 'reconcile' });
  expect(lost.message).not.toContain('503');
  expect(lost.message).toContain('original key');
  const refused = await write();
  expect(refused.toJSON()).toMatchObject({
    code: 'rate_limited',
    status: 429,
    request_id: limited.request_id,
    retryAfterSeconds: 15,
    effect_status: 'not_applied',
    next: 'retry_same_request',
  });
  expect(refused.message).toContain('15 seconds');
  expect(refused.message).toContain(limited.request_id);
  expect(refused.cause).toMatchObject({ kind: 'problem', problem: limited });
  const known = await write();
  expect(known.toJSON()).toMatchObject({ effect_status: 'applied', next: 'read_state' });
  expect(known.message).toContain('without resubmitting');
  expect(known.cause).toMatchObject({ kind: 'problem', problem: applied });
});
