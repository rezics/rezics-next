import { duplicateReleaseIndex, reportOrigin } from '@rezics/document/benchmark-reports';
import {
  benchmarkCommandSchema,
  benchmarkPageSchema,
  benchmarkQuerySchema,
  type BenchmarkCommand,
  type BenchmarkPage,
  type BenchmarkQuery,
} from '@rezics/document/benchmarks';
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { Value } from 'typebox/value';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import { problemCode } from '../kernel/problem-code';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { MediaProblem } from '../media/kernel';
import { recordPageReadCacheControl } from '../security/page-cache';
import type { SessionEnv } from '../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';

export type Viewer = { accountId: string; csrf: string };
export type Failure = 'missing' | 'denied' | 'conflict' | 'invalid' | 'cursor' | 'unavailable' | 'uncertain';
type Outcome<T> = { ok: true; value: T } | { ok: false; reason: Failure; deferred?: true };
const fail = (reason: Failure) => ({ ok: false, reason }) as const;
const id = v.pipe(v.string(), v.uuid());
const receipt = v.strictObject({ id });
const read = v.strictObject({
  accountId: v.nullable(id),
  continueEmpty: v.optional(v.boolean()),
  query: v.custom<BenchmarkQuery>((value) => Value.Check(benchmarkQuerySchema, value)),
});
const write = v.strictObject({
  accountId: id,
  key: id,
  command: v.custom<BenchmarkCommand>((value) => Value.Check(benchmarkCommandSchema, value)),
});

const connect = createServerOnlyFn(async (accountId: string | null) => {
  const request = getRequest();
  setResponseHeader('cache-control', 'private, no-store');
  recordPageReadCacheControl(request, 'private, no-store');
  if (!hasKernelOrigin()) return fail('unavailable');
  try {
    const guarded = request.method === 'GET' && request.headers.has('x-csrf-token');
    if (await prepareSession(request, env as Partial<SessionEnv>, { refresh: !guarded })) return fail('denied');
    if (
      guarded &&
      (request.headers.has('authorization') ||
        !accountId ||
        !requestCsrfToken(request) ||
        requestCsrfToken(request) !== request.headers.get('x-csrf-token'))
    )
      return fail('denied');
  } catch (error) {
    return fail(error instanceof MediaProblem && error.problem.status === 403 ? 'denied' : 'unavailable');
  }
  if ((sessionSubject(request) ?? null) !== accountId) return fail('denied');
  const credential = viewerCredential(request);
  if (accountId && !credential) return fail('denied');
  if (
    request.method === 'POST' &&
    (!accountId || !requestCsrfToken(request) || requestCsrfToken(request) !== request.headers.get('x-csrf-token'))
  )
    return fail('denied');
  return {
    ok: true as const,
    client: kernelClient(undefined, accountId && credential ? credential : undefined),
    fetch: { signal: request.signal, cache: 'no-store' as const, redirect: 'manual' as const },
  };
});

function refusal(status: number, mutation = false) {
  if (status === 401 || status === 403) return fail('denied');
  if (status === 404 || status === 410) return fail('missing');
  if (status === 409 || status === 412) return fail('conflict');
  if ([400, 413, 422].includes(status)) return fail('invalid');
  return fail(mutation ? 'uncertain' : 'unavailable');
}

export const readBenchmarks = createServerFn({ method: 'GET', strict: false })
  .validator((value: unknown) => v.parse(read, value))
  .handler(async ({ data: { accountId, query: first, continueEmpty } }): Promise<Outcome<BenchmarkPage>> => {
    const session = await connect(accountId);
    if (!session.ok) return session;
    const signal = AbortSignal.any([session.fetch.signal, AbortSignal.timeout(10_000)]);
    const inspect = async (query: BenchmarkQuery): Promise<Outcome<BenchmarkPage>> => {
      signal.throwIfAborted();
      const result = await session.client.benchmarks.get({ query, fetch: { ...session.fetch, signal } });
      if (
        result.status !== 200 &&
        result.response?.headers.has('Retry-After') &&
        result.status !== 401 &&
        result.status !== 403
      )
        return fail('unavailable');
      if (
        query.cursor &&
        ((result.status === 400 && problemCode(result.error) === 'invalid_cursor') ||
          (result.status === 409 && problemCode(result.error) === 'stale_cursor'))
      )
        return fail('cursor');
      if (result.status !== 200 || result.error) return refusal(result.status);
      if (!Value.Check(benchmarkPageSchema, result.data)) return fail('unavailable');
      const page: BenchmarkPage = result.data;
      if (query.mine || page.receipts) {
        if (
          !accountId ||
          !query.mine ||
          query.view !== 'reports' ||
          !page.receipts ||
          !page.reports ||
          page.reports.length ||
          page.comparison ||
          page.detail ||
          page.items.length ||
          page.providers.length
        )
          return fail('unavailable');
        return { ok: true, value: page };
      }
      if (query.view === 'reports') {
        const reports = page.reports;
        if (
          !reports ||
          page.detail ||
          page.items.length ||
          page.providers.length ||
          reports.some(
            (r) =>
              (r.visibility === 'private' && (!accountId || !r.owned)) ||
              (query.subjectId && query.subjectId !== r.subjectId) ||
              (query.releaseId && !r.results.some((item) => item.releaseId === query.releaseId)) ||
              r.origin !== reportOrigin(r) ||
              duplicateReleaseIndex(r.results) !== -1,
          )
        )
          return fail('unavailable');
        if (
          query.id &&
          (reports.length !== (query.against ? 2 : 1) ||
            reports[0]?.id !== query.id ||
            reports[1]?.id !== query.against ||
            page.nextCursor)
        )
          return fail('missing');
        if (!!query.against !== !!page.comparison) return fail('unavailable');
        return { ok: true, value: page };
      }
      if (page.reports || page.comparison) return fail('unavailable');
      if (page.detail?.id !== query.id) return fail('missing');
      const detail = page.detail;
      if (
        detail &&
        (!detail.taskCount ||
          detail.tasks.length !== detail.taskCount ||
          detail.runs.some(
            (run) => !detail.tasks[run.task] || (query.releaseId && run.releaseId !== query.releaseId),
          ) ||
          detail.battles.some((battle) => !detail.tasks[battle.task]) ||
          (detail.visibility === 'private' && !detail.owned))
      )
        return fail('unavailable');
      if (query.subjectId && page.items.some((row) => row.subjectId !== query.subjectId)) return fail('unavailable');
      return { ok: true, value: page };
    };
    try {
      let query = first;
      const seen = new Set<string>();
      for (let i = 0; ; i++) {
        if (query.cursor) seen.add(query.cursor);
        const result = await inspect(query);
        if (!result.ok || !continueEmpty || first.id) return result;
        const page = result.value;
        if (!page.nextCursor) return result;
        if (seen.has(page.nextCursor)) return fail('unavailable');
        if (i === 3 || page.items.length || page.reports?.length || page.receipts?.length) return result;
        query = { ...first, cursor: page.nextCursor };
      }
    } catch (error) {
      return fail(isPlatformClosedError(error) ? 'denied' : 'unavailable');
    }
  });

