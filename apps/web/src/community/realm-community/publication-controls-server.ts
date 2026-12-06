import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import {
  boardPinAdviceInput,
  receiveBoardPinAdvice,
  type BoardPinAdviceInput,
  type BoardPinAdviceResult,
} from '../../threads/board-pins/advice';
import {
  parseBoardPinCommandResult,
  validBoardPinId,
  type BoardPinCommandResult,
} from '../../threads/board-pins/contract';
import {
  decodeBoardWatchPage,
  type BoardWatchCommandResult,
  type BoardWatchReadResult,
} from '../../threads/board-watch/contract';
import {
  isSlowModeInterval,
  parseSlowModePolicy,
  type SlowModeChange,
  type SlowModeRead,
} from '../../threads/slow-mode/contract';

type Target = { placeId: string; viewerId: string; kind?: 'discussion' | 'review'; audienceId?: string };
type Request = Target &
  (
    | { operation: 'read-watch' | 'read-slow-mode' }
    | { operation: 'set-watch'; watching: boolean; expectedRevision: number; key: string }
    | { operation: 'set-slow-mode'; intervalSeconds: number; key: string }
    | { operation: 'pin-advice'; selection: BoardPinAdviceInput }
    | { operation: 'set-pin'; threadId: string; pinned: boolean; key: string }
  );

type Result =
  | { operation: 'read-watch'; value: BoardWatchReadResult }
  | { operation: 'set-watch'; value: BoardWatchCommandResult }
  | { operation: 'read-slow-mode'; value: SlowModeRead }
  | { operation: 'set-slow-mode'; value: SlowModeChange }
  | { operation: 'pin-advice'; value: BoardPinAdviceResult }
  | { operation: 'set-pin'; value: BoardPinCommandResult };

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateRequest(value: unknown): Request {
  if (!record(value) || !validBoardPinId(value.placeId) || !validBoardPinId(value.viewerId))
    throw new Error('Invalid publication control target');
  if (
    (value.kind !== undefined && value.kind !== 'discussion' && value.kind !== 'review') ||
    (value.audienceId !== undefined && !validBoardPinId(value.audienceId))
  )
    throw new Error('Invalid publication audience');
  const target: Target = {
    placeId: value.placeId,
    viewerId: value.viewerId,
    ...(value.kind === undefined ? {} : { kind: value.kind }),
    ...(value.audienceId === undefined ? {} : { audienceId: value.audienceId }),
  };
  const operation = value.operation;
  if (operation === 'read-watch' || operation === 'read-slow-mode') return { ...target, operation };
  if (operation === 'pin-advice') {
    const selection = boardPinAdviceInput(target.placeId, value.selection);
    if (selection) return { ...target, operation, selection };
  }
  if (validBoardPinId(value.key)) {
    const command = { ...target, key: value.key };
    if (
      operation === 'set-watch' &&
      typeof value.watching === 'boolean' &&
      typeof value.expectedRevision === 'number' &&
      Number.isInteger(value.expectedRevision) &&
      value.expectedRevision >= 0 &&
      value.expectedRevision < 2147483647
    )
      return { ...command, operation, watching: value.watching, expectedRevision: value.expectedRevision };
    if (operation === 'set-slow-mode' && isSlowModeInterval(value.intervalSeconds))
      return { ...command, operation, intervalSeconds: value.intervalSeconds };
    if (operation === 'set-pin' && validBoardPinId(value.threadId) && typeof value.pinned === 'boolean')
      return { ...command, operation, threadId: value.threadId, pinned: value.pinned };
  }
  throw new Error('Invalid publication control request');
}

type NativeResponse = Promise<{ status: number; data?: unknown; error?: unknown }>;
type Options = {
  query: { kind: 'discussion' | 'review'; audienceId?: string };
  headers: { authorization: string; 'idempotency-key'?: string };
  fetch: { cache: 'no-store' };
};
type PublicationControls = {
  watch: {
    get(options: Options): NativeResponse;
    put(body: { watching: boolean; expectedRevision: number }, options: Options): NativeResponse;
  };
  'slow-mode': {
    get(options: Options): NativeResponse;
    put(body: { intervalSeconds: number }, options: Options): NativeResponse;
  };
  'pin-advice': { post(body: BoardPinAdviceInput, options: Options): NativeResponse };
  pins(path: { threadId: string }): { put(body: { pinned: boolean }, options: Options): NativeResponse };
};

function publicationPlace(client: KernelClient, placeId: string) {
  return (client as unknown as { 'publication-places'(path: { placeId: string }): PublicationControls })[
    'publication-places'
  ]({ placeId });
}

