import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { KernelClock } from '../clock.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import type { Access, AccountActor } from '../request/access.ts';
import { accessCheck } from '../request/access-check.ts';
import { partitionOf } from '../route/route.ts';
import { admitGroup, lockAccountAuthority } from './access-port.ts';
import { withReadingDashboardReadConnection } from './reading-dashboard-read-connection.ts';
import generation from './reading-report-generation.sql';
import { reportedYearRevision } from './reported-year-summary.ts';

/** The same gate, lifetime and owner generation protect book and reading-day walks. */
export function readingObservation(
  deps: { pool: Pool; clock: KernelClock; access: Access },
  actor: AccountActor,
  route: number,
  deadline: number,
  signal: AbortSignal,
  {
    scores = false,
    shelf = null,
    reported = false,
  }: { scores?: boolean; shelf?: 'copy:list' | 'library_entry:list' | null; reported?: boolean } = {},
) {
  const account_id = actor.accountId;
  function alive() {
    if (signal.aborted || Date.now() >= deadline) throw new ProblemError('deadline_exceeded');
  }
  return async function snapshot<T>(
    work: (client: PoolClient, epoch: number, revision: string, empty: boolean) => Promise<T>,
  ) {
    alive();
    if (!actor.scopes.includes('progress_session:list') || (shelf && !actor.scopes.includes(shelf)))
      throw new ProblemError('forbidden');
    const gate = { pool: deps.pool, clock: deps.clock, access: () => deps.access, actor, deadline };
    await admitGroup({ ...gate, group: 'reading_progress', clientAction: 'progress_session:list' });
    if (scores) {
      if (!actor.scopes.includes('rating:vote')) throw new ProblemError('forbidden');
      await admitGroup({ ...gate, group: 'personal_library', clientAction: 'rating:vote' });
    }
    if (shelf) await admitGroup({ ...gate, group: 'personal_library', clientAction: shelf });
    const check = shelf
      ? await accessCheck(deps.access, actor, shelf, { route, id: account_id }, { pool: deps.pool, deadline })
      : null;
    return withReadingDashboardReadConnection(deps.pool, { deadline, signal }, async (client) => {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
      const owner = await lockAccountAuthority(client, route, account_id);
      if (
        !owner ||
        owner.kind !== 'actor' ||
        owner.state !== 'active' ||
        owner.fenced ||
        !Number.isSafeInteger(actor.authnEpoch) ||
        actor.authnEpoch < 1 ||
        owner.minimumAuthnEpoch > BigInt(actor.authnEpoch) ||
        (check && !(await check(client)))
      )
        throw new ProblemError('forbidden');
      const partition = await readPartition(client, partitionOf(route));
      if (!partition || partition.writeState !== 'active' || partition.movedTo !== null)
        throw new ProblemError('partition_unavailable');
      if (reported) await reportedYearRevision(client, route, account_id);
      const head = await generation.run(client, { route, account_id });
      const revision = createHash('sha256')
        .update(JSON.stringify([account_id, partition.epoch, head?.generation ?? null]))
        .digest('hex');
      const result = await work(client, partition.epoch, revision, !head);
      await client.query('COMMIT');
      alive();
      return result;
    });
  };
}
