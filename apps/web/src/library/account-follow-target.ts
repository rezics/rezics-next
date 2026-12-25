import type { KernelClient } from '@rezics/client';
import { isCanonicalPublicHandle } from '../accounts/public-profile/handle';

const options = { cache: 'no-store', redirect: 'manual' } as const;

/** Resolve a handle again before relying on its current account ↔ Subject binding. */
export async function accountFollowTarget(client: KernelClient, handle: string, signal?: AbortSignal) {
  if (!isCanonicalPublicHandle(handle)) return null;
  const result = await client.accounts.get({
    query: { handle },
    fetch: signal ? { ...options, signal } : options,
  });
  if (result.status !== 200 || result.error || result.data?.accounts.length !== 1) return null;
  const current = result.data.accounts[0];
  if (
    !current ||
    current.state !== 'active' ||
    current.handle !== handle ||
    ('movedTo' in current && current.movedTo !== undefined) ||
    !('subject' in current) ||
    !current.subject?.id ||
    !current.subject.label ||
    !current.subject.type
  )
    return null;
  return { authorId: current.id, handle, targetId: current.subject.id };
}

/** Session account IDs and Subject IDs are distinct. No credentials go to either public lookup. */
export async function ownFollowTarget(client: KernelClient, id: string) {
  const result = await client.accounts.get({ query: { ids: id }, fetch: options });
  if (result.status !== 200 || result.error || result.data?.accounts.length !== 1) return null;
  const account = result.data.accounts[0];
  if (
    !account ||
    account.id !== id ||
    account.state !== 'active' ||
    !account.handle ||
    ('movedTo' in account && account.movedTo !== undefined)
  )
    return null;
  const current = await accountFollowTarget(client, account.handle);
  return current?.authorId === id ? current : null;
}