function failure(operation: Request['operation'], status: number): Result {
  const denied = [401, 403, 404, 410].includes(status);
  switch (operation) {
    case 'read-watch':
      return { operation, value: { kind: denied ? 'access-lost' : status === 409 ? 'conflict' : 'unavailable' } };
    case 'set-watch':
      return {
        operation,
        value: denied ? { kind: 'refused', reason: 'access-lost' } : { kind: status === 409 ? 'conflict' : 'unknown' },
      };
    case 'read-slow-mode':
      return { operation, value: { kind: denied ? 'denied' : 'unavailable' } };
    case 'set-slow-mode':
      return { operation, value: { kind: denied ? 'denied' : status === 409 ? 'conflict' : 'unknown' } };
    case 'pin-advice':
      return { operation, value: { state: denied ? 'denied' : 'unavailable' } };
    case 'set-pin':
      return { operation, value: { state: denied ? 'denied' : status === 409 ? 'conflict' : 'unknown' } };
  }
}

async function receiveControl(data: Request, authorization: string): Promise<Result> {
  const place = publicationPlace(kernelClient(), data.placeId);
  const options: Options = {
    query: { kind: data.kind ?? 'discussion', ...(data.audienceId ? { audienceId: data.audienceId } : {}) },
    headers: {
      authorization,
      ...('key' in data ? { 'idempotency-key': JSON.stringify(data.key) } : {}),
    },
    fetch: { cache: 'no-store' },
  };
  const operation = data.operation;
  switch (operation) {
    case 'read-watch': {
      const result = await place.watch.get(options);
      const body = result.data;
      if (result.status !== 200 || result.error || !record(body) || body.placeId !== data.placeId)
        return failure(operation, result.status);
      const { placeId, ...value } = body;
      const page = decodeBoardWatchPage({ ...value, boardId: placeId }, data.placeId, data.viewerId);
      return { operation, value: page ? { kind: 'current', page } : { kind: 'unknown' } };
    }
    case 'set-watch': {
      const result = await place.watch.put(
        { watching: data.watching, expectedRevision: data.expectedRevision },
        options,
      );
      const body = result.data;
      if (
        result.status !== 200 ||
        result.error ||
        !record(body) ||
        Object.keys(body).length !== 2 ||
        body.watching !== data.watching ||
        body.revision !== data.expectedRevision + 1
      )
        return failure(operation, result.status);
      return { operation, value: { kind: 'acknowledged', watching: data.watching, revision: body.revision } };
    }
    case 'read-slow-mode': {
      const result = await place['slow-mode'].get(options);
      const policy = result.status === 200 && !result.error ? parseSlowModePolicy(result.data) : undefined;
      return policy ? { operation, value: { kind: 'available', policy } } : failure(operation, result.status);
    }
    case 'set-slow-mode': {
      const result = await place['slow-mode'].put({ intervalSeconds: data.intervalSeconds }, options);
      const policy = result.status === 200 && !result.error ? parseSlowModePolicy(result.data) : undefined;
      return policy?.intervalSeconds === data.intervalSeconds
        ? { operation, value: { kind: 'applied', policy } }
        : failure(operation, result.status);
    }
    case 'pin-advice': {
      const result = await place['pin-advice'].post(data.selection, options);
      const body = result.data;
      if (result.status !== 200 || result.error || !record(body)) return failure(operation, result.status);
      const { placeId, ...value } = body;
      return {
        operation,
        value: receiveBoardPinAdvice(
          { ...data.selection, boardId: data.placeId, viewerId: data.viewerId, signal: AbortSignal.timeout(10_000) },
          result.status,
          placeId === data.placeId ? { ...value, boardId: placeId } : body,
        ),
      };
    }
    case 'set-pin': {
      const result = await place.pins({ threadId: data.threadId }).put({ pinned: data.pinned }, options);
      const body = result.data;
      if (result.status !== 200 || result.error || !record(body) || body.placeId !== data.placeId)
        return failure(operation, result.status);
      const { placeId, ...value } = body;
      return {
        operation,
        value: parseBoardPinCommandResult(
          result.status,
          { ...value, boardId: placeId },
          { boardId: data.placeId, threadId: data.threadId, action: data.pinned ? 'pin' : 'unpin' },
        ),
      };
    }
  }
}

export const realmPublicationControl = createServerFn({ method: 'POST' })
  .validator(validateRequest)
  .handler(async ({ data }): Promise<Result> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    try {
      await prepareSession(request, env as Partial<SessionEnv>);
      const authorization = viewerCredential(request);
      if (!authorization || sessionSubject(request) !== data.viewerId) return failure(data.operation, 401);
      return await receiveControl(data, authorization);
    } catch {
      return failure(data.operation, 503);
    }
  });
