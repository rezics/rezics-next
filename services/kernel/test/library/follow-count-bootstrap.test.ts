import { afterEach, expect, test } from 'bun:test';
import { bootstrapNextFollowCountOwner } from '../../src/library/follow-count-bootstrap.ts';
import { bootstrapFollowCountOwner, reconcileFollowCountSource } from '../../src/library/follow-count-source.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { drainEffects } from '../support/account-deletion.ts';
import { createFollowCountsDriver, type NativeFollowCountsDriver } from './support/follow-counts-driver.ts';

let driver: NativeFollowCountsDriver | undefined;
afterEach(async () => {
  await driver?.close();
  driver = undefined;
});

test('native bootstrap persists finite 100-key coverage and preserves a newer negative behind its cursor', async () => {
  driver = await createFollowCountsDriver();
  const fixture = await driver.fixture('collection');
  const { world } = driver;
  const deps = { pool: world.native.pool, client: world.native.workClient };
  const targets = [];
  for (let i = 0; i < 101; i++) targets.push(await driver.additionalOutgoing(fixture.follower));
  await driver.requireOwnerBootstrap(fixture.follower);
  const args = [routeOf(fixture.follower.accountId), fixture.follower.accountId];
  const first = targets.toSorted((a, b) => a.targetId.localeCompare(b.targetId))[0]!;
  // Model one previously unseeded live edge among 100 captured rows. A page
  // that blindly counts input or only advances over inserts would be wrong.
  const gap = await world.native.pool.query(
    `WITH missing AS (
       DELETE FROM library.follow_count_source
         WHERE route=$1 AND account_id=$2 AND target_id=$3 AND revision=1 AND source_following
         RETURNING route, account_id
     )
     UPDATE library.follow_count_owner o SET observed_live_count=o.observed_live_count-1
     FROM missing m WHERE (o.route,o.account_id)=(m.route,m.account_id)`,
    [...args, first.targetId],
  );
  expect(gap.rowCount).toBe(1);
  const page = await bootstrapFollowCountOwner(deps, fixture.follower.accountId);
  expect(page).toEqual({ examined: 100, complete: false });
  const checkpoint = (
    await world.native.reader.query(
      'SELECT bootstrap_upper,bootstrap_after,bootstrap_complete FROM library.follow_count_owner WHERE route=$1 AND account_id=$2',
      args,
    )
  ).rows[0];
  expect(checkpoint.bootstrap_complete).toBe(false);
  expect(checkpoint.bootstrap_after).not.toBeNull();
  const oldId = `library:follow-count:bootstrap:${fixture.follower.accountId}:${checkpoint.bootstrap_upper}:${checkpoint.bootstrap_after}`;
  expect(await world.native.workClient.getWorkflow(oldId)).toBeUndefined();
  const response = await driver.request(fixture.follower.credential, `/v1/follows/${first.targetId}`, {
    method: 'DELETE',
    headers: { 'Idempotency-Key': JSON.stringify(crypto.randomUUID()) },
  });
  expect(response.status).toBe(200);
  const key = { accountId: fixture.follower.accountId, ...first };
  const negative = await reconcileFollowCountSource(deps, key);
  expect(negative?.eligible).toBe(false);
  const home = partitionOf(routeOf(fixture.follower.accountId)!);
  expect(await bootstrapNextFollowCountOwner(deps, home)).toEqual({ examined: 1, complete: true });
  expect(await bootstrapFollowCountOwner(deps, fixture.follower.accountId)).toEqual({ examined: 0, complete: true });
  expect(await reconcileFollowCountSource(deps, key)).toEqual(negative);
  const after = (
    await world.native.reader.query(
      'SELECT bootstrap_upper,observed_live_count::text FROM library.follow_count_owner WHERE route=$1 AND account_id=$2',
      args,
    )
  ).rows[0];
  expect(after.bootstrap_upper).toBe(checkpoint.bootstrap_upper);
  expect(after.observed_live_count).toBe('100');
}, 240_000);

