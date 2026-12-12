import { setNativePartitionEpochForFixture } from '../support/native-partition-epoch.ts';
import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { createFollowCountsDriver } from './support/follow-counts-driver.ts';
import { json, problem, waitForFollowRead } from './support/personal-http.ts';

test('mounted private counts withhold totals after caller, home or management changes during assembly', async () => {
  const driver = await createFollowCountsDriver();
  try {
    const fixture = await driver.fixture('collection');
    await json(
      await driver.request(fixture.follower.credential, `/v1/follows/${fixture.target.targetId}`, {
        method: 'PUT',
        headers: { 'Idempotency-Key': JSON.stringify(randomUUID()) },
      }),
    );
    await driver.reconcile(fixture.follower, fixture.target);
    const database = driver.world.native.growth;
    for (const operation of ['target', 'outgoing'] as const) {
      let principal = operation === 'target' ? fixture.granted : fixture.follower;
      const path =
        operation === 'target' ? `/v1/followCounts/collection/${fixture.target.targetId}` : '/v1/followCounts/outgoing';
      const expected = operation === 'target' ? { ...fixture.target, followerCount: 1 } : { followingCount: 1 };
      await problem(
        await driver.request(principal.credential, `${path}?accountId=${fixture.other.accountId}`),
        400,
        'invalid_request',
      );
      const relation = operation === 'target' ? 'library.follow_count_total' : 'library.follow_count_owner';
      const route = routeOf(principal.accountId)!;
      const partition = partitionOf(route);
      const account = (
        await database.admin.query(
          'SELECT state,authn_fenced,minimum_authn_epoch FROM access.account WHERE route=$1 AND account_id=$2',
          [route, principal.accountId],
        )
      ).rows[0]!;
      const home = (
        await database.admin.query('SELECT epoch,moved_to FROM core.partition WHERE partition_no=$1', [partition])
      ).rows[0]!;
      const changes = [
        'floor',
        'state',
        'fenced',
        'epoch',
        'moved',
        ...(operation === 'target' ? (['management'] as const) : []),
      ] as const;
      for (const change of changes) {
        expect(await json(await driver.request(principal.credential, path))).toEqual(expected);
        const blocker = await database.admin.connect();
        let pending: Promise<Response> | undefined;
        try {
          try {
            await blocker.query('BEGIN');
            await blocker.query(`LOCK TABLE ${relation} IN ACCESS EXCLUSIVE MODE`);
            pending = driver.request(principal.credential, path);
            await waitForFollowRead(relation, database);
            if (change === 'management') {
              await driver.revokeManagement(fixture);
            } else if (change === 'epoch') {
              await setNativePartitionEpochForFixture(database, partition, home.epoch + 1);
            } else if (change === 'moved') {
              await database.admin.query(
                "UPDATE core.partition SET write_state='moved', moved_to='count-read-moved' WHERE partition_no=$1",
                [partition],
              );
            } else {
              const assignment = {
                floor: 'minimum_authn_epoch=minimum_authn_epoch+1',
                state: "state='suspended'",
                fenced: 'authn_fenced=true',
              }[change];
              await database.admin.query(`UPDATE access.account SET ${assignment} WHERE route=$1 AND account_id=$2`, [
                route,
                principal.accountId,
              ]);
            }
          } finally {
            try {
              await blocker.query('ROLLBACK');
            } finally {
              blocker.release();
            }
          }
          const unavailable = change === 'epoch' || change === 'moved';
          const refused = await problem(
            await pending!,
            change === 'management' ? 404 : unavailable ? 503 : 401,
            change === 'management' ? 'not_found' : unavailable ? 'dependency_unavailable' : 'invalid_credentials',
          );
          expect(refused).not.toHaveProperty('followerCount');
          expect(refused).not.toHaveProperty('followingCount');
        } finally {
          await pending;
          if (change === 'state' || change === 'fenced')
            await database.admin.query(
              'UPDATE access.account SET state=$3,authn_fenced=$4 WHERE route=$1 AND account_id=$2',
              [route, principal.accountId, account.state, account.authn_fenced],
            );
          if (change === 'floor' || change === 'state' || change === 'fenced')
            principal = await driver.reauthenticate(principal);
          if (change === 'epoch') await setNativePartitionEpochForFixture(database, partition, home.epoch);
          if (change === 'moved')
            await database.admin.query(
              "UPDATE core.partition SET write_state='active', moved_to=$2 WHERE partition_no=$1",
              [partition, home.moved_to],
            );
        }
      }
      if (operation === 'outgoing')
        expect(await json(await driver.request(principal.credential, path))).toEqual(expected);
    }
  } finally {
    await driver.close();
  }
}, 120_000);
