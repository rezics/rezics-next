import { PERSONAL_AGENT_CLIENT_ID } from '@rezics/auth-contract';
import type { Pool } from 'pg';
import { systemClock, type KernelClock } from '../clock.ts';
import {
  authoritativeTimeValue,
  mintReadTime,
  releaseOperationalTime,
  type AuthoritativeTime,
  type CommandAttempt,
} from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck } from '../request/access-check.ts';
import type { Access, AccessCheck, AccessClient, Actor } from '../request/access.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import { routeOf } from '../route/route.ts';
import { admitGroup, commandAccessContext } from './access-port.ts';
import { withCollectionReadSnapshot } from './collection-read-connection.ts';

type Dependencies = { pool: Pool; access: Access; clock?: KernelClock };
export type PrivateRead = { action: string; group: string };
type Population = 'state' | 'everything' | 'liked' | null;

/** A private population discloses membership even on an empty page or without a filter.
 * A saved owner rule (null) starts from the same union as Everything. */
export function personalPopulationReads(viewer: Actor, kind: Population): readonly PrivateRead[] {
  if (viewer.kind !== 'account' || viewer.clientId !== PERSONAL_AGENT_CLIENT_ID) return [];
  // There is no personal Content reaction read grant.
  if (kind === 'liked') throw new ProblemError('forbidden');
  const entry = { action: 'library_entry:list', group: 'personal_library' };
  return kind === 'state'
    ? [entry]
    : [
        entry,
        { action: 'copy:list', group: 'personal_library' },
        { action: 'progress_session:list', group: 'reading_progress' },
      ];
}

/** The owner must execute every returned check against the current account in its read or command. */
export async function prepareCollectionPrivateReads(
  deps: Dependencies,
  viewer: Actor,
  reads: readonly PrivateRead[],
  deadline: number,
  at?: AuthoritativeTime,
  attempt?: CommandAttempt,
) {
  if (viewer.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const route = routeOf(viewer.accountId);
  if (route === null || (attempt && attempt.time !== at)) throw new TypeError('Foreign native owner time');
  if (reads.some(({ action }) => !viewer.scopes.includes(action))) throw new ProblemError('forbidden');
  const checks = [];
  for (const { action, group } of reads) {
    await admitGroup({
      pool: deps.pool,
      access: () => deps.access,
      actor: viewer,
      group,
      clientAction: action,
      deadline,
      clock: at ? () => new Date(authoritativeTimeValue(at)) : (deps.clock ?? systemClock),
    });
    const context = { pool: deps.pool, deadline };
    checks.push(
      await accessCheck(
        deps.access,
        viewer,
        action,
        { route, id: viewer.accountId },
        attempt ? commandAccessContext(context, attempt) : context,
      ),
    );
  }
  return checks;
}

export async function checkCollectionPrivateReads(
  client: AccessClient,
  at: AuthoritativeTime,
  checks: readonly AccessCheck[],
) {
  for (const check of checks) if (!(await check(client, at))) throw new ProblemError('forbidden');
}

/** Ordinary member and record readers have no existing Source transaction or work allowance. */
export async function admitPersonalPopulation(
  deps: Omit<Dependencies, 'access'> & { access?: Access },
  viewer: Actor,
  kind: Population,
  deadline: number,
) {
  const reads = personalPopulationReads(viewer, kind);
  if (!reads.length) return;
  if (!deps.access) throw new ProblemError('dependency_unavailable');
  const checks = await prepareCollectionPrivateReads({ ...deps, access: deps.access }, viewer, reads, deadline);
  await withCollectionReadSnapshot(deps.pool, deadline, async (client) => {
    const at = await mintReadTime(client, deps.clock);
    try {
      await checkCollectionPrivateReads(client, at, checks);
    } finally {
      releaseOperationalTime(at);
    }
  });
}
