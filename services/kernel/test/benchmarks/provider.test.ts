import { expect, test } from 'bun:test';
import { benchmarkOptions } from '../../src/benchmarks/availability.ts';
import { createBenchmarkRunner } from '../../src/benchmarks/provider.ts';

const accountId = '00000000-0000-7000-8000-000000000001';
const releaseId = '00000000-0000-7000-8000-000000000002';
const provider = 'Example';
const endpoint = 'https://models.example.test/v1/chat/completions';
const config = {
  releaseId,
  provider,
  outputType: 'text',
  endpoint,
  model: 'example-1',
  keyEnv: 'KERNEL_BENCHMARK_KEY_EXAMPLE',
  inputUsdPerMillion: 2,
  outputUsdPerMillion: 8,
  maxCostUsd: 0.1,
};
const request = { accountId, releaseId, provider, prompt: 'Read this work.' };
const env = (entries: unknown[]) => ({
  KERNEL_BENCHMARK_ACCOUNTS: accountId,
  KERNEL_BENCHMARK_PROVIDERS: JSON.stringify(entries),
  KERNEL_BENCHMARK_KEY_EXAMPLE: 'fixture-only',
});
const chat = (content: string) => ({
  model: config.model,
  choices: [{ finish_reason: 'stop', message: { content } }],
  usage: { prompt_tokens: 11, completion_tokens: 4 },
});

test('only the task reaches the model and a separate judge measures its own work', async () => {
  const judge = { ...config, model: 'judge-2', provider: 'Judge', outputUsdPerMillion: 12 };
  const requests: Request[] = [];
  const adapter = createBenchmarkRunner(
    () => env([config, judge]),
    async (incoming) => {
      requests.push(incoming);
      if (requests.length === 1) return Response.json(chat('8'));
      return Response.json({ ...chat('{"score":0.75,"explanation":"Matches the tone."}'), model: judge.model });
    },
  );
  expect(benchmarkOptions(accountId, env([config, judge]))).toEqual([
    { releaseId, provider, outputType: 'text' },
    { releaseId, provider: 'Judge', outputType: 'text' },
  ]);
  const settings = { temperature: 0.2, maxTokens: 256 };
  const withPrivateFields = {
    ...request,
    settings,
    reviewer: 'private',
    ratings: [6, 9],
    endpoint: 'https://other.test',
  };
  const result = await adapter.runBenchmarkModel(withPrivateFields);
  expect(result).toMatchObject({
    output: '8',
    provider,
    settings,
    inputTokens: 11,
    outputTokens: 4,
    costUsd: 0.000054,
  });
  expect(result.durationMs).toBeGreaterThanOrEqual(0);
  const rubric = 'Assess the tone.';
  const decision = await adapter.judgeBenchmarkOutput({ ...request, provider: 'Judge', output: result.output, rubric });
  expect(decision).toMatchObject({ output: 'Matches the tone.', score: 0.75, provider: 'Judge', costUsd: 0.00007 });
  expect(requests).toHaveLength(2);
  const first = requests[0]!;
  expect(first.url).toBe(endpoint);
  expect(first.redirect).toBe('error');
  expect(first.headers.get('authorization')).toBe('Bearer fixture-only');
  expect(await first.json()).toEqual({
    model: config.model,
    messages: [{ role: 'user', content: request.prompt }],
    temperature: 0.2,
    max_tokens: 256,
  });
  const second = (await requests[1]!.json()) as { messages: { role: string; content: string }[] };
  expect(second.messages[0]?.role).toBe('system');
  expect(JSON.parse(second.messages[1]!.content)).toEqual({ prompt: request.prompt, rubric, output: result.output });
});

