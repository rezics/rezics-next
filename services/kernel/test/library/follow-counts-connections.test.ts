import { afterAll, beforeAll, expect, test } from 'bun:test';
import { once } from 'node:events';
import { Pool, type PoolClient } from 'pg';
import { withQueryAccounting } from '../../src/database/pool.ts';
import { admitPrivateFollowRead } from '../../src/library/follow-read-admission.ts';
import {
  sampleFollowCountHealthPage,
  sampleIdleFollowCountTree,
} from '../../src/library/adapters/follow-count-health.ts';
import {
  readFollowCountHealthObservation,
  requireFollowCountHealth,
  withFollowCountReadConnection,
} from '../../src/library/adapters/follow-count-observation.ts';
import { createFollowCountsDriver, type NativeFollowCountsDriver } from './support/follow-counts-driver.ts';

let driver: NativeFollowCountsDriver;
beforeAll(async () => {
  driver = await createFollowCountsDriver();
  // The dependency faults need exclusive table locks. A suspended executor
  // may still be in a transaction that holds an earlier reader lock.
  await driver.world.native.resume();
}, 120_000);
afterAll(async () => {
  await driver?.close();
}, 60_000);

function singleConnection() {
  const pool = new Pool({
    connectionString: driver.world.native.databaseUrl,
    max: 1,
    connectionTimeoutMillis: 2_000,
    query_timeout: 2_000,
  });
  const removed = () => once(pool, 'remove', { signal: AbortSignal.timeout(5_000) });
  async function close(held?: PoolClient) {
    try {
      held?.release();
    } finally {
      try {
        await driver.fault('clear');
      } finally {
        await pool.end();
      }
    }
  }
  return { pool, removed, close };
}

test.serial('private Follow admission bounds owner and home locks and discards expired checkouts', async () => {
  const owner = await driver.world.native.accountActor('owner');
  const { pool, removed, close } = singleConnection();
  let held: PoolClient | undefined;
  const observe = (startedAt: number, expected?: Awaited<ReturnType<typeof admitPrivateFollowRead>>) => {
    const cost = { connections: 0, queries: [] as string[] };
    const run = () => admitPrivateFollowRead(pool, owner, startedAt + 100, expected);
    return {
      cost,
      run: () =>
        withQueryAccounting(
          {
            connection(dispatch) {
              cost.connections++;
              return dispatch();
            },
            query(sql, _operands, dispatch) {
              cost.queries.push(sql);
              return dispatch();
            },
          },
          run,
        ),
    };
  };
  try {
    const initial = await admitPrivateFollowRead(pool, owner, Date.now() + 2_000);
    expect(await admitPrivateFollowRead(pool, owner, Date.now() + 2_000, initial)).toEqual(initial);

    for (const fault of ['owner_admission_unavailable', 'home_admission_unavailable'] as const) {
      await driver.fault(fault);
      const observed = observe(Date.now(), initial);
      const released = removed();
      const startedAt = Date.now();
      await expect(observed.run()).rejects.toThrow();
      expect(Date.now() - startedAt).toBeLessThan(1_000);
      await released;
      expect(observed.cost.connections).toBe(1);
      expect(observed.cost.queries).not.toContain('ROLLBACK');
      expect(pool.totalCount).toBe(0);
      await driver.fault('clear');
      expect(await admitPrivateFollowRead(pool, owner, Date.now() + 2_000, initial)).toEqual(initial);
    }

    held = await pool.connect();
    const client = held;
    const query = client.query;
    let dispatched = 0;
    held.query = ((...args: unknown[]) => {
      dispatched++;
      return Reflect.apply(query, client, args);
    }) as PoolClient['query'];
    const observed = observe(Date.now());
    const released = removed();
    const startedAt = Date.now();
    await expect(observed.run()).rejects.toThrow();
    expect(Date.now() - startedAt).toBeLessThan(1_000);
    held.release();
    held = undefined;
    await released;
    expect(dispatched).toBe(0);
    expect(observed.cost).toEqual({ connections: 1, queries: [] });
    expect(pool.waitingCount).toBe(0);
    expect(await admitPrivateFollowRead(pool, owner, Date.now() + 2_000, initial)).toEqual(initial);
  } finally {
    await close(held);
  }
});

