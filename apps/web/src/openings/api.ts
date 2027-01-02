import {
  OPENING_BODY_LIMIT,
  isOpeningCommand,
  isOpeningPage,
  isOpeningQuery,
  openingReceiptSchema,
  type OpeningCommand,
  type OpeningPage,
  type OpeningQuery,
  type OpeningReceipt,
} from '@rezics/openings';
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { Value } from 'typebox/value';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import { parseRetryAfterDeadline } from '../kernel/retry-after';
import { problemCode } from '../kernel/problem-code';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { MediaProblem } from '../media/kernel';
import { recordPageReadCacheControl } from '../security/page-cache';
import type { SessionEnv } from '../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';

export type Viewer = { accountId: string; csrf: string };
export type Failure = 'missing' | 'denied' | 'conflict' | 'invalid' | 'cursor' | 'unavailable' | 'uncertain';
export type Outcome<T> =
  | { ok: true; value: T }
  | { ok: false; reason: Failure; duplicateStandingId?: string; delay?: number };
const fail = (reason: Failure) => ({ ok: false, reason }) as const;
const id = v.pipe(v.string(), v.uuid());
const read = v.strictObject({ accountId: id, query: v.custom<OpeningQuery>(isOpeningQuery) });
const write = v.strictObject({ accountId: id, key: id, command: v.custom<OpeningCommand>(isOpeningCommand) });

const connect = createServerOnlyFn(async (accountId: string) => {
  const request = getRequest();
  setResponseHeader('cache-control', 'private, no-store');
  recordPageReadCacheControl(request, 'private, no-store');
  if (!hasKernelOrigin()) return fail('unavailable');
  try {
    await prepareSession(request, env as Partial<SessionEnv>);
  } catch (error) {
    return fail(error instanceof MediaProblem && error.problem.status === 403 ? 'denied' : 'unavailable');
  }
  if ((sessionSubject(request) ?? null) !== accountId) return fail('denied');
  const credential = viewerCredential(request);
  if (!credential) return fail('denied');
  if (
    request.method === 'POST' &&
    (!requestCsrfToken(request) || requestCsrfToken(request) !== request.headers.get('x-csrf-token'))
  )
    return fail('denied');
  return {
    ok: true as const,
    client: kernelClient(undefined, credential),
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

export const readOpenings = createServerFn({ method: 'GET', strict: false })
  .validator((value: unknown) => v.parse(read, value))
  .handler(async ({ data: { accountId, query } }): Promise<Outcome<OpeningPage>> => {
    const session = await connect(accountId);
    if (!session.ok) return session;
    try {
      const result = await session.client.openings.get({ query, fetch: session.fetch });
      if (
        query.cursor &&
        ((result.status === 400 && problemCode(result.error) === 'invalid_cursor') ||
          (result.status === 409 && problemCode(result.error) === 'stale_cursor'))
      )
        return fail('cursor');
      if (result.status !== 200 || result.error) return refusal(result.status);
      if (!isOpeningPage(result.data, query)) return fail('unavailable');
      return { ok: true, value: result.data };
    } catch (error) {
      return fail(isPlatformClosedError(error) ? 'denied' : 'unavailable');
    }
  });

const command = createServerFn({ method: 'POST', strict: false })
  .validator((value: unknown) => v.parse(write, value))
  .handler(async ({ data }): Promise<Outcome<OpeningReceipt>> => {
    const session = await connect(data.accountId);
    if (!session.ok) return session;
    const action = data.command;
    const result = await session.client.openings.post(action, {
      headers: { 'idempotency-key': JSON.stringify(data.key) },
      fetch: session.fetch,
    });
    if (action.kind === 'saveStanding' && result.status === 409 && result.error) {
      const conflict = v.safeParse(
        v.object({ code: v.literal('conflict'), duplicateStandingId: id }),
        result.error.value,
      );
      if (conflict.success && conflict.output.duplicateStandingId !== action.standingId)
        return { ok: false, reason: 'conflict', duplicateStandingId: conflict.output.duplicateStandingId };
    }
    if (result.error || result.status !== 200) {
      const failure = refusal(result.status, true);
      const now = Date.now();
      const retry = parseRetryAfterDeadline(result.response.headers.get('retry-after'), now);
      const delay = retry === undefined ? (result.status === 429 ? 30_000 : 0) : retry - now;
      return delay > 0 ? { ...failure, delay } : failure;
    }
    const expected = 'id' in action ? action.id : 'standingId' in action ? action.standingId : undefined;
    if (!Value.Check(openingReceiptSchema, result.data) || (expected && expected !== result.data.id))
      return fail('uncertain');
    return { ok: true, value: result.data };
  });

export async function sendOpening(
  viewer: Viewer,
  key: string,
  action: OpeningCommand,
  signal: AbortSignal,
): Promise<Outcome<OpeningReceipt>> {
  if (!isOpeningCommand(action) || new TextEncoder().encode(JSON.stringify(action)).length > OPENING_BODY_LIMIT)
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
