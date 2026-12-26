import type { KernelClient } from '@rezics/client';
import { isMentionHandle } from '../kernel/mention-handles';
import { reviewWithin } from './resource-access/request';

export function routedId(value: unknown): value is string {
  return (
    typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
  );
}

export function accountSelector(input: string): { ids: string } | { handle: string } | null {
  const value = input.trim().toLowerCase();
  const handle = value.replace(/^@/, '');
  if (routedId(value)) return { ids: value };
  return isMentionHandle(handle) ? { handle } : null;
}

export async function resolveAccount(
  client: KernelClient,
  authorization: string | undefined,
  query: NonNullable<ReturnType<typeof accountSelector>>,
  caller?: AbortSignal,
) {
  const result = await reviewWithin(
    (signal) =>
      client.accounts.get({
        query,
        ...(authorization ? { headers: { authorization } } : {}),
        fetch: { signal, cache: 'no-store', redirect: 'manual' },
      }),
    caller,
  );
  if (result.status !== 200 || result.error || !result.data || result.data.accounts.length > 1)
    throw new Error('Account lookup unavailable');
  const account = result.data.accounts[0];
  if (!account) return null;
  if (!routedId(account.id) || ('ids' in query && account.id !== query.ids)) throw new Error('Mismatched account');
  if ('handle' in query) {
    if (account.state !== 'active') return null;
    if (
      !isMentionHandle(account.handle) ||
      (account.handle !== query.handle && !('movedTo' in account && account.movedTo === account.handle))
    )
      throw new Error('Mismatched handle');
  }
  return account;
}
