import { expect, test } from 'bun:test';
import { benchmarkOptions } from '../../src/benchmarks/availability.ts';
import {
  createBenchmarkRunner,
  type Reserve,
  type SponsorQuote,
  type SponsorUsage,
} from '../../src/benchmarks/provider.ts';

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
  KERNEL_BENCHMARK_SPONSOR: 'operator',
  KERNEL_BENCHMARK_ACCOUNTS: accountId,
  KERNEL_BENCHMARK_PROVIDERS: JSON.stringify(entries),
  KERNEL_BENCHMARK_KEY_EXAMPLE: 'fixture-only',
});
const chat = (content: string) => ({
  model: config.model,
  choices: [{ finish_reason: 'stop', message: { content } }],
  usage: { prompt_tokens: 11, completion_tokens: 4 },
});

function sponsor() {
  type Leg = { quote: SponsorQuote; settled?: SponsorUsage | null };
  const legs: Leg[] = [];
  const reserve: Reserve = async (quote) => {
    const leg: Leg = { quote };
    legs.push(leg);
    return async (usage) => {
      if ('settled' in leg) throw new Error('Duplicate settlement');
      leg.settled = usage;
    };
  };
  return { legs, reserve };
}

test('only the task reaches the model and a separate judge measures its own work', async () => {
  const judge = { ...config, model: 'judge-2', provider: 'Judge', outputUsdPerMillion: 12 };
  const requests: Request[] = [];
  const { legs, reserve } = sponsor();
  const adapter = createBenchmarkRunner(
    () => env([config, judge]),
    async (incoming) => {
      requests.push(incoming);
      if (requests.length === 1) return Response.json(chat('8'));
      return Response.json({ ...chat('{"score":0.75,"explanation":"Matches the tone."}'), model: judge.model });
    },
    reserve,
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
  expect(legs).toHaveLength(2);
  const first = requests[0]!;
  expect(first.url).toBe(endpoint);
  expect(first.redirect).toBe('error');
  expect(first.headers.get('authorization')).toBe('Bearer fixture-only');
  const maxInput = Buffer.byteLength(await first.clone().text()) + 256;
  expect(legs[0]).toEqual({
    quote: {
      requestId: first.headers.get('X-Client-Request-Id'),
      accountId,
      releaseId,
      provider,
      model: config.model,
      outputType: 'text',
      maxInput,
      maxOutput: 256,
      inputPicoUsd: 2_000_000n,
      outputPicoUsd: 8_000_000n,
      maximumPicoUsd: BigInt(maxInput) * 2_000_000n + 256n * 8_000_000n,
      dailyPicoUsd: null,
      accountDailyPicoUsd: null,
    },
    settled: { inputTokens: 11, outputTokens: 4 },
  });
  expect(legs[0]!.quote.requestId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(legs[1]!.quote.requestId).not.toBe(legs[0]!.quote.requestId);
  expect(legs[1]).toMatchObject({
    quote: {
      requestId: requests[1]!.headers.get('X-Client-Request-Id'),
      model: judge.model,
      outputPicoUsd: 12_000_000n,
    },
    settled: { inputTokens: 11, outputTokens: 4 },
  });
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
  const { legs, reserve } = sponsor();
  const adapter = createBenchmarkRunner(
    () => current,
    async () => {
      calls++;
      return Response.json(chat('8'));
    },
    reserve,
  );
  const run = adapter.runBenchmarkModel;
  expect(benchmarkOptions(accountId, current)).toBeNull();
  for (const settings of [
    { KERNEL_BENCHMARK_SPONSOR: 'account' },
    { KERNEL_BENCHMARK_DAILY_USD: '0' },
    { KERNEL_BENCHMARK_DAILY_USD: '1e3' },
    { KERNEL_BENCHMARK_ACCOUNT_DAILY_USD: '0.0000000000001' },
    { KERNEL_BENCHMARK_ACCOUNT_DAILY_USD: '1000000.000000000001' },
  ]) {
    current = { ...env([config]), ...settings };
    expect(benchmarkOptions(accountId, current)).toBeNull();
    await expect(run(request)).rejects.toMatchObject({ code: 'forbidden' });
  }
  for (const extra of [{ inputUsdPerMillion: 1e-7 }, { outputUsdPerMillion: 0.1234567 }, { maxCostUsd: 1e-13 }]) {
    current = env([{ ...config, ...extra }]);
    expect(benchmarkOptions(accountId, current)).toEqual([]);
    await expect(run(request)).rejects.toMatchObject({ code: 'not_configured' });
  }
  current = { ...env([config]), KERNEL_BENCHMARK_ACCOUNT_DAILY_USD: '0.000000000001' };
  await expect(run(request)).rejects.toMatchObject({ code: 'budget_exceeded' });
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
  expect(legs).toHaveLength(0);
});

test('only confirmed cancellation before sending releases an exact code reservation', async () => {
  const code = { ...config, outputType: 'code', inputUsdPerMillion: 0.000001, outputUsdPerMillion: 0.000003 };
  const { legs, reserve } = sponsor();
  const controller = new AbortController();
  let sends = 0;
  let attempts = 0;
  const adapter = createBenchmarkRunner(
    () => ({
      ...env([code]),
      KERNEL_BENCHMARK_DAILY_USD: '1000000',
      KERNEL_BENCHMARK_ACCOUNT_DAILY_USD: '999999.000000000001',
    }),
    async () => {
      sends++;
      throw new Error('Private gateway detail');
    },
    async (quote) => {
      attempts++;
      if (attempts === 1) throw new Error('Private reservation detail');
      const settle = await reserve(quote);
      if (attempts === 2) controller.abort('private');
      return settle;
    },
  );
  const run = (signal?: AbortSignal) => adapter.runBenchmarkModel({ ...request, outputType: 'code', signal });
  await expect(run()).rejects.toMatchObject({ code: 'unavailable' });
  await expect(run(controller.signal)).rejects.toMatchObject({ code: 'aborted' });
  expect(sends).toBe(0);
  expect(legs[0]).toMatchObject({
    quote: {
      outputType: 'code',
      inputPicoUsd: 1n,
      outputPicoUsd: 3n,
      dailyPicoUsd: 1_000_000_000_000_000_000n,
      accountDailyPicoUsd: 999_999_000_000_000_001n,
    },
    settled: null,
  });
  await expect(run()).rejects.toMatchObject({
    code: 'unavailable',
    message: 'The benchmark provider could not complete the request.',
  });
  expect(sends).toBe(1);
  expect(legs).toHaveLength(2);
  expect(legs[1]).not.toHaveProperty('settled');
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
  const { legs, reserve } = sponsor();
  const image = { ...video, outputType: 'image', costUsd: 1e-12, maxCostUsd: 1e-12 };
  expect(benchmarkOptions(accountId, env([{ ...image, costUsd: 1e-13 }]))).toEqual([]);
  const adapter = createBenchmarkRunner(
    () => env([video, image]),
    async () => Response.json({ data: [{ url }] }),
    reserve,
  );
  await adapter.runBenchmarkModel({ ...request, outputType: 'image' });
  expect(legs[0]).toMatchObject({
    quote: { outputType: 'image', maximumPicoUsd: 1n, inputPicoUsd: null, outputPicoUsd: null },
    settled: { inputTokens: null, outputTokens: null },
  });
  const run = () => adapter.runBenchmarkModel({ ...request, outputType: 'video' });
  await expect(run()).resolves.toMatchObject({ output: url, inputTokens: null, outputTokens: null, costUsd: 0.15 });
  for (url of ['https://other.test/a', mediaOrigin + '/clip.mp4?token=private', 'https://user@media.example.test/a']) {
    await expect(run()).rejects.toMatchObject({ code: 'invalid_response' });
  }
  expect(legs).toHaveLength(5);
  for (const leg of legs.slice(1))
    expect(leg).toMatchObject({
      quote: { outputType: 'video', maximumPicoUsd: 150_000_000_000n, maxInput: null, maxOutput: null },
      settled: { inputTokens: null, outputTokens: null },
    });
});

test('failed, incomplete or ambiguous responses never publish scores or trigger a second charge', async () => {
  let reply = new Response('private diagnostic', { status: 429 });
  let calls = 0;
  const { legs, reserve } = sponsor();
  const adapter = createBenchmarkRunner(
    () => env([config]),
    async () => {
      calls++;
      return reply;
    },
    reserve,
  );
  await expect(adapter.runBenchmarkModel(request)).rejects.toMatchObject({
    code: 'unavailable',
    message: 'The benchmark provider could not complete the request.',
  });
  expect(calls).toBe(1);
  for (const incomplete of [
    { ...chat('8'), model: 'other-release' },
    { ...chat('8'), usage: undefined },
    { ...chat('8'), usage: { prompt_tokens: 11, completion_tokens: 1025 } },
    { ...chat('8'), extra: 'x'.repeat(128 * 1024) },
  ]) {
    reply = Response.json(incomplete);
    await expect(adapter.runBenchmarkModel(request)).rejects.toMatchObject({ code: 'invalid_response' });
  }
  expect(legs).toHaveLength(5);
  expect(legs.every((leg) => !('settled' in leg))).toBe(true);
  for (const unusable of [chat('x'.repeat(16_001)), { ...chat('8'), choices: [] }]) {
    reply = Response.json(unusable);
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
  expect(calls).toBe(9);
  expect(legs).toHaveLength(9);
  for (const leg of legs.slice(5)) expect(leg.settled).toEqual({ inputTokens: 11, outputTokens: 4 });
});
