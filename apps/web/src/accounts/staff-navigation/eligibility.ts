import type { KernelClient } from '@rezics/client';
import { readErasureStatus, type Selection } from '../erasure-progress/data';
import { loadLifecycle } from '../lifecycle-controls/data';

export type AccountStaffEligibility = { lifecycle: boolean; erasure: boolean };

/** Each destination keeps its own native authorization and exact target check. */
export async function readAccountStaffEligibility(
  client: KernelClient,
  origin: string,
  authorization: string,
  selection: Selection,
  signal: AbortSignal,
  fetcher?: typeof fetch,
): Promise<AccountStaffEligibility> {
  const [lifecycle, erasure] = await Promise.all([
    loadLifecycle(client, authorization, selection.accountId, undefined, signal),
    readErasureStatus(origin, authorization, selection, fetcher, signal),
  ]);
  signal.throwIfAborted();
  return { lifecycle: lifecycle.status === 'ready', erasure: erasure.status === 'ready' };
}