test('follow activity and suspension use committed native work without SDK dispatch', async () => {
  driver = await createFollowCountsDriver();
  const { follower } = await driver.fixture('collection');
  const { native } = driver.world;
  const target = await driver.additionalOutgoing(follower);
  await driver.reconcile(follower, target);
  const route = routeOf(follower.accountId)!;
  const source = async () =>
    (
      await native.reader.query(
        `SELECT desired_eligible, pending_since, EXISTS (
           SELECT 1 FROM library.follow_count_account_work WHERE route=$1 AND account_id=$2
         ) AS pending_account FROM library.follow_count_source
         WHERE route=$1 AND account_id=$2 AND target_id=$3`,
        [route, follower.accountId, target.targetId],
      )
    ).rows[0];
  expect(await source()).toEqual({ desired_eligible: true, pending_since: null, pending_account: false });
  await native.resume();
  try {
    const activityDeadline = Date.now() + 60_000;
    for (;;) {
      const activity = (
        await native.reader.query(
          `SELECT c.state,c.workflow_id,c.coordinate_only,
                  concat_ws('.',e.partition_no,e.epoch,e.position,e.event_seq) AS source
           FROM core.history_event_consumer c JOIN core.outbox e USING(partition_no,position,event_seq)
           WHERE c.partition_no=$1 AND c.consumer='library_follow_activity'
             AND e.type='com.rezics.library.follow.updated.v1' AND e.subject=$2 AND e.data->>'targetId'=$3
           ORDER BY c.position DESC,c.event_seq DESC LIMIT 1`,
          [partitionOf(route), follower.accountId, target.targetId],
        )
      ).rows[0];
      if (activity?.state === 'completed') {
        expect(activity.coordinate_only).toBe(true);
        expect(await native.workClient.getWorkflow(activity.workflow_id)).toBeUndefined();
        expect(await native.workClient.getWorkflow(`follow-feed:${activity.source}:start`)).toBeUndefined();
        break;
      }
      if (Date.now() >= activityDeadline) throw new Error('Follow activity did not settle');
      await Bun.sleep(100);
    }
    await driver.accountState(follower.accountId, 'suspended');
    await drainEffects(native.pool, partitionOf(route));
    const { rows } = await native.reader.query(
      `SELECT c.state, c.workflow_id, e.id FROM core.history_event_consumer c
       JOIN core.outbox e USING(partition_no,position,event_seq)
       JOIN library.follow_count_account_signal s ON s.event_id=e.id::text AND s.route=$1 AND s.account_id=$2
       WHERE c.partition_no=($1::integer >> 4) AND c.consumer='library_follow_count_account'
         AND e.type='com.rezics.access.account.suspended.v1' LIMIT 2`,
      [route, follower.accountId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].state).toBe('transferred');
    expect(await native.workClient.getWorkflow(rows[0].workflow_id)).toBeUndefined();
    expect(await native.workClient.getWorkflow(`library:follow-count:account:${rows[0].id}`)).toBeUndefined();
    const deadline = Date.now() + 60_000;
    for (;;) {
      const row = await source();
      if (!row.desired_eligible && !row.pending_since && !row.pending_account) break;
      if (Date.now() >= deadline) throw new Error('Follow suspension did not drain');
      await Bun.sleep(100);
    }
  } finally {
    await native.hold();
  }
}, 240_000);

test('native capture releases source work and delivery uses current source after explicit withdrawal', async () => {
  driver = await createFollowCountsDriver();
  const fixture = await driver.fixture('collection');
  const target = await driver.additionalOutgoing(fixture.follower);
  const captured = await driver.capture(fixture.follower, target);
  const response = await driver.request(fixture.follower.credential, `/v1/follows/${target.targetId}`, {
    method: 'DELETE',
    headers: { 'Idempotency-Key': JSON.stringify(crypto.randomUUID()) },
  });
  expect(response.status).toBe(200);
  const { world } = driver;
  const replacement = await reconcileFollowCountSource(
    { pool: world.native.pool, client: world.native.workClient },
    {
      accountId: fixture.follower.accountId,
      ...target,
    },
  );
  expect(replacement?.eligible).toBe(false);
  await driver.deliver(captured);
  const rows = (await driver.inspect(fixture.follower, target)).targetRows;
  expect(
    rows.some(
      ({ relation, row }) =>
        relation === 'library.follow_count_pair' &&
        typeof row === 'object' &&
        row !== null &&
        'eligible' in row &&
        row.eligible === false,
    ),
  ).toBe(true);
}, 240_000);
