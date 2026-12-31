import { randomUUID } from 'node:crypto';
import { withBoundedCommandConnection, withBoundedReadConnection } from '../../database/pool.ts';
import { partitionOf } from '../../route/route.ts';
import { retireWorkSchedule, startPageService, type WorkContext } from '../../work/registry.ts';
import { runFollowCountPartition } from '../application/index.ts';
import { FOLLOW_COUNT_ACCOUNT_EVENTS, type FollowCountPartitionPorts } from '../contract/index.ts';
import release from '../maintenance-schedule-finish.sql';
import accountHome from './follow-count-account-home.sql';
import accountKey from './follow-count-account-key.sql';
import {
  bootstrapFollowCountTargets,
  bootstrapNextFollowCountOwner,
  discoverFollowCountOwners,
} from './follow-count-bootstrap.ts';
import {
  sampleFollowCountHealth,
  sampleFollowCountHealthPage,
  sampleIdleFollowCountTree,
} from './follow-count-health.ts';
import homes from './follow-count-homes.sql';
import lease from './follow-count-lease.sql';
import { admitFollowCountAccount, reconcileFollowCountAccountPage } from './follow-count-lifecycle.ts';
import { ZERO_COUNT_KEY, workStepDeadline, type CountRuntime } from './follow-count-runtime.ts';
import { createFollowCountPager, FOLLOW_COUNT_POLL_MS } from './follow-count-scheduler.ts';
import { pendingFollowCountKeys } from './follow-count-source.ts';
import { deliverFollowCount } from './follow-count-target.ts';

const SCHEDULE = 'library.followCounts.every-10-seconds';

// One volatile seek key per active home. Every pass still reads the original account work
// and a replacement executor can start at the oldest row without restoring a private cursor.
export function followCountAccountSeeker(pool: CountRuntime['pool']) {
  const positions = new Map<number, { after_at: string; after_route: number; after_id: string }>();
  const first = { after_at: '-infinity', after_route: -1, after_id: ZERO_COUNT_KEY };
  return (partition: number) =>
    withBoundedReadConnection(pool, workStepDeadline(), async (tx) => {
      const after = positions.get(partition);
      const next = after ? await accountKey.run(tx, { partition, ...after }) : null;
      const row = next ?? (await accountKey.run(tx, { partition, ...first }));
      if (!row) {
        positions.delete(partition);
        return null;
      }
      if (!row.pendingAt) throw new Error('Missing follow count account timestamp');
      positions.set(partition, { after_at: row.pendingAt, after_route: row.route, after_id: row.account_id });
      return row.account_id;
    });
}

function nativePages(deps: CountRuntime, current: () => Promise<boolean>) {
  const { pool } = deps;
  async function page<T>(work: () => Promise<T>) {
    if (!(await current())) throw new Error('Follow count lease ended');
    return work();
  }
  const partition: FollowCountPartitionPorts = {
    targets: (home) => page(() => bootstrapFollowCountTargets(deps, home)),
    discover: (home) => page(() => discoverFollowCountOwners(deps, home)),
    owner: (home) => page(() => bootstrapNextFollowCountOwner(deps, home)),
    accountKey: followCountAccountSeeker(pool),
    accountPage: (id) => page(() => reconcileFollowCountAccountPage(deps, id)),
    pending: (home) => page(() => pendingFollowCountKeys(pool, home)),
    deliver: (key) => page(() => deliverFollowCount(deps, key)),
    sample: (home) => page(() => sampleFollowCountHealth(deps, home)),
  };
  return createFollowCountPager({
    idle: () => sampleIdleFollowCountTree(deps),
    homes: (after, size) =>
      withBoundedReadConnection(pool, workStepDeadline(), async (tx) => {
        const rows = await homes.run(tx, { after, size });
        return rows.map((row) => row.partition_no);
      }),
    sample: (homes) => page(() => sampleFollowCountHealthPage(deps, homes)),
    accountHome: (after) =>
      withBoundedReadConnection(pool, workStepDeadline(), async (tx) => {
        const row = await accountHome.run(tx, { after });
        return row ? partitionOf(row.route) : null;
      }),
    maintain: (home) => runFollowCountPartition(partition, home),
  });
}

function startFollowCounts(context: WorkContext) {
  const { pool } = context;
  const key = { schedule: SCHEDULE, ticket: randomUUID() };
  let stopped = false;
  let owned = false;
  let refreshAt = 0;
  let renewing: Promise<boolean> | undefined;
  let advance: ReturnType<typeof nativePages> | undefined;

  // Share renewals across all four lanes. A slow page may finish after a
  // takeover, but every change still needs its native fence and revision.
  async function current(): Promise<boolean> {
    if (stopped) return false;
    if (renewing) return renewing;
    const at = performance.now();
    if (at < refreshAt) return owned;
    owned = false;
    refreshAt = at + 1000;
    renewing = withBoundedCommandConnection(pool, workStepDeadline(), (tx) => lease.run(tx, key))
      .then((row) => {
        owned = row?.ticket === key.ticket;
        if (owned) refreshAt = at + 5000;
        else advance = undefined;
        return owned && !stopped;
      })
      .finally(() => {
        renewing = undefined;
      });
    return renewing;
  }
  const service = startPageService(
    pool,
    { consumer: 'library_follow_count_account', activeMs: 0, idleMs: FOLLOW_COUNT_POLL_MS },
    async () => {
      if (!(await current())) return false;
      advance ??= nativePages(context, current);
      try {
        return await advance();
      } catch (error) {
        if (stopped || !advance) return false;
        throw error;
      }
    },
  );
  return {
    async stop() {
      stopped = true;
      await service.stop();
      if (owned)
        await withBoundedCommandConnection(pool, workStepDeadline(), (tx) =>
          release.run(tx, { ...key, next_at: context.clock().toISOString() }),
        );
    },
  };
}

export async function registerFollowCountWork(context: WorkContext) {
  if (!context.addNativeEffects) throw new Error('Follow counts require committed native effect delivery');
  context.addNativeEffects([
    {
      name: 'library_follow_count_account',
      types: [...FOLLOW_COUNT_ACCOUNT_EVENTS],
      delivery: 'native',
      admit: admitFollowCountAccount,
    },
  ]);
  await retireWorkSchedule(context, {
    scheduleName: SCHEDULE,
    workflowName: 'library.followCountDiscovery',
    schedule: '*/10 * * * * *',
    queueName: 'maintenance',
  });
  if (!context.drainOriginals) context.addService(() => startFollowCounts(context));
}
