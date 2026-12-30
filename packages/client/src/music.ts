import type { MusicRequest, MusicResponse } from '@rezics/operations/music';
import type { KernelClient } from './index.ts';

export class MusicError extends Error {
  constructor(readonly status: number) {
    super(`Music request failed (${status}).`);
    this.name = 'MusicError';
  }
}

type Operation = keyof MusicRequest;

/** Supply the same key for every retry of a mutation. File reads never enter shared caches. */
export async function exchange<K extends Operation>(
  client: Pick<KernelClient, 'music'>,
  operation: K,
  input: MusicRequest[K],
  key?: string,
): Promise<MusicResponse[K]> {
  const read = operation === 'list' || operation === 'resolve' || operation === 'read';
  const fetch = { cache: 'no-store', redirect: 'error' } as const;
  const options = read
    ? { fetch }
    : { fetch, headers: { 'idempotency-key': JSON.stringify(key ?? crypto.randomUUID()) } };
  // Indexed access on a union of Treaty methods loses the operation/input correlation.
  const endpoint = client.music[operation] as {
    post(body: MusicRequest[K], config: typeof options): Promise<{ status: number; data: unknown }>;
  };
  const result = await endpoint.post(input, options);
  if (result.status !== 200 || result.data == null) throw new MusicError(result.status);
  return result.data as MusicResponse[K];
}
