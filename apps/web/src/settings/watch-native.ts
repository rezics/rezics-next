import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { isWatchScope, watchScopeHref, watchOptionNames } from '../threads/board-watch/contract';
import type { KernelClient } from '@rezics/client';
import { getLocale, localizeHref } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { isPlatformClosedError } from './ports/vocabulary';
import { settingsCommandKeyHeader } from './command-headers';
import type { SettingsContentFailureReader } from './ports/content';

export type WatchKind = 'thread' | 'publication';
export type WatchAdvice = 'available' | 'denied';
export type WatchViewer = Readonly<{ state: 'current'; accountId: string }>;
export type WatchActions = Readonly<{ remove: WatchAdvice }>;
export type WatchCommand = Readonly<{ watchId: string; kind: WatchKind; expectedRevision: number }>;
export type NativeWatchProblem = Readonly<{
  status: number | null;
  code: string | null;
  retryable?: boolean;
  retryAfter?: string;
  requestId?: string;
}>;
export type ManagedWatch = Readonly<{
  subscriptionId: string;
  kind: WatchKind;
  revision: number;
  createdAt: string;
  command: WatchCommand;
  remove: WatchAdvice;
  /** Only the currently disclosed resource receives a title and localized destination. */
  target: Readonly<{
    title: string;
    href: string;
    scope?: Readonly<{ names: readonly string[]; incomplete: boolean }>;
    /** Optional for existing local callers; native available rows always disclose it. */
    place?: Readonly<{ placeId: string; title: string | null }> | null;
  }> | null;
}>;

export type WatchPage = Readonly<{
  viewer: WatchViewer;
  actions: WatchActions;
  watches: readonly ManagedWatch[];
  next: string | null;
}>;
export type WatchRead =
  | { kind: 'page'; page: WatchPage }
  | { kind: 'unavailable'; problem: NativeWatchProblem }
  | { kind: 'denied'; problem: NativeWatchProblem }
  | { kind: 'invalid_cursor'; problem: NativeWatchProblem };
export type StopWatch = Readonly<{
  accountId: string;
  watchId: string;
  kind: WatchKind;
  expectedRevision: number;
  idempotencyKey: string;
}>;
/** Original removal episode together with the session credential that dispatched it. */
export type StopWatchIntent = Readonly<StopWatch & { credential: string }>;
export type StopWatchResult =
  | { kind: 'removed' }
  | { kind: 'rejected'; problem: NativeWatchProblem }
  | { kind: 'conflict'; problem: NativeWatchProblem }
  | { kind: 'denied'; problem: NativeWatchProblem }
  | { kind: 'uncertain'; problem: NativeWatchProblem };

export interface WatchManagementIO {
  read(
    input: Readonly<{
      accountId: string;
      kind: WatchKind;
      limit: number;
      cursor: string | null;
      signal: AbortSignal;
    }>,
  ): Promise<WatchRead>;
  /** Dispatch the original removal episode with the credential captured for that intent. */
  stop(input: StopWatch, csrfToken: string): Promise<StopWatchResult>;
}

export function watchProblem(status: number | null, body?: unknown, headers?: HeadersInit): NativeWatchProblem {
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  const retryAfter = new Headers(headers).get('retry-after');
  return {
    status,
    code: record && typeof record.code === 'string' ? record.code : null,
    ...(record && typeof record.retryable === 'boolean' ? { retryable: record.retryable } : {}),
    ...(retryAfter ? { retryAfter } : {}),
    ...(record && typeof record.request_id === 'string' ? { requestId: record.request_id } : {}),
  };
}

function readFailure(
  status: number | null,
  body?: unknown,
  headers?: HeadersInit,
): Exclude<WatchRead, { kind: 'page' }> {
  const problem = watchProblem(status, body, headers);
  if (problem.code === 'invalid_cursor') return { kind: 'invalid_cursor', problem };
  if (status !== null && [401, 403, 404, 410].includes(status)) return { kind: 'denied', problem };
  return { kind: 'unavailable', problem };
}

