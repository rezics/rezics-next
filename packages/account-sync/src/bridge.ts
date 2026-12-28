import type { SyncPage } from '@rezics/operations/account-sync';
import { type SyncTransport, checkedPage, checkSyncResponse, revision } from './core';
import { companionPath } from './identity';

export class SignInRequired extends Error {}
type Identity = { owner: string; proof: string };
async function post(origin: string, body: object, signal: AbortSignal) {
  const result = await fetch(origin + companionPath, {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', 'X-REZICS-Companion': '1' },
    body: JSON.stringify(body),
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
  });
  if (result.status === 401) throw new SignInRequired();
  return result;
}

// This proof is scoped to the current product and session. No website credential is exposed.
export async function accountIdentity(origin: string, signal: AbortSignal): Promise<Identity> {
  const response = await post(origin, { action: 'session' }, signal);
  checkSyncResponse(response.status);
  const result = (await response.json()) as Identity;
  if (
    typeof result.owner !== 'string' ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(result.owner) ||
    typeof result.proof !== 'string' ||
    !result.proof
  )
    throw new SignInRequired();
  return { owner: result.owner, proof: result.proof };
}

export function companionTransport(origin: string, identity: Identity): SyncTransport {
  return {
    async read(cursor, signal) {
      const result = await post(origin, { action: 'read', ...identity, cursor }, signal);
      const page = result.ok ? ((await result.json()) as SyncPage) : undefined;
      return checkedPage({ status: result.status, page }, cursor);
    },
    async write(mutation, key, signal) {
      const result = await post(origin, { action: 'write', ...identity, key, mutation }, signal);
      checkSyncResponse(result.status);
      const { generation } = (await result.json()) as { generation: number };
      if (!revision(generation) || (mutation.operation === 'save' && generation !== mutation.generation))
        throw new Error('Invalid account save');
    },
  };
}
