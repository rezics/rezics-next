import { readRealm } from '../community/realm-read.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';

type Dependencies = Parameters<typeof readRealm>[0];

/** Following supplies a finite inbox. Realm visibility is checked at its current native head. */
export async function openFollowingRealm(deps: Dependencies, actor: Actor, realmId: string, deadline: number) {
  const read = () => readRealm(deps, actor, realmId, { deadline });
  const initial = await read();
  if (!initial || initial.state !== 'active') throw new ProblemError('not_found');
  return {
    realmId,
    headRevisionId: initial.headRevisionId,
    async finish(): Promise<void> {
      const final = await read();
      if (!final || final.state !== 'active' || final.headRevisionId !== initial.headRevisionId)
        throw new ProblemError('stale_cursor');
    },
  };
}

export type FollowingRealm = Awaited<ReturnType<typeof openFollowingRealm>>;