const day = v.pipe(
  v.string(),
  v.isoDate(),
  v.check((value) => Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value),
);
const quantity = v.pipe(v.string(), v.regex(/^[0-9]{1,38}$/));
const usageRequest = v.strictObject({ accountId: id, before: v.exactOptional(day) });
const usagePage = v.strictObject({
  days: v.pipe(
    v.array(
      v.strictObject({
        day,
        calls: quantity,
        held: quantity,
        released: quantity,
        inputTokens: quantity,
        outputTokens: quantity,
        costPicoUsd: quantity,
        heldPicoUsd: quantity,
      }),
    ),
    v.maxLength(30),
  ),
  nextBefore: v.exactOptional(day),
});
export type BenchmarkUsagePage = v.InferOutput<typeof usagePage>;

export const readBenchmarkUsage = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(usageRequest, input))
  .handler(async ({ data: { accountId, before } }): Promise<Outcome<BenchmarkUsagePage>> => {
    const session = await connect(accountId);
    if (!session.ok) return session;
    try {
      const result = await session.client.accounts({ accountId }).benchmarks.usage.get({
        query: before ? { before } : {},
        fetch: session.fetch,
      });
      if (result.status !== 200 || result.error) return refusal(result.status);
      // A private aggregate cannot carry provider identities or individual blind-match records.
      const parsed = v.safeParse(usagePage, result.data);
      if (!parsed.success) return fail('unavailable');
      const { days, nextBefore } = parsed.output;
      let boundary = before;
      for (const row of days) {
        if (boundary && row.day >= boundary) return fail('unavailable');
        boundary = row.day;
      }
      if (nextBefore && (days.length !== 30 || nextBefore !== days.at(-1)?.day)) return fail('unavailable');
      return { ok: true, value: parsed.output };
    } catch (error) {
      return fail(isPlatformClosedError(error) ? 'denied' : 'unavailable');
    }
  });

const command = createServerFn({ method: 'POST', strict: false })
  .validator((value: unknown) => v.parse(write, value))
  .handler(async ({ data }): Promise<Outcome<{ id: string }>> => {
    const session = await connect(data.accountId);
    if (!session.ok) return session;
    const result = await session.client.accounts({ accountId: data.accountId }).benchmarks.post(data.command, {
      headers: { 'idempotency-key': JSON.stringify(data.key) },
      fetch: session.fetch,
    });
    if (result.error || result.status < 200 || result.status >= 300) {
      const outcome = refusal(result.status, true);
      return result.response?.headers.has('Retry-After') ? { ...outcome, deferred: true } : outcome;
    }
    const parsed = v.safeParse(receipt, result.data);
    if (!parsed.success || ('id' in data.command && data.command.id !== parsed.output.id)) return fail('uncertain');
    return { ok: true, value: parsed.output };
  });

export async function sendBenchmark(
  viewer: Viewer,
  key: string,
  action: BenchmarkCommand,
  signal: AbortSignal,
): Promise<Outcome<{ id: string }>> {
  if (
    !Value.Check(benchmarkCommandSchema, action) ||
    new TextEncoder().encode(JSON.stringify(action)).length > 1_048_576
  )
    return fail('invalid');
  try {
    return await command({
      data: { accountId: viewer.accountId, key, command: action },
      headers: { 'x-csrf-token': viewer.csrf },
      signal,
    });
  } catch (error) {
    return fail(isPlatformClosedError(error) ? 'denied' : 'uncertain');
  }
}
