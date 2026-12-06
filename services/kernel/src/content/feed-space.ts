import type { Pool } from 'pg';
import { accessCheck } from './access-port.ts';
import type { Access, Actor } from '../request/access.ts';
import { readSpaceForViewer, spaceReadEligibility } from '../community/space.ts';
import { ProblemError } from '../http/problem-error.ts';
import { feedRoute } from './feed-activity.ts';
import type { KeyRing } from '../tokens/seal.ts';

/** Following already owns a finite native candidate inbox. Space membership is
 * checked on each candidate's current native container, never its follow reason.
 * This reader supplies no discovery or Continue population coverage.
 */
export async function openFollowingSpace(
  deps: {
    pool: Pool;
    access: Access;
    tokens: KeyRing;
    clock: () => Date;
    deadlineNow?: () => number;
  },
  actor: Actor,
  spaceId: string,
  deadline: number,
  at: string,
) {
  const resource = { route: feedRoute(spaceId), id: spaceId };
  const check = await accessCheck(
    deps.access,
    actor,
    'space:read',
    { ...resource, eligibility: spaceReadEligibility(resource) },
    { pool: deps.pool, deadline },
  );
  const read = () => readSpaceForViewer(deps, actor, spaceId, at, { deadline }, check);
  const initial = await read();
  if (!initial || initial.state !== 'active') throw new ProblemError('not_found');
  return {
    spaceId,
    headRevisionId: initial.headRevisionId,
    realmId: initial.realmId,
    async finish(): Promise<void> {
      const final = await read();
      if (
        !final ||
        final.state !== 'active' ||
        final.headRevisionId !== initial.headRevisionId ||
        final.realmId !== initial.realmId
      )
        throw new ProblemError('stale_cursor');
    },
  };
}

export type FollowingSpace = Awaited<ReturnType<typeof openFollowingSpace>>;
