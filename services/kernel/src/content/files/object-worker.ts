import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Pool } from 'pg';
import { PARTITIONS, partitionOf } from '../../route/route.ts';
import { noEffect, runCommand } from '../../command/command.ts';
import { lockKnowledgeRevisionAccounts } from '../access-port.ts';
import type { WorkContext } from '../../work/registry.ts';
import { withWritableNoticeRoute } from '../notices.ts';
import { query, read } from '../video/database.ts';
import type { ContentStorageConfig } from '../work-config.ts';
import { createFileStore } from './object-store.ts';
import { chunkKey, type FileStore } from './objects.ts';
import { maintainDrive } from './cleanup.ts';
import due from './due-objects.sql';
import homes from './due-object-homes.sql';
import lease from './lease-object.sql';
import forget from './forget-object.sql';
import expired from './expired-transfers.sql';
import expireSave from './expire-save.sql';
import expireMusic from './expire-music.sql';

type Key = { route: number; id: string };
type Transfer = Key & { owner: string; kind: 'music' | 'save' };
const budget = () => Date.now() + 10_000;
const turns = 32;
function range(window: number) {
  const size = PARTITIONS / turns;
  const first_home = (window % turns) * size;
  return { first_home, last_home: first_home + size };
}

async function removeObject(pool: Pool, store: FileStore, { route, id }: Key) {
  const key = { route, id };
  const claim = await withWritableNoticeRoute(pool, route, (db) => query(db)(lease, key), budget());
  if (!claim.rowCount) return;
  // The delete is idempotent. On failure or interruption the lease expires and
  // the delivery barrier stays closed until a retry has confirmed removal.
  await store.remove(chunkKey(id));
  await withWritableNoticeRoute(pool, route, (db) => query(db)(forget, key), budget());
}

export async function purgeObjectPage(pool: Pool, store: FileStore, window = 0, stopAt = Infinity) {
  const work = await read(pool, budget(), async (db) => {
    const prefix = (await query<Key & { active: boolean }>(db)(due, {})).rows;
    const keys = prefix.filter((row) => row.active);
    return {
      keys: prefix.length && !keys.length ? (await query<Key>(db)(homes, range(window))).rows : keys,
      more: prefix.length === 64,
    };
  });
  for (let i = 0; i < work.keys.length && Date.now() < stopAt; i += 8) {
    const jobs = work.keys.slice(i, i + 8).map((key) => removeObject(pool, store, key));
    const failure = (await Promise.allSettled(jobs)).find((job) => job.status === 'rejected');
    if (failure) throw new Error('File object retirement pending');
  }
  return work.more;
}

export async function expireTransferPage(pool: Pool, clock: () => Date, window: number) {
  const before = new Date(clock().getTime() - 7 * 24 * 3600_000).toISOString();
  const entries = await read(
    pool,
    budget(),
    async (db) => (await query<Transfer>(db)(expired, { ...range(window), before })).rows,
  );
  for (const { route, id, kind, owner } of entries) {
    const input = { route, id, owner, before };
    if (kind === 'music') {
      // Terminal erasure may have fenced the account since discovery. Never
      // register an owner recovery reference after its cleanup proof.
      await runCommand(
        pool,
        { maintenance: true, partition: partitionOf(route), deadline: budget(), clock },
        async (db) => {
          if ((await lockKnowledgeRevisionAccounts(db, owner, owner, route)) !== 'active') return noEffect(null);
          if (!(await query(db)(expireMusic, input)).rowCount) return noEffect(null);
          return { value: null, events: [{ type: 'com.rezics.content.music.changed.v1', subject: id, data: {} }] };
        },
      );
    } else {
      await withWritableNoticeRoute(
        pool,
        route,
        async (db) => {
          await query(db)(expireSave, input);
        },
        budget(),
      );
    }
  }
}

export async function registerObjectWork(
  context: WorkContext,
  config: ContentStorageConfig | null,
  transport: (request: Request) => Promise<Response>,
) {
  const name = 'content.files.retire';
  const store = config ? createFileStore(config, transport) : undefined;
  const { pool, clock } = context;
  let busy = false;
  const dispatch = DBOS.registerStep(
    async (first: number, stopAt: number) => {
      if (busy || Date.now() >= stopAt) return;
      busy = true;
      try {
        // Active inventory expiry, Drive cleanup and provider deletion progress
        // independently, including when a storage provider is unavailable.
        const jobs = await Promise.allSettled([
          expireTransferPage(pool, clock, first),
          maintainDrive({ pool, clock }, range(first)),
          (async () => {
            if (!store) return;
            for (let step = 0; step < turns && Date.now() < stopAt; step++)
              if (!(await purgeObjectPage(pool, store, first + step, stopAt))) break;
          })(),
        ]);
        if (jobs.some((job) => job.status === 'rejected')) throw new Error('File maintenance pending');
      } finally {
        busy = false;
      }
    },
    { name: name + '.page' },
  );
  DBOS.registerWorkflow(
    async (scheduled: Date) => {
      const first = Math.floor(scheduled.getTime() / 60_000) % turns;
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
