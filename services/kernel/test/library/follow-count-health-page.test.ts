import { expect, test } from 'bun:test';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { sampleFollowCountHealthPage } from '../../src/library/adapters/follow-count-health.ts';
import { registerFollowCountWork } from '../../src/library/adapters/follow-count-work.ts';
import { newId } from '../../src/route/route.ts';
import { createWorkClient } from '../../src/work/client.ts';
import { composeWork } from '../../src/work/registry.ts';
import { identityEpochDatabase } from '../semantic/support/identity-epoch.ts';

test('a retained predecessor sweep cannot absorb a new worker’s first or scheduled sample', async () => {
  const db = await identityEpochDatabase();
  const client = await createWorkClient(db.url, db.pool);
  const worker = await composeWork([{ name: 'library', register: registerFollowCountWork }], {
    databaseUrl: db.url,
    pool: db.pool,
    client,
  });
  try {
    const name = 'library.followCountSweep';
    const original = await client.enqueue({
      queueName: 'maintenance',
      workflowName: name,
      appVersion: 'previous-build',
      deduplicationID: name,
    });
    await db.admin.query(`UPDATE library.follow_count_health SET ready=true,
      sampled_at=statement_timestamp()-interval '1 day' WHERE node=0`);
    await worker.launch();
    const discovery = await client.triggerSchedule('library.followCounts.every-10-seconds');
    await discovery.getResult({ pollingIntervalMs: 20 });
    expect((await original.getStatus())?.status).toBe('ENQUEUED');
    const { rows } = await db.admin.query<{
      workflow_uuid: string;
      application_version: string;
      deduplication_id: string;
    }>(
      'SELECT workflow_uuid,application_version,deduplication_id FROM dbos.workflow_status WHERE name=$1 AND workflow_uuid<>$2',
      [name, original.workflowID],
    );
    const active = rows.find((row) => row.deduplication_id === `${name}:${DBOS.applicationVersion}`);
    expect(active).toMatchObject({
      application_version: DBOS.applicationVersion,
      deduplication_id: `${name}:${DBOS.applicationVersion}`,
    });
    expect(rows.filter((row) => row.deduplication_id !== null)).toHaveLength(1);
    await client.retrieveWorkflow(active!.workflow_uuid).getResult({ pollingIntervalMs: 100 });
    const topology = (await db.admin.query('SELECT count(*)::int AS homes FROM library.follow_count_partition')).rows[0]
      .homes;
    const samples = (await client.listWorkflowSteps(active!.workflow_uuid))?.filter(
      (step) => step.name === 'library.followCountSampleHomes',
    );
    expect(samples).toHaveLength(Math.floor(topology / 96) + 1);
    expect(
      (
        await db.admin.query(
          "SELECT FROM dbos.workflow_status WHERE parent_workflow_id=$1 AND name='library.followCountSweepBatch' LIMIT 1",
          [active!.workflow_uuid],
        )
      ).rowCount,
    ).toBe(0);
    expect(
      (
        await db.admin.query(
          "SELECT ready,members,sampled_at > statement_timestamp() - interval '295 seconds' AS current FROM library.follow_count_health WHERE node=0",
        )
      ).rows,
    ).toEqual([{ ready: true, members: topology, current: true }]);
  } finally {
    await worker.shutdown();
    await client.close();
    await db.close();
  }
}, 120_000);

