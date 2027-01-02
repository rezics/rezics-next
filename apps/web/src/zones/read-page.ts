import type { KernelClient } from '@rezics/client';
import { isPlatformClosedError, isPlatformClosedProblem } from '../kernel/platform-closed';
import { parseRetryAfterDeadline } from '../kernel/retry-after';
import type { ZonePageQuery, ZonePageReadProgress, ZonePageRequest, ZonePageResponse } from './appearance.ts';
import { acceptsEventWindows, isolatePublicZonePage, receiveZonePage, type ReceivedZonePage } from './receive.ts';
import { nextKernelSession, zoneKernelHeaders } from './session.ts';
import { validZoneCursor } from './visit.ts';

export type { ReceivedZonePage };

type ZoneRouteClient = {
  zones(input: { id: string }): {
    $readPage: {
      post(
        body: ZonePageRequest,
        options?: {
          fetch?: { signal: AbortSignal };
          query?: ZonePageQuery;
          headers?: { authorization?: string; [header: string]: string | undefined };
        },
      ): Promise<{
        status: number;
        data: ZonePageResponse | ZonePageReadProgress | null;
        error?: { value?: unknown } | null;
        response: Response;
      }>;
    };
  };
};

// A restart changes which opening window may be used for return links, even across later 202 responses.
export type ZoneWindow = { cursorRestarted?: true };

export type ZoneReadStatus =
  | { kind: 'preparing'; cursor?: string; retryAfter: string; deferred?: number }
  | { kind: 'unavailable'; retryCursor?: string; retryAfter: string }
  | { kind: 'missing'; listOrigin?: { id: string; locale: string; route: string; reader?: string } }
  | { kind: 'error' };

export type ZonePageOutcome = ZoneWindow & ({ kind: 'page'; page: ReceivedZonePage } | ZoneReadStatus);

function retryAfter(response: Response): string {
  return response.headers.get('retry-after') ?? '1';
}

function problemCode(result: { data: unknown; error?: { value?: unknown } | null }): string | undefined {
  const body = result.error?.value ?? result.data;
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return;
  const problem = body as Record<string, unknown>;
  return typeof problem.code === 'string' ? problem.code : undefined;
}

/**
 * Read the selected Zone page without loading its route, Subject frame or directory.
 * A stale cursor may restart once without resetting the four-continuation budget.
 */
export async function readZonePage(
  client: KernelClient,
  id: string,
  request: ZonePageRequest,
  options: {
    cursor?: ZonePageQuery['cursor'];
    followContinuations?: boolean;
    authorization?: string;
    kernelSession?: string;
    session?: boolean;
    signal?: AbortSignal;
  } = {},
): Promise<ZonePageOutcome> {
  // A stale session cannot replay a reader's cursor or open a Subject as an anonymous visitor.
  if (options.session && !options.authorization) return { kind: 'missing' };
  const zone = (client as unknown as ZoneRouteClient).zones({ id });
  const attempted = new Set<string>();
  let cursor = options.cursor;
  let kernelSession = options.kernelSession;
  let windowState: ZoneWindow = {};
  const follow = options.followContinuations !== false;
  const subjectTarget = 'subject' in request.target;
  for (let follows = 0; ;) {
    let result: Awaited<ReturnType<typeof zone.$readPage.post>>;
    try {
      const binding = {
        ...(options.authorization === undefined ? {} : { authorization: options.authorization }),
        ...(kernelSession === undefined ? {} : { kernelSession }),
      };
      const headers = zoneKernelHeaders(binding);
      const call: {
        fetch?: { signal: AbortSignal };
        query?: ZonePageQuery;
        headers?: NonNullable<ReturnType<typeof zoneKernelHeaders>>;
      } = {};
      if (options.signal) call.fetch = { signal: options.signal };
      if (cursor !== undefined) {
        attempted.add(cursor);
        call.query = { cursor };
      }
      if (headers !== undefined) call.headers = headers;
      result = await zone.$readPage.post(request, call);
    } catch (error) {
      if (subjectTarget && isPlatformClosedError(error)) return { kind: 'missing' };
      return { kind: 'error', ...windowState };
    }
    kernelSession = nextKernelSession(result.response, kernelSession);
    if (result.status === 404 || result.status === 401) return { kind: 'missing' };
    if (subjectTarget && isPlatformClosedProblem(result.status, result.error?.value ?? result.data))
      return { kind: 'missing' };
    if (result.status === 200 && result.data) {
      const received = receiveZonePage(result.data);
      if (!received || received.zone.id !== id || !acceptsEventWindows(received, request.selection?.events, cursor))
        return { kind: 'error', ...windowState };
      if (
        'route' in request.target
          ? received.subject !== undefined ||
            received.template.scope !== 'route' ||
            (received.alias ?? received.template.key) !== request.target.route
          : !received.subject ||
            received.template.scope === 'route' ||
            request.selection ||
            received.alias !== undefined
      )
        return { kind: 'error', ...windowState };
      return {
        kind: 'page',
        ...windowState,
        page: isolatePublicZonePage(received, options.session === true && options.authorization !== undefined),
      };
    }
    if (result.status === 503 || result.status === 429)
      return {
        kind: 'unavailable',
        retryAfter: retryAfter(result.response),
        ...(follows && cursor ? { retryCursor: cursor } : {}),
        ...windowState,
      };
    if (
      result.status === 409 &&
      problemCode(result) === 'stale_cursor' &&
      cursor !== undefined &&
      !windowState.cursorRestarted
    ) {
      windowState = { cursorRestarted: true };
      cursor = undefined;
      continue;
    }
    if (result.status !== 202 || !result.data || !validZoneCursor((result.data as ZonePageReadProgress).next))
      return { kind: 'error', ...windowState };
    cursor = (result.data as ZonePageReadProgress).next;
    if (attempted.has(cursor)) return { kind: 'error', ...windowState };
    // Hand any unused steps to the mounted reader rather than ignoring a native wait during SSR.
    const now = Date.now();
    const retryAt = parseRetryAfterDeadline(result.response.headers.get('retry-after'), now);
    if (!follow || follows === 4 || (retryAt !== undefined && retryAt > now))
      return {
        kind: 'preparing',
        cursor,
        retryAfter: retryAfter(result.response),
        ...(follow && follows < 4 ? { deferred: 4 - follows } : {}),
        ...windowState,
      };
    follows++;
  }
}
