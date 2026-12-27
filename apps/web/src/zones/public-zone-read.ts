import type { KernelClient } from '@rezics/client';
import { readWithin } from '../kernel/read-deadline';
import { receiveZonePublic } from './receive';

/** The callable client supplies fetch options before they reach the transport. */
export function anonymousZoneFetch(fetcher: typeof fetch): typeof fetch {
  return ((input, init) => fetcher(input, { ...init, credentials: 'omit' })) as typeof fetch;
}

/** Use the current anonymous disclosure for an exact public Zone. */
export async function readCurrentPublicZone(client: KernelClient, id: string, signal?: AbortSignal) {
  const result = await readWithin(
    (signal) => client.zones({ id }).get({ fetch: { signal, cache: 'no-store', redirect: 'manual' } }),
    signal,
    3_000,
  ).catch(() => signal?.throwIfAborted());
  if (!result || result.status !== 200 || !result.data) return;
  const zone = receiveZonePublic(result.data.zone);
  return zone?.id === id && zone.visibility === 'public' ? zone : undefined;
}

/** A public shell can still have its Home withheld. */
export async function readPublicZoneHome(client: KernelClient, id: string, signal?: AbortSignal) {
  const zone = await readCurrentPublicZone(client, id, signal);
  return zone?.navigation.some(({ route }) => route === '') ? zone : undefined;
}
