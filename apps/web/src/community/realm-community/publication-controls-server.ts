import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import {
  isAnswerMode,
  policyRevision,
  type AnswerMode,
  type AnswerPolicyRead,
  type AnswerPolicyChange,
} from './answer-policy';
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
  isWatchSelection,
  type BoardWatchSelection,
  type BoardWatchCommandResult,
  type BoardWatchReadResult,
} from '../../threads/board-watch/contract';
import {
  isSlowModeInterval,
  parseSlowModePolicy,
  type SlowModeChange,
  type SlowModeRead,
} from '../../threads/slow-mode/contract';

type Target = { placeId: string; viewerId: string; kind?: 'discussion' | 'review' };
type Request = Target &
  (
    | { operation: 'read-answer-policy' }
    | { operation: 'set-answer-policy'; mode: AnswerMode; expectedRevision: number; key: string }
    | { operation: 'read-watch' | 'read-slow-mode' }
    | {
        operation: 'set-watch';
        watching: boolean;
        expectedRevision: number;
        key: string;
        selection?: BoardWatchSelection;
        replace?: true;
      }
    | { operation: 'set-slow-mode'; intervalSeconds: number; key: string }
    | { operation: 'pin-advice'; selection: BoardPinAdviceInput }
    | { operation: 'set-pin'; threadId: string; pinned: boolean; key: string }
  );

type Result =
  | { operation: 'read-answer-policy'; value: AnswerPolicyRead }
  | { operation: 'set-answer-policy'; value: AnswerPolicyChange }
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
  if ((value.kind !== undefined && value.kind !== 'discussion' && value.kind !== 'review') || 'audienceId' in value)
    throw new Error('Invalid publication policy kind');
  const target: Target = {
    placeId: value.placeId,
    viewerId: value.viewerId,
    ...(value.kind === undefined ? {} : { kind: value.kind }),
  };
  const operation = value.operation;
  if (operation === 'read-answer-policy' || operation === 'set-answer-policy') {
    const fields = ['operation', 'placeId', 'viewerId'];
    if (operation === 'set-answer-policy') fields.push('key', 'mode', 'expectedRevision');
    if (Object.keys(value).some((field) => !fields.includes(field))) throw new Error('Invalid answer policy target');
    if (operation === 'read-answer-policy') return { ...target, operation };
    if (isAnswerMode(value.mode) && policyRevision(value.expectedRevision) && validBoardPinId(value.key))
      return { ...target, operation, mode: value.mode, expectedRevision: value.expectedRevision, key: value.key };
    throw new Error('Invalid answer policy change');
  }
  if (operation === 'read-watch' || operation === 'read-slow-mode') return { ...target, operation };
  if (operation === 'pin-advice') {
    const selection = boardPinAdviceInput(target.placeId, value.selection);
    if (selection) return { ...target, operation, selection };
  }
  if (validBoardPinId(value.key)) {
    const command = { ...target, key: value.key };
    if (
      operation === 'set-watch' &&
      Object.keys(value).every((key) =>
        [
          'operation',
          'placeId',
          'viewerId',
          'kind',
          'watching',
          'expectedRevision',
          'key',
          'replace',
          'selection',
        ].includes(key),
      ) &&
      typeof value.watching === 'boolean' &&
      (value.replace === undefined || (value.watching && value.replace === true)) &&
      (value.selection === undefined ||
        (value.watching && value.kind !== 'review' && isWatchSelection(value.selection))) &&
      typeof value.expectedRevision === 'number' &&
      Number.isInteger(value.expectedRevision) &&
      value.expectedRevision >= 0 &&
      value.expectedRevision < 2147483647
    )
      return {
        ...command,
        operation,
        watching: value.watching,
        expectedRevision: value.expectedRevision,
        ...(value.selection ? { selection: value.selection } : {}),
        ...(value.replace ? { replace: value.replace } : {}),
      };
    if (operation === 'set-slow-mode' && isSlowModeInterval(value.intervalSeconds))
      return { ...command, operation, intervalSeconds: value.intervalSeconds };
    if (operation === 'set-pin' && validBoardPinId(value.threadId) && typeof value.pinned === 'boolean')
      return { ...command, operation, threadId: value.threadId, pinned: value.pinned };
  }
  throw new Error('Invalid publication control request');
}