test.serial(
  'expired health, total, outgoing and queued reads release capacity and retain work accounting',
  async () => {
    const { pool, removed, close } = singleConnection();
    let held: PoolClient | undefined;
    const read = () => requireFollowCountHealth(pool, Date.now() + 1_000);
    const blockedCountRead = (statement: string) => (deadline: number) =>
      withFollowCountReadConnection(pool, deadline, async (tx) => {
        await tx.query(statement);
        // Expiry must stop a multi-query callback before its next SQL.
        return tx.query('SELECT 42 AS answer');
      });
    try {
      await driver.observeHealth();
      await driver.world.native.resume();
      expect((await read()).sampledAt).toBeString();
      for (const [fault, observe, queries] of [
        ['projection_unready', (deadline: number) => requireFollowCountHealth(pool, deadline), 1],
        ['consumer_lag_unavailable', (deadline: number) => requireFollowCountHealth(pool, deadline), 2],
        ['total_unavailable', blockedCountRead('SELECT total FROM library.follow_count_total LIMIT 1'), 1],
        [
          'outgoing_unavailable',
          blockedCountRead('SELECT observed_live_count FROM library.follow_count_owner LIMIT 1'),
          1,
        ],
      ] as const) {
        await driver.fault(fault);
        const cost = { connections: 0, queries: 0 };
        const released = removed();
        const startedAt = Date.now();
        await expect(
          withQueryAccounting<unknown>(
            {
              connection(dispatch) {
                cost.connections++;
                return dispatch();
              },
              query(_sql, _operands, dispatch) {
                cost.queries++;
                return dispatch();
              },
            },
            () => observe(startedAt + 100),
          ),
        ).rejects.toThrow();
        expect(Date.now() - startedAt).toBeLessThan(1_000);
        await released;
        expect(cost).toEqual({ connections: 1, queries });
        expect(pool.totalCount).toBe(0);
        // Keep the dependency locked: even a blocked server query cannot hold
        // the only checkout needed by a subsequent independent reader.
        expect((await pool.query('SELECT 42 AS answer')).rows).toEqual([{ answer: 42 }]);
        await driver.fault('clear');
        expect((await read()).consumerObservedAt).toBeString();
      }
      held = await pool.connect();
      const client = held;
      const query = client.query;
      let dispatched = 0;
      held.query = ((...args: unknown[]) => {
        dispatched++;
        return Reflect.apply(query, client, args);
      }) as PoolClient['query'];
      const released = removed();
      const startedAt = Date.now();
      await expect(requireFollowCountHealth(pool, startedAt + 100)).rejects.toThrow();
      expect(Date.now() - startedAt).toBeLessThan(1_000);
      held.release();
      held = undefined;
      await released;
      expect(dispatched).toBe(0);
      expect(pool.waitingCount).toBe(0);
      expect((await read()).sampledAt).toBeString();
    } finally {
      await close(held);
    }
  },
  120_000,
);

