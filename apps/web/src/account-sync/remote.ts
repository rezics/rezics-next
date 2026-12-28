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
import {
  checkedPage,
  checkSyncResponse,
  revision,
  validCursor,
  SyncAccessError,
  type SyncTransport,
} from '@rezics/account-sync/core';
import type { SyncAdapter } from './types';

type Target = { owner: string; area: SyncArea; locale: string };
type PageRequest = Target & { cursor?: string };
type WriteRequest = Target & { key: string; mutation: SyncMutation };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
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

export function websiteTransport({ owner, area }: SyncAdapter): SyncTransport {
  return {
    async read(cursor, signal) {
      const response = await page({
        data: { owner, area, locale: getLocale(), ...(cursor ? { cursor } : {}) },
        signal,
      });
      signal.throwIfAborted();
      return checkedPage(response, cursor);
    },
    async write(mutation, key, signal) {
      const token = sessionCsrfToken();
      if (!token) throw new SyncAccessError();
      const result = await write({
        data: { owner, area, mutation, key, locale: getLocale() },
        headers: { 'X-CSRF-Token': token },
        signal,
      });
      signal.throwIfAborted();
      checkSyncResponse(result.status);
      if (
        result.generation === undefined ||
        !revision(result.generation) ||
        (mutation.operation === 'save' && result.generation !== mutation.generation)
      )
        throw new Error('Invalid account save');
    },
  };
}