function writeFailure(
  status: number | null,
  body?: unknown,
  headers?: HeadersInit,
): Exclude<StopWatchResult, { kind: 'removed' }> {
  const problem = watchProblem(status, body, headers);
  if (status === 408) return { kind: 'uncertain', problem };
  if (status === 409 || problem.code === 'conflict') return { kind: 'conflict', problem };
  if (status !== null && [401, 403, 404, 410].includes(status)) return { kind: 'denied', problem };
  if (status !== null && status >= 400 && status < 500) return { kind: 'rejected', problem };
  return { kind: 'uncertain', problem };
}

function failureFromException(
  error: unknown,
  mediaFailure: SettingsContentFailureReader = () => undefined,
): { status: number | null; body?: unknown; headers?: HeadersInit } {
  if (isPlatformClosedError(error)) return { status: error.status, body: error.problem };
  const failure = mediaFailure(error);
  if (failure)
    return {
      status: failure.status,
      body: failure.problem,
      ...(failure.headers ? { headers: failure.headers } : {}),
    };
  return { status: null };
}

/** The typed generated operation returns one closed management page for the selected kind. */
export async function readWatchInventoryNative(
  client: Pick<KernelClient, 'accounts'>,
  accountId: string,
  input: { kind: WatchKind; limit: 20; cursor: string | null },
  threadHref: (locale: string, thread: { id: string; title?: string | null }) => string,
  signal?: AbortSignal,
  mediaFailure: SettingsContentFailureReader = () => undefined,
): Promise<WatchRead> {
  try {
    const result = await client.accounts({ accountId }).watches.get({
      query: { kind: input.kind, limit: input.limit, ...(input.cursor === null ? {} : { cursor: input.cursor }) },
      fetch: { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) },
    });
    if (result.error || result.data === null || result.status !== 200)
      return readFailure(result.status, result.error?.value ?? result.data, result.headers);
    return { kind: 'page', page: decodeWatchPage(result.data, input.kind, threadHref) };
  } catch (error) {
    const failure = failureFromException(error, mediaFailure);
    return readFailure(failure.status, failure.body, failure.headers);
  }
}

