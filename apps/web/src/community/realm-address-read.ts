import type { KernelClient } from '@rezics/client';
import { readWithin } from '../kernel/read-deadline';

/** A single destination can have an obsolete address on its head. Never resolve rows individually. */
export async function confirmedRealmAddress(
  client: KernelClient,
  { realmId, address }: { realmId: string; address?: string | null },
  signal: AbortSignal,
  authorization?: string | null,
) {
  if (!address) return null;
  try {
    // The optional label should not consume the whole page deadline.
    const result = await readWithin(
      (deadline) =>
        client.realmAddresses({ address }).get({
          ...(authorization ? { headers: { authorization } } : {}),
          fetch: { cache: 'no-store', redirect: 'manual', signal: deadline },
        }),
      signal,
      1_000,
    );
    if (result.status === 200 && !result.error && result.data?.realmId === realmId) return address;
  } catch {
    signal.throwIfAborted();
  }
  return null;
}
