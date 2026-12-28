import type { KernelClient } from '@rezics/client';
import { followCountsSearch, type FollowCountTarget } from './follow-count-address';
import { readCount, type FollowCountState } from './follow-count-result';

/** One current incoming count, admitted only by the installed target route. */
export async function readTargetFollowCount(
  client: KernelClient,
  authorization: string,
  target: FollowCountTarget,
): Promise<FollowCountState> {
  if (followCountsSearch(target).invalidContext) return { state: 'unavailable' };
  return readCount(
    () =>
      client
        .followCounts({ targetType: target.targetType })({ targetId: target.targetId })
        .get({
          headers: { authorization },
          fetch: { cache: 'no-store', redirect: 'manual' },
        }),
    target,
  );
}
