import { createServerFn } from '@tanstack/react-start';
import {
  isSyncArea,
  isSyncId,
  syncDocumentBytes,
  syncLimits,
  type SyncArea,
  type SyncMutation,
  type SyncPage,
} from '@rezics/operations/account-sync';
import { getLocale } from '../paraglide/runtime.js';
import { sessionCsrfToken } from '../reader/lifetime/index';
import { SyncCapacityError, SyncAccessError, SyncRace, type SyncAdapter } from './types';

type Target = { owner: string; area: SyncArea; locale: string };
type PageRequest = Target & { cursor?: string };
type WriteRequest = Target & { key: string; mutation: SyncMutation };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const revision = (input: number) => Number.isSafeInteger(input) && input >= 0 && input <= syncLimits.revision;
const validCursor = (value: unknown): value is string => typeof value === 'string' && !!value && value.length <= 4096;
function target(input: Target) {
  if (!input || !isSyncArea(input.area) || typeof input.owner !== 'string' || !uuid.test(input.owner))
    throw new Error('Invalid account selection');
}
const page = createServerFn({ method: 'GET', strict: false })
  .validator((input: PageRequest) => {
    target(input);
    if (input.cursor !== undefined && !validCursor(input.cursor)) throw new Error('Invalid continuation');
    return input;
  })
  .handler(async ({ data }): Promise<{ status: number; page?: SyncPage }> => {
    const { accountClient } = await import('./request.server');
    const session = await accountClient(data.owner, data.locale);
    if (!session) return { status: 401 };
    const result = await session.account['application-data'].sync({ area: data.area }).get({
      query: data.cursor ? { cursor: data.cursor } : {},
      fetch: { signal: session.signal, cache: 'no-store' },
    });
    return result.data ? { status: result.status, page: result.data } : { status: result.status };
  });

const write = createServerFn({ method: 'POST', strict: false })
  .validator((input: WriteRequest) => {
    target(input);
    const body = input.mutation;
    if (
      typeof input.key !== 'string' ||
      !uuid.test(input.key) ||
      !body ||
      (body.operation === 'clear'
        ? !validCursor(body.cursor)
        : body.operation !== 'save' ||
          !revision(body.generation) ||
          !Array.isArray(body.changes) ||
          !body.changes.length ||
          body.changes.length > syncLimits.batch ||
          body.changes.some(
            (c) =>
              !isSyncId(c.id) || !revision(c.expectedRevision) || (c.value !== null && !syncDocumentBytes(c.value)),
          ))
    )
      throw new Error('Invalid account change');
    return input;
  })
  .handler(async ({ data }): Promise<{ status: number; generation?: number }> => {
    const { accountClient } = await import('./request.server');
    const session = await accountClient(data.owner, data.locale);
    if (!session) return { status: 401 };
    const result = await session.account['application-data'].sync({ area: data.area }).put(data.mutation, {
      headers: { 'idempotency-key': JSON.stringify(data.key) },
      fetch: { signal: session.signal },
    });
    return result.data ? { status: result.status, generation: result.data.generation } : { status: result.status };
  });

function check(status: number) {
  if (status === 401 || status === 403) throw new SyncAccessError();
  if (status === 409) throw new SyncRace();
  if (status === 413) throw new SyncCapacityError();
  if (status !== 200) throw new Error('Account storage unavailable');
}

export async function fetchPage({ owner, area }: SyncAdapter, cursor: string | undefined, signal: AbortSignal) {
  const response = await page({ data: { owner, area, locale: getLocale(), ...(cursor ? { cursor } : {}) }, signal });
  signal.throwIfAborted();
  if (cursor && (response.status === 400 || response.status === 409)) return null;
  check(response.status);
  const remote = response.page;
  if (
    !remote ||
    !revision(remote.generation) ||
    !validCursor(remote.cursor) ||
    typeof remote.hasMore !== 'boolean' ||
    !Array.isArray(remote.items) ||
    remote.items.length > 32 ||
    remote.items.some(
      (item) =>
        !isSyncId(item.id) ||
        !revision(item.revision) ||
        !item.revision ||
        (item.value !== null && !syncDocumentBytes(item.value)),
    )
  )
    throw new Error('Invalid account data');
  if (remote.writable !== true) throw new SyncAccessError();
  return remote;
}

export async function sendChanges(
  { owner, area }: SyncAdapter,
  mutation: SyncMutation,
  key: string,
  signal: AbortSignal,
) {
  const token = sessionCsrfToken();
  if (!token) throw new SyncAccessError();
  const result = await write({
    data: { owner, area, mutation, key, locale: getLocale() },
    headers: { 'X-CSRF-Token': token },
    signal,
  });
  signal.throwIfAborted();
  check(result.status);
  if (
    result.generation === undefined ||
    !revision(result.generation) ||
    (mutation.operation === 'save' && result.generation !== mutation.generation)
  )
    throw new Error('Invalid account save');
}
