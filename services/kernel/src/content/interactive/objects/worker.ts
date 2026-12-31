import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Pool } from 'pg';
import { PARTITIONS } from '../../../route/route.ts';
import type { WorkContext } from '../../../work/registry.ts';
import { withWritableNoticeRoute } from '../../notices.ts';
import { query, read } from '../../video/database.ts';
import type { ContentStorageConfig } from '../../work-config.ts';
import { disposeInteractivePackage } from './erasure.ts';
import { createInteractiveStore, interactiveObjectKey, type InteractiveStore } from './store.ts';
import due from './due.sql';
import homes from './due-homes.sql';
import lease from './lease.sql';
import forget from './forget.sql';

type Job = { kind: 'package' | 'object'; route: number; id: string; owner: string };
const budget = () => Date.now() + 10_000;
const windows = 32;

async function collect(pool: Pool, store: InteractiveStore | undefined, { kind, route, id, owner }: Job) {
  if (kind === 'package') {
    await withWritableNoticeRoute(pool, route, (db) => disposeInteractivePackage(db, owner, id, true), budget());
    return;
  }
  if (!store) return;
  const key = { route, id };
  const result = await withWritableNoticeRoute(
    pool,
    route,
    (db) => query<{ part_index: number }>(db)(lease, key),
    budget(),
  );
  const row = result.rows[0];
  if (!row) return;
  // Claims are now fenced. A timeout anywhere before the final commit leaves
  // the opaque key and its delivery obligation for the next lease holder.
  await store.remove(interactiveObjectKey(id, row.part_index));
  await withWritableNoticeRoute(pool, route, (db) => query(db)(forget, key), budget());
}

export async function interactiveMaintenancePage(
  pool: Pool,
  store: InteractiveStore | undefined,
  window = 0,
  stopAt = Infinity,
) {
  const work = await read(pool, budget(), async (db) => {
    const { rows } = await query<Job & { active: boolean }>(db)(due, {});
    const jobs: Job[] = rows.filter((row) => row.active);
    if (rows.length !== jobs.length) {
      const size = PARTITIONS / windows;
      const first_home = (window % windows) * size;
      const fallback = await query<Job>(db)(homes, { first_home, last_home: first_home + size });
      const known = new Set(jobs.map((row) => row.id));
      for (const row of fallback.rows) if (!known.has(row.id)) jobs.push(row);
    }
    return jobs.filter((row) => store || row.kind === 'package');
  });
  let failed = false;
  for (let i = 0; i < work.length && Date.now() < stopAt; i += 4) {
    const results = await Promise.allSettled(work.slice(i, i + 4).map((job) => collect(pool, store, job)));
    failed ||= results.some((result) => result.status === 'rejected');
  }
  if (failed) throw new Error('Interactive Post cleanup pending');
  return work.length > 0;
}

export async function registerInteractiveObjectWork(
  context: WorkContext,
  config: ContentStorageConfig | null,
  transport: (request: Request) => Promise<Response>,
) {
  const name = 'content.interactive.retire';
  const store = config ? createInteractiveStore(config, transport) : undefined;
  let busy = false;
  const dispatch = DBOS.registerStep(
    async (window: number, stopAt: number) => {
      if (busy || Date.now() >= stopAt) return;
      busy = true;
      try {
        for (let page = 0; page < 8 && Date.now() < stopAt; page++)
          if (!(await interactiveMaintenancePage(context.pool, store, window + page, stopAt))) break;
      } finally {
        busy = false;
      }
    },
    { name: name + '.page' },
  );
  DBOS.registerWorkflow(
    async (scheduled: Date) => {
      const first = Math.floor(scheduled.getTime() / 60_000) % windows;
      await dispatch(first, scheduled.getTime() + 45_000);
    },
    { name },
  );
  await context.client.applySchedules([
    {
      scheduleName: name + '.every-minute',
      workflowName: name,
      schedule: '* * * * *',
      queueName: 'maintenance',
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
  ]);
}
