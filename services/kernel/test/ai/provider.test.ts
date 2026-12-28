import { expect, test } from 'bun:test';
import { inputTokenCeiling, openAIProvider } from '../../src/ai/provider.ts';

const prompt = 'Return one JSON object.\n"夜明け" 🌅';
const input = {
  model: 'gpt-5.4-mini-2026-03-17',
  prompt,
  maxInputTokens: inputTokenCeiling(prompt),
  maxOutputTokens: 256,
  signal: new AbortController().signal,
  requestId: '00000000-0000-7000-8000-000000000001',
};
const text = '{"title":"Dawn"}';
const message = {
  type: 'message',
  role: 'assistant',
  status: 'completed',
  content: [{ type: 'output_text', text }],
};
const usage = (i: number, o: number) => ({ input_tokens: i, output_tokens: o, total_tokens: i + o });
const receipt = {
  object: 'response',
  model: input.model,
  status: 'completed',
  service_tier: 'default',
  usage: { ...usage(23, 12), output_tokens_details: { reasoning_tokens: 4 } },
  output: [{ type: 'reasoning' }, message],
};
const measured = { kind: 'verified', inputTokens: 23, outputTokens: 12 };
const headers = { 'content-type': 'application/json' };

function provider(send: (request: Request) => Response | Promise<Response>) {
  return openAIProvider('fixture-only', (async (url, init) => send(new Request(url, init))) as typeof fetch);
}

test('one bounded request carries the task and opaque trace ID, without account context or tools', async () => {
  const calls: Request[] = [];
  const run = provider((request) => {
    calls.push(request);
    return Response.json(receipt);
  });
  const privateInput = { ...input, accountId: 'other', endpoint: 'https://other.example' };
  expect(await run(privateInput)).toEqual({ ...measured, text });
  expect(calls).toHaveLength(1);
  const request = calls[0]!;
  expect(request.url).toBe('https://api.openai.com/v1/responses');
  expect(request.method).toBe('POST');
  expect(request.redirect).toBe('error');
  expect(request.headers.get('authorization')).toBe('Bearer fixture-only');
  expect(request.headers.get('x-client-request-id')).toBe(input.requestId);
  const body = await request.text();
  expect(input.maxInputTokens).toBeGreaterThan(Buffer.byteLength(body));
  expect(JSON.parse(body)).toEqual({
    model: input.model,
    input: prompt,
    max_output_tokens: 256,
    text: { format: { type: 'json_object' } },
    service_tier: 'default',
    store: false,
    stream: false,
    truncation: 'disabled',
    tools: [],
  });
});

test('invalid admission or cancellation before dispatch can release the reservation', async () => {
  let calls = 0;
  const run = provider(() => {
    calls++;
    return Response.json(receipt);
  });
  for (const change of [
    { model: 'gpt-5.4-mini' },
    { maxInputTokens: input.maxInputTokens - 1 },
    { maxOutputTokens: 15 },
    { requestId: 'unsafe\nheader' },
    { prompt: 'JSON' + '界'.repeat(350_000), maxInputTokens: 2_000_000 },
    { signal: AbortSignal.abort() },
  ])
    expect(await run({ ...input, ...change })).toEqual({ kind: 'failed' });
  expect(calls).toBe(0);
});

test('verification survives refusal, truncation, and unusable generated text', async () => {
  for (const change of [
    { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } },
    { output: [{ ...message, content: [{ type: 'refusal', refusal: 'Declined' }] }] },
    { output: [message, message] },
    { output: [{ ...message, status: 'incomplete' }] },
    ...['{"a":1,"a":2}', '[]', '{"answer":', '{"value":"fixture-only"}'].map((value) => ({
      output: [{ ...message, content: [{ type: 'output_text', text: value }] }],
    })),
  ]) {
    const run = provider(() => Response.json({ ...receipt, ...change }));
    expect(await run(input)).toEqual({ ...measured, text: null });
  }
  const inputOnly = provider(() => Response.json({ ...receipt, status: 'failed', usage: usage(23, 0), output: [] }));
  expect(await inputOnly(input)).toEqual({ ...measured, outputTokens: 0, text: null });
});

test('wrong snapshot, nonterminal status or conflicting usage cannot settle a reservation', async () => {
  for (const change of [
    { model: 'other-2026-03-17' },
    { service_tier: 'priority' },
    { status: 'in_progress' },
    { usage: null },
    { usage: usage(input.maxInputTokens + 1, 12) },
    { usage: usage(23, input.maxOutputTokens + 1) },
    { usage: usage(23, 1.5) },
    { usage: { ...usage(23, 12), output_tokens_details: { reasoning_tokens: 13 } } },
    { usage: { ...usage(23, 12), total_tokens: 24 } },
  ]) {
    const run = provider(() => Response.json({ ...receipt, ...change }));
    expect(await run(input)).toEqual({ kind: 'uncertain' });
  }
});

test('only a known rejection releases funds, and ambiguous transport failures are never retried', async () => {
  const rejected = { error: { type: 'invalid_request_error', code: 'invalid_api_key' } };
  const deny = provider(() => Response.json(rejected, { status: 401 }));
  expect(await deny(input)).toEqual({ kind: 'failed' });
  const unused = provider(() => Response.json({ ...receipt, status: 'failed', usage: usage(0, 0), output: [] }));
  expect(await unused(input)).toEqual({ kind: 'failed' });
  for (const send of [
    () => Response.json(rejected, { status: 500 }),
    () => Response.json({ error: { type: 'unknown' } }, { status: 400 }),
    () => Response.json({ ...rejected, usage: receipt.usage }, { status: 401 }),
    () => Response.redirect('https://other.example/'),
    () => new Response(JSON.stringify(receipt).replace('{', '{"usage":null,'), { headers }),
    () => new Response(JSON.stringify(receipt), { headers: { ...headers, 'content-length': '9999999' } }),
    () => Promise.reject(new Error(prompt)),
  ]) {
    let calls = 0;
    const run = provider(() => {
      calls++;
      return send();
    });
    expect(await run(input)).toEqual({ kind: 'uncertain' });
    expect(calls).toBe(1);
  }
});

test('a partial read cannot settle after cancellation or crossing the decoded byte limit', async () => {
  for (const abort of [true, false]) {
    const controller = new AbortController();
    let cancelled = false;
    const run = provider(() => {
      const body = new ReadableStream({
        start(stream) {
          stream.enqueue(new TextEncoder().encode(JSON.stringify(receipt)));
        },
        pull(stream) {
          if (abort) controller.abort();
          else stream.enqueue(new Uint8Array(512 * 1024).fill(32));
        },
        cancel() {
          cancelled = true;
        },
      });
      return new Response(body, { headers });
    });
    expect(await run({ ...input, signal: controller.signal })).toEqual({ kind: 'uncertain' });
    expect(cancelled).toBe(true);
  }
});