test('account, mapping, settings, cancellation and budget checks prevent paid dispatch', async () => {
  let current: Record<string, string> = {};
  let calls = 0;
  const adapter = createBenchmarkRunner(
    () => current,
    async () => {
      calls++;
      return Response.json(chat('8'));
    },
  );
  const run = adapter.runBenchmarkModel;
  expect(benchmarkOptions(accountId, current)).toBeNull();
  current = env([config]);
  expect(benchmarkOptions(releaseId, current)).toBeNull();
  await expect(run({ ...request, accountId: releaseId })).rejects.toMatchObject({ code: 'forbidden' });
  await expect(run({ ...request, releaseId: accountId })).rejects.toMatchObject({ code: 'not_configured' });
  await expect(run({ ...request, provider: 'Another' })).rejects.toMatchObject({ code: 'not_configured' });
  await expect(run({ ...request, settings: { maxTokens: 4097 } })).rejects.toMatchObject({ code: 'invalid_request' });
  await expect(run({ ...request, signal: AbortSignal.abort('private') })).rejects.toMatchObject({ code: 'aborted' });
  current = env([{ ...config, maxCostUsd: 0.001 }]);
  await expect(run(request)).rejects.toMatchObject({ code: 'budget_exceeded' });
  current = env([{ ...config, releaseId: '00000000-0000-4000-8000-000000000002' }]);
  expect(benchmarkOptions(accountId, current)).toEqual([]);
  current = env([config, { ...config, model: 'ambiguous' }]);
  await expect(run(request)).rejects.toMatchObject({ code: 'not_configured' });
  current = env([config]);
  delete current.KERNEL_BENCHMARK_KEY_EXAMPLE;
  await expect(run(request)).rejects.toMatchObject({ code: 'not_configured' });
  expect(calls).toBe(0);
});

test('a media result must be a stable URL on the configured origin', async () => {
  const mediaOrigin = 'https://media.example.test';
  const video = {
    releaseId,
    provider,
    outputType: 'video',
    endpoint: 'https://example.test/video',
    model: 'video-1',
    keyEnv: config.keyEnv,
    maxCostUsd: 0.2,
    costUsd: 0.15,
    mediaOrigin,
  };
  let url = mediaOrigin + '/clip.mp4';
  const adapter = createBenchmarkRunner(
    () => env([video]),
    async () => Response.json({ data: [{ url }] }),
  );
  const run = () => adapter.runBenchmarkModel({ ...request, outputType: 'video' });
  await expect(run()).resolves.toMatchObject({ output: url, inputTokens: null, outputTokens: null, costUsd: 0.15 });
  for (url of ['https://other.test/a', mediaOrigin + '/clip.mp4?token=private', 'https://user@media.example.test/a']) {
    await expect(run()).rejects.toMatchObject({ code: 'invalid_response' });
  }
});

test('failed, incomplete or ambiguous responses never publish scores or trigger a second charge', async () => {
  let reply = new Response('private diagnostic', { status: 429 });
  let calls = 0;
  const adapter = createBenchmarkRunner(
    () => env([config]),
    async () => {
      calls++;
      return reply;
    },
  );
  await expect(adapter.runBenchmarkModel(request)).rejects.toMatchObject({
    code: 'unavailable',
    message: 'The benchmark provider could not complete the request.',
  });
  expect(calls).toBe(1);
  for (const incomplete of [
    { ...chat('8'), model: 'other-release' },
    { ...chat('8'), usage: undefined },
    chat('x'.repeat(16_001)),
    { ...chat('8'), extra: 'x'.repeat(128 * 1024) },
  ]) {
    reply = Response.json(incomplete);
    await expect(adapter.runBenchmarkModel(request)).rejects.toMatchObject({ code: 'invalid_response' });
  }
  for (const invalid of [
    '{"score":0,"score":1,"explanation":"Ambiguous."}',
    '{"score":2,"explanation":"Off scale."}',
  ]) {
    reply = Response.json(chat(invalid));
    await expect(adapter.judgeBenchmarkOutput({ ...request, output: '8', rubric: 'Tone' })).rejects.toMatchObject({
      code: 'invalid_response',
    });
  }
});