/** Only the original removal episode and its native success receipt can confirm a stop. */
export async function removeWatchNative(
  client: Pick<KernelClient, 'accounts'>,
  input: StopWatch,
  authorization: string,
  mediaFailure: SettingsContentFailureReader = () => undefined,
): Promise<StopWatchResult> {
  const headers = {
    authorization,
    'idempotency-key': settingsCommandKeyHeader(input.idempotencyKey),
  };
  try {
    const result = await client
      .accounts({ accountId: input.accountId })
      .watches({ watchId: input.watchId })
      .delete(
        { expectedRevision: input.expectedRevision },
        {
          query: { kind: input.kind },
          headers,
          fetch: { cache: 'no-store', redirect: 'manual' },
        },
      );
    if (!result.error && result.status === 200 && result.data?.removed === true) return { kind: 'removed' };
    return writeFailure(result.status, result.error?.value ?? result.data, result.headers);
  } catch (error) {
    const failure = failureFromException(error, mediaFailure);
    return writeFailure(failure.status, failure.body, failure.headers);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, expected: readonly string[]) {
  const actual = Object.keys(value).sort();
  const sorted = [...expected].sort();
  return actual.length === sorted.length && actual.every((key, index) => key === sorted[index]);
}

function validId(value: unknown): value is string {
  return (
    typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
  );
}

function validTitle(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 1024;
}

function validNullableTitle(value: unknown): value is string | null {
  return value === null || validTitle(value);
}

function decodePlace(value: unknown) {
  if (!isRecord(value) || !exactKeys(value, ['placeId', 'title']) || !validId(value.placeId) || !validNullableTitle(value.title))
    throw new Error('Invalid native watch place');
  return { placeId: value.placeId, title: value.title };
}

function validInstant(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function decodeCommand(value: unknown, kind: WatchKind, watchId: string, revision: number): WatchCommand {
  if (
    !isRecord(value) ||
    !exactKeys(value, ['watchId', 'kind', 'expectedRevision']) ||
    value.watchId !== watchId ||
    value.kind !== kind ||
    value.expectedRevision !== revision
  )
    throw new Error('Invalid native watch command');
  return { watchId, kind, expectedRevision: revision };
}

function decodeViewer(value: unknown): WatchViewer {
  if (
    !isRecord(value) ||
    !exactKeys(value, ['state', 'accountId']) ||
    value.state !== 'current' ||
    !validId(value.accountId)
  )
    throw new Error('Invalid native watch viewer');
  return { state: 'current', accountId: value.accountId };
}

function decodeActions(value: unknown): WatchActions {
  if (!isRecord(value) || !exactKeys(value, ['remove']) || (value.remove !== 'available' && value.remove !== 'denied'))
    throw new Error('Invalid native watch actions');
  return { remove: value.remove };
}

/** Reject malformed management pages and strip target identity from unavailable rows. */
export function decodeWatchPage(
  value: unknown,
  kind: WatchKind,
  threadHref: (locale: string, thread: { id: string; title?: string | null }) => string,
): WatchPage {
  if (
    !isRecord(value) ||
    !exactKeys(value, ['viewer', 'actions', 'items', 'next']) ||
    !Array.isArray(value.items) ||
    value.items.length > 20 ||
    !(value.next === null || (typeof value.next === 'string' && value.next.length > 0 && value.next.length <= 4096))
  )
    throw new Error('Invalid native watch page');
  const viewer = decodeViewer(value.viewer);
  const actions = decodeActions(value.actions);
  const watches = value.items.map((item): ManagedWatch => {
    if (
      !isRecord(item) ||
      item.kind !== kind ||
      !validId(item.id) ||
      !Number.isInteger(item.revision) ||
      (item.revision as number) < 1 ||
      (item.revision as number) > 2147483646 ||
      !validInstant(item.createdAt)
    )
      throw new Error('Invalid native watch row');
    const command = decodeCommand(item.command, kind, item.id, item.revision as number);
    const shared = {
      subscriptionId: item.id,
      kind,
      revision: item.revision as number,
      createdAt: item.createdAt,
      command,
      remove: actions.remove,
    };
    if (item.state === 'unavailable') {
      if (!exactKeys(item, ['id', 'kind', 'revision', 'createdAt', 'state', 'command']))
        throw new Error('Invalid native watch row');
      return { ...shared, target: null };
    }
    const { scope } = item;
    if (
      item.state !== 'available' ||
      !exactKeys(item, [
        'id',
        'kind',
        'revision',
        'createdAt',
        'state',
        'resourceId',
        'title',
        'place',
        'command',
        ...(scope === undefined ? [] : ['scope']),
      ]) ||
      !validId(item.resourceId) ||
      !validNullableTitle(item.title)
    )
      throw new Error('Invalid native watch row');
    const place = decodePlace(item.place);
    if (scope !== undefined) {
      if (kind !== 'publication' || place.placeId === PAGE_GLOBAL_CONTEXT || !isWatchScope(scope))
        throw new Error('Invalid watched options');
      const options = watchOptionNames(scope);
      const title =
        options.length === 1
          ? m.board_watch_choice_current({ field: options[0]!.field, name: options[0]!.name })
          : m.board_watch_scope_current({ count: options.length });
      const names = options.map(({ field, name }) => [field, name].join(' · '));
      const href = localizeHref(watchScopeHref(place.placeId, scope));
      return { ...shared, target: { title, href, place, scope: { names, incomplete: scope.incomplete } } };
    }
    const title = item.title?.trim() || m.threads_untitled();
    const href =
      kind === 'thread'
        ? threadHref(getLocale(), { id: item.resourceId, title: item.title as string | null })
        : localizeHref(place.placeId === PAGE_GLOBAL_CONTEXT ? '/discussions' : `/realms/${encodeURIComponent(place.placeId)}`);
    return { ...shared, target: { title, href, place } };
  });
  return { viewer, actions, watches, next: value.next as string | null };
}

const missingOperation = watchProblem(null);
/** Fixture for the honest missing-operation state; production uses the generated inventory. */
export const unavailableWatchManagement: WatchManagementIO = {
  read: async () => ({ kind: 'unavailable', problem: missingOperation }),
  stop: async () => ({ kind: 'uncertain', problem: missingOperation }),
};