type Options = {
  query: { kind: 'discussion' | 'review' };
  headers: { authorization: string };
  fetch: { cache: 'no-store' };
};
function failure(operation: Request['operation'], status: number): Result {
  const denied = [401, 403, 404, 410].includes(status);
  switch (operation) {
    case 'read-answer-policy':
      return { operation, value: { kind: denied ? 'denied' : 'unavailable' } };
    case 'set-answer-policy':
      return {
        operation,
        value: { kind: denied ? 'denied' : status === 412 || status === 409 ? 'conflict' : 'unknown' },
      };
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
      return {
        operation,
        value: { state: denied ? 'denied' : status === 409 || status === 412 ? 'conflict' : 'unknown' },
      };
  }
}

async function receiveControl(data: Request, authorization: string): Promise<Result> {
  const place = kernelClient()['publication-places']({ placeId: data.placeId });
  const options: Options = {
    query: { kind: data.kind ?? 'discussion' },
    headers: {
      authorization,
      ...('key' in data ? { 'idempotency-key': JSON.stringify(data.key) } : {}),
    },
    fetch: { cache: 'no-store' },
  };
  const commandOptions =
    'key' in data ? { ...options, headers: { authorization, 'idempotency-key': JSON.stringify(data.key) } } : undefined;
  const operation = data.operation;
  switch (operation) {
    case 'read-answer-policy': {
      const result = await place['answer-policy'].get({ headers: { authorization }, fetch: options.fetch });
      const body = result.data;
      if (
        result.status !== 200 ||
        result.error ||
        !record(body) ||
        body.placeId !== data.placeId ||
        !policyRevision(body.revision) ||
        !isAnswerMode(body.mode) ||
        typeof body.canManage !== 'boolean'
      )
        return failure(operation, result.status);
      return {
        operation,
        value: body.canManage
          ? { kind: 'available', policy: { mode: body.mode, revision: body.revision } }
          : { kind: 'denied' },
      };
    }
    case 'set-answer-policy': {
      const result = await place['answer-policy'].put(
        { mode: data.mode, expectedRevision: data.expectedRevision },
        { headers: commandOptions!.headers, fetch: options.fetch },
      );
      return result.status === 204 && !result.error
        ? { operation, value: { kind: 'applied' } }
        : failure(operation, result.status);
    }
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
        {
          watching: data.watching,
          expectedRevision: data.expectedRevision,
          ...(data.selection ? { selection: { ...data.selection, choiceIds: [...data.selection.choiceIds] } } : {}),
          ...(data.replace ? { replace: data.replace } : {}),
        },
        commandOptions!,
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
      const result = await place['slow-mode'].put({ intervalSeconds: data.intervalSeconds }, commandOptions!);
      const policy = result.status === 200 && !result.error ? parseSlowModePolicy(result.data) : undefined;
      return policy?.intervalSeconds === data.intervalSeconds
        ? { operation, value: { kind: 'applied', policy } }
        : failure(operation, result.status);
    }
    case 'pin-advice': {
      const result = await place['pin-advice'].post(
        { ...data.selection, selected: [...data.selection.selected] },
        options,
      );
      const body = result.data;
      if (result.status !== 200 || result.error || !record(body)) return failure(operation, result.status);
      let value: unknown = body;
      if (body.state === 'ready' && body.placeId === data.placeId) {
        const { placeId, ...item } = body;
        value = { ...item, boardId: placeId };
      }
      return {
        operation,
        value: receiveBoardPinAdvice(
          { ...data.selection, boardId: data.placeId, viewerId: data.viewerId, signal: AbortSignal.timeout(10_000) },
          result.status,
          value,
        ),
      };
    }
    case 'set-pin': {
      const result = await place.pins({ threadId: data.threadId }).put({ pinned: data.pinned }, commandOptions!);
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
      if (await prepareSession(request, env as Partial<SessionEnv>)) return failure(data.operation, 401);
      const authorization = viewerCredential(request);
      if (!authorization || sessionSubject(request) !== data.viewerId) return failure(data.operation, 401);
      return await receiveControl(data, authorization);
    } catch {
      return failure(data.operation, 503);
    }
  });
