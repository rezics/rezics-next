import type { KernelClient } from '@rezics/client';
import { accountSelector, resolveAccount } from '../identity-lookup';
import { accountReadTimeout, readWithin } from '../management/read-deadline';
import type { AccessState, Identity } from './model';
import { accessPreparing } from './response';

export const ACCESS_WAIT_MS = accountReadTimeout;
export const reviewWithin = <T>(read: (signal: AbortSignal) => Promise<T>, caller?: AbortSignal) =>
  readWithin(read, caller, ACCESS_WAIT_MS);

export async function loadAccess(
  client: KernelClient,
  authorization: string,
  resourceId: string,
  cursor?: string,
  session?: string,
  caller?: AbortSignal,
): Promise<AccessState> {
  try {
    const result = await reviewWithin(
      (signal) =>
        client.grants.get({
          query: { resourceId, ...(cursor ? { cursor } : {}) },
          headers: { authorization, ...(session ? { 'rezics-session-token': session } : {}) },
          fetch: { signal, cache: 'no-store' },
        }),
      caller,
    );
    if (result.status === 200 && !result.error && result.data) {
      if (result.data.resource.id !== resourceId) return { status: 'denied' };
      return { status: 'ready', page: result.data };
    }
    if ([400, 401, 403, 404].includes(result.status)) return { status: 'denied' };
    return {
      status: accessPreparing(result.status, result.error) ? 'preparing' : 'unavailable',
    };
  } catch {
    return { status: 'unavailable' };
  }
}

export async function lookupIdentity(
  client: KernelClient,
  authorization: string,
  handle: string,
  caller?: AbortSignal,
): Promise<Identity | null> {
  const query = accountSelector(handle);
  if (!query) return null;
  const account = await resolveAccount(client, authorization, query, caller);
  if (account?.state !== 'active') return null;
  const { id, kind, displayName, state, automated, operatorId } = account;
  return { id, kind, displayName, state, automated, operatorId, handle: account.handle };
}