test.serial(
  'idle Follow sampling covers all installed homes once and preserves pending age, placement, restore and Effects',
  async () => {
    const {
      native,
      accounts: { owner },
    } = driver.world;
    const { pool, close } = singleConnection();
    const idle = () => sampleIdleFollowCountTree({ pool });
    const pending = () => sampleFollowCountHealthPage({ pool, client: native.workClient }, [owner.partition]);
    const tx = await native.reader.connect();
    try {
      // Wait for the registered sweep, including bootstrap and prior pending work.
      const deadline = Date.now() + 60_000;
      await native.resume();
      const start = (await tx.query<{ t: string }>('SELECT clock_timestamp()::text AS t')).rows[0]!.t;
      try {
        while (
          !(await tx.query('SELECT 1 FROM library.follow_count_health WHERE node=0 AND idle_at >= $1', [start]))
            .rowCount
        ) {
          if (Date.now() >= deadline) throw new Error('Scheduled all-home idle sample missing');
          await Bun.sleep(100);
        }
      } finally {
        await native.hold();
      }

      // An in-flight admission is absent from the snapshot. The sampler must
      // neither wait on the home writer nor extend its timestamp after commit.
      await tx.query('BEGIN');
      await tx.query('SELECT 1 FROM core.partition WHERE partition_no=$1 FOR UPDATE', [owner.partition]);
      await tx.query(
        `INSERT INTO library.follow_count_account_work(route,account_id,oldest_pending_at)
         VALUES($1,$2,statement_timestamp())`,
        [owner.route, owner.id],
      );
      const cost = { connections: 0, queries: 0 };
      expect(
        await withQueryAccounting(
          {
            connection(dispatch) {
              cost.connections++;
              return dispatch();
            },
            query(_sql, _operands, dispatch) {
              cost.queries++;
              return dispatch();
            },
          },
          idle,
        ),
      ).toBe(true);
      expect(cost).toEqual({ connections: 1, queries: 4 });
      const root = async () => {
        const result = await tx.query<{
          idle_at: string;
          idle_effect_at: string;
          oldest_pending_at: string | null;
          writes: number;
        }>(
          `SELECT idle_at::text,idle_effect_at::text,oldest_pending_at::text,
             (SELECT count(*)::int FROM library.follow_count_health h WHERE h.xmin=r.xmin) AS writes
           FROM library.follow_count_health r WHERE node=0`,
        );
        return result.rows[0]!;
      };
      const observed = await root();
      expect(observed.writes).toBe(1);
      await tx.query('COMMIT');
      expect(await idle()).toBe(false);
      expect(await root()).toEqual(observed);
      expect(await pending()).toEqual([owner.partition]);
      const admitted = await readFollowCountHealthObservation(tx);
      expect(admitted.oldestPendingAt).toBeString();

      // Draining the work cannot clear pending evidence until the home itself is sampled again.
      await tx.query('DELETE FROM library.follow_count_account_work WHERE route=$1 AND account_id=$2', [
        owner.route,
        owner.id,
      ]);
      expect(await idle()).toBe(false);
      expect((await root()).oldest_pending_at).toBe(admitted.oldestPendingAt);
      expect(await pending()).toEqual([]);
      expect(await idle()).toBe(true);

      // A formerly open home must still be covered when a new sweep runs.
      expect(
        (
          await tx.query('UPDATE library.follow_count_partition SET opened=false WHERE partition_no=$1', [
            owner.partition,
          ])
        ).rowCount,
      ).toBe(1);
      expect(await idle()).toBe(false);
      expect(await pending()).toEqual([]);
      expect(await idle()).toBe(true);

      // With an expired private sample, only the matching observation can supply time.
      await tx.query('BEGIN');
      await tx.query(
        "UPDATE library.follow_count_health SET sampled_at=clock_timestamp()-interval '10 minutes' WHERE node=0",
      );
      expect((await readFollowCountHealthObservation(tx)).sampledAt).toBe((await root()).idle_effect_at);
      for (const fault of [
        'UPDATE library.follow_count_health SET ready=false WHERE node=0',
        "UPDATE library.follow_count_health SET idle_at=clock_timestamp()+interval '1 minute' WHERE node=0",
        'UPDATE library.follow_count_health SET idle_restore=gen_random_uuid() WHERE node=0',
        'UPDATE core.partition_coverage SET generation=gen_random_uuid() WHERE singleton',
        "UPDATE library.follow_count_health SET oldest_pending_at=clock_timestamp()-interval '5 minutes' WHERE node=0",
        "UPDATE core.consumer_lag SET oldest_pending_at=clock_timestamp()-interval '6 minutes' WHERE consumer='effects'",
      ]) {
        await tx.query('SAVEPOINT fault');
        expect((await tx.query(fault)).rowCount).toBe(1);
        await expect(readFollowCountHealthObservation(tx)).rejects.toThrow();
        await tx.query('ROLLBACK TO fault');
      }
      await tx.query('ROLLBACK');

      await tx.query("UPDATE core.consumer_lag SET consumer='held_effects' WHERE consumer='effects'");
      expect(await idle()).toBe(false);
      await expect(readFollowCountHealthObservation(tx)).rejects.toThrow();
      await tx.query("UPDATE core.consumer_lag SET consumer='effects' WHERE consumer='held_effects'");

      // The relay admits old work under its original timestamp and then
      // clears lag. Neither a recent base sample nor that poll covers it.
      await tx.query(`UPDATE core.consumer_lag SET observed_at=clock_timestamp(),
                     oldest_pending_at=clock_timestamp()-interval '6 minutes' WHERE consumer='effects'`);
      expect(await idle()).toBe(true);
      await tx.query('BEGIN');
      await tx.query(
        `INSERT INTO library.follow_count_account_work(route,account_id,oldest_pending_at)
         SELECT $1,$2,oldest_pending_at FROM core.consumer_lag WHERE consumer='effects'`,
        [owner.route, owner.id],
      );
      await tx.query(
        "UPDATE core.consumer_lag SET observed_at=clock_timestamp(),oldest_pending_at=NULL WHERE consumer='effects'",
      );
      await tx.query('COMMIT');
      expect(await idle()).toBe(false);
      await expect(readFollowCountHealthObservation(tx)).rejects.toThrow();
      expect(await pending()).toEqual([owner.partition]);
      await expect(readFollowCountHealthObservation(tx)).rejects.toThrow();
      await tx.query('DELETE FROM library.follow_count_account_work WHERE route=$1 AND account_id=$2', [
        owner.route,
        owner.id,
      ]);
      expect(await pending()).toEqual([]);
      expect(await idle()).toBe(true);
      expect((await readFollowCountHealthObservation(tx)).oldestPendingAt).toBeNull();
    } finally {
      await tx.query('ROLLBACK');
      tx.release();
      await close();
    }
  },
  120_000,
);
