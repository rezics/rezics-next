import type { Source } from '@rezics/definitions/bulk';
import type { PoolClient } from 'pg';
import { ProblemError } from '../http/problem-error.ts';
import { FencePending, fencedIds } from './fences.ts';

/** Verify that the tuple's home is active before reading its fence on the caller's snapshot. */
export async function importedSourceFenceIsClear(
  client: Pick<PoolClient, 'query'>,
  routeKey: Uint8Array,
  source: Source,
): Promise<boolean> {
  const homes = new Set<number>();
  try {
    const takenDown = await fencedIds(client, routeKey, [{ id: source.external_id, source }], true, homes);
    // The batch reader skips candidates without a usable tuple. This source is required.
    if (homes.size !== 1) throw new FencePending();
    return takenDown.size === 0;
  } catch (error) {
    if (error instanceof FencePending) throw new ProblemError('dependency_unavailable');
    throw error;
  }
}