test('follow health skips unchanged heartbeats and propagates pending and cleared work immediately', async () => {
  const db = await identityEpochDatabase();
  try {
    const homes = [16, 17];
    const sample = () => sampleFollowCountHealthPage(db, homes);
    const versions = async () =>
      (
        await db.admin.query(
          'SELECT node,xmin::text,ctid::text FROM library.follow_count_health WHERE node=ANY($1) ORDER BY node',
          [[0, 1, 18, 289, 290]],
        )
      ).rows;
    expect(await sample()).toEqual([]);
    const current = await versions();
    expect(current).toHaveLength(5);
    const writer = await db.admin.connect();
    try {
      await writer.query('BEGIN');
      await writer.query('SELECT FROM library.follow_count_partition WHERE partition_no=$1 FOR UPDATE', [homes[0]]);
      expect(await sample()).toEqual([]);
    } finally {
      await writer.query('ROLLBACK');
      writer.release();
    }
    expect(await versions()).toEqual(current);
    await db.admin.query(
      "UPDATE library.follow_count_health SET sampled_at=now()-interval '1 minute' WHERE node=$1",
      [289],
    );
    expect(await sample()).toEqual([]);
    expect(
      (
        await db.admin.query(
          "SELECT sampled_at>now()-interval '30 seconds' AS current FROM library.follow_count_health WHERE node=$1",
          [289],
        )
      ).rows[0].current,
    ).toBe(true);

    const route = homes[0]! * 16;
    const account = newId(route);
    await db.admin.query(
      'INSERT INTO library.follow_count_account_work (route,account_id,oldest_pending_at) VALUES ($1,$2,clock_timestamp())',
      [route, account],
    );
    expect(await sample()).toEqual([homes[0]!]);
    const pending = await versions();
    expect(pending).not.toEqual(current);
    expect(
      (
        await db.admin.query(
          'SELECT oldest_pending_at IS NOT NULL AS pending FROM library.follow_count_health WHERE node=0',
        )
      ).rows[0].pending,
    ).toBe(true);
    expect(await sample()).toEqual([homes[0]!]);
    expect(await versions()).toEqual(pending);
    await db.admin.query('DELETE FROM library.follow_count_account_work WHERE route=$1 AND account_id=$2', [
      route,
      account,
    ]);
    expect(await sample()).toEqual([]);
    expect(
      (await db.admin.query('SELECT oldest_pending_at FROM library.follow_count_health WHERE node=0')).rows[0]
        .oldest_pending_at,
    ).toBeNull();
  } finally {
    await db.close();
  }
}, 60_000);

test('a complete quiet group renews one heartbeat and a dirty sibling propagates through that heartbeat', async () => {
  const db = await identityEpochDatabase();
  const homes = Array.from({ length: 16 }, (_, index) => 32 + index);
  const leaves = homes.map((home) => 273 + home);
  const parent = Math.floor((leaves[0]! - 1) / 16);
  const sample = (selected = homes) => sampleFollowCountHealthPage(db, selected);
  const versions = async () =>
    (
      await db.admin.query('SELECT node,xmin::text FROM library.follow_count_health WHERE node=ANY($1) ORDER BY node', [
        leaves,
      ])
    ).rows;
  try {
    expect(await sample()).toEqual([]);
    await db.admin.query(
      "UPDATE library.follow_count_health SET sampled_at=now()-interval '6 minutes' WHERE node=ANY($1)",
      [[parent, ...leaves]],
    );
    const previous = await versions();
    expect(previous).toHaveLength(16);
    expect(await sample()).toEqual([]);
    expect(await versions()).toEqual(previous);
    const group = async () =>
      (
        await db.admin.query<{ fresh: boolean; pending: boolean }>(
          "SELECT sampled_at > now()-interval '30 seconds' AS fresh, oldest_pending_at IS NOT NULL AS pending FROM library.follow_count_health WHERE node=$1",
          [parent],
        )
      ).rows[0];
    expect(await group()).toEqual({ fresh: true, pending: false });
    const home = homes[0]!;
    const route = home * 16;
    const account = newId(route);
    await db.admin.query(
      'INSERT INTO library.follow_count_account_work (route,account_id,oldest_pending_at) VALUES ($1,$2,clock_timestamp())',
      [route, account],
    );
    expect(await sample([home])).toEqual([home]);
    expect(await group()).toEqual({ fresh: true, pending: true });
    expect(
      (
        await db.admin.query(
          'SELECT oldest_pending_at IS NOT NULL AS pending FROM library.follow_count_health WHERE node=0',
        )
      ).rows[0]?.pending,
    ).toBe(true);
    await db.admin.query('DELETE FROM library.follow_count_account_work WHERE route=$1 AND account_id=$2', [
      route,
      account,
    ]);
    expect(await sample([home])).toEqual([]);
    expect(await group()).toEqual({ fresh: true, pending: false });
    expect((await versions()).slice(1)).toEqual(previous.slice(1));
  } finally {
    await db.close();
  }
}, 60_000);
