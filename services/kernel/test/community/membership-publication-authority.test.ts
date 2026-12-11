import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { closeCommunityDrivers, createCommunityDriver, queryCommunityDatabase } from './community-driver.ts';
import { characterRequest } from './character-journey.ts';
import type { CommunityDriver } from '../../../../specs/community-driver.ts';

setDefaultTimeout(180_000);

let driver: CommunityDriver;
let fixture: Awaited<ReturnType<CommunityDriver['provision']>>;

const key = (value: string) => JSON.stringify(value);
const authorityQuery = `
  SELECT home_no AS "homeNo", epoch::text AS epoch
    FROM core.publication_authority_epoch
   WHERE home_no = ANY($1::integer[])
   ORDER BY array_position($1::integer[], home_no)`;

beforeAll(async () => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  driver = await createCommunityDriver();
  fixture = await driver.provision();
});

afterAll(async () => {
  await driver?.close();
  await closeCommunityDrivers();
});

test('Realm join and leave update only their publication-authority home and rollbacks retain the prior basis', async () => {
  const suffix = crypto.randomUUID();
  const realmResponse = await driver.request({
    actor: fixture.owner,
    method: 'POST',
    path: '/v1/realms',
    key: key(`${suffix}-realm`),
    body: { title: 'Membership authority Realm', visibility: 'protected', contextId: fixture.contextId },
  });
  expect(realmResponse.status).toBe(201);
  const realmId = ((await realmResponse.json()) as { realm: { realmId: string } }).realm.realmId;
  const placements = await queryCommunityDatabase<{ route: number }>(
    'SELECT route FROM community.realm WHERE realm_id = $1',
    [realmId],
  );
  expect(placements).toHaveLength(1);
  const route = placements[0]!.route;
  const homeNo = Math.floor(route / 16);
  const unrelatedHomeNo = (homeNo + 1) % 4096;
  const beforeJoin = await queryCommunityDatabase<{ homeNo: number; epoch: string }>(authorityQuery, [
    [homeNo, unrelatedHomeNo],
  ]);
  expect(beforeJoin.map((row) => row.homeNo)).toEqual([homeNo, unrelatedHomeNo]);

  const join = await driver.request({
    actor: fixture.owner,
    method: 'POST',
    path: `/v1/realms/${realmId}/members`,
    key: key(`${suffix}-join`),
    body: { accountId: fixture.member.id },
  });
  expect(join.status).toBe(202);
  await driver.settle();
  const afterJoin = await queryCommunityDatabase<{ homeNo: number; epoch: string }>(authorityQuery, [
    [homeNo, unrelatedHomeNo],
  ]);
  expect(afterJoin[0]!.epoch).not.toBe(beforeJoin[0]!.epoch);
  expect(afterJoin[1]!.epoch).toBe(beforeJoin[1]!.epoch);

  await queryCommunityDatabase(
    `DO $publication_authority_rollback$
     DECLARE before_epoch bigint; during_epoch bigint;
     BEGIN
       SELECT epoch INTO before_epoch FROM core.publication_authority_epoch WHERE home_no = ${homeNo};
       DELETE FROM community.realm_member
        WHERE route = ${route} AND realm_id = '${realmId}'::uuid AND account_id = '${fixture.member.id}'::uuid
          AND upper_inf(valid);
       SELECT epoch INTO during_epoch FROM core.publication_authority_epoch WHERE home_no = ${homeNo};
       IF during_epoch <> before_epoch + 1 THEN
         RAISE EXCEPTION 'Realm membership deletion did not invalidate its home';
       END IF;
       RAISE EXCEPTION 'rollback membership deletion' USING ERRCODE = 'Z0001';
     EXCEPTION WHEN SQLSTATE 'Z0001' THEN NULL;
     END;
     $publication_authority_rollback$;`,
  );
  const afterRollback = await queryCommunityDatabase<{ homeNo: number; epoch: string }>(authorityQuery, [
    [homeNo, unrelatedHomeNo],
  ]);
  expect(afterRollback).toEqual(afterJoin);

  const leave = await driver.request({
    actor: fixture.member,
    method: 'DELETE',
    path: `/v1/realms/${realmId}/membership`,
    key: key(`${suffix}-leave`),
  });
  expect(leave.status).toBe(202);
  await driver.settle();
  const afterLeave = await queryCommunityDatabase<{ homeNo: number; epoch: string }>(authorityQuery, [
    [homeNo, unrelatedHomeNo],
  ]);
  expect(afterLeave[0]!.epoch).not.toBe(afterRollback[0]!.epoch);
  expect(afterLeave[1]!.epoch).toBe(afterRollback[1]!.epoch);
});

test('the first two protected admissions share one member role without disclosing the Realm to an outsider', async () => {
  const response = await driver.request({
    actor: fixture.owner,
    method: 'POST',
    path: '/v1/realms',
    key: key(crypto.randomUUID()),
    body: { title: 'Protected Character readers', visibility: 'protected', contextId: fixture.contextId },
  });
  expect(response.status).toBe(201);
  const { realm } = (await response.json()) as { realm: { realmId: string } };
  const path = `/v1/realms/${realm.realmId}`;
  const members = [fixture.member, fixture.subjectOwner];
  const joined = await Promise.all(
    members.map((member) =>
      driver.request({
        actor: fixture.owner,
        method: 'POST',
        path: `${path}/members`,
        key: key(crypto.randomUUID()),
        body: { accountId: member.id },
      }),
    ),
  );
  expect(joined.map(({ status }) => status)).toEqual([202, 202]);
  await driver.settle();
  const roles = await queryCommunityDatabase(
    `SELECT subject_kind, subject_id, subject_role, grant_role FROM access.resource_role_grant
     WHERE resource_id=$1 AND grant_role='community.realm.member' AND upper_inf(valid)`,
    [realm.realmId],
  );
  expect(roles).toEqual([
    {
      subject_kind: 'identity',
      subject_id: realm.realmId,
      subject_role: 'member',
      grant_role: 'community.realm.member',
    },
  ]);
  for (const actor of members) {
    expect((await driver.request({ actor, method: 'GET', path })).status).toBe(200);
    const membership = await driver.request({ actor, method: 'GET', path: `${path}/members/me` });
    expect(membership.status).toBe(200);
    expect(await membership.json()).toMatchObject({ state: 'member' });
  }
  for (const actor of [fixture.outsider, null])
    expect((await driver.request({ actor, method: 'GET', path })).status).toBe(404);
});

test('replaying a protected Realm ban clears only its membership follow and preserves an explicit follow', async () => {
  const { owner, member } = fixture;
  const join = async (title: string) => {
    const { realm } = await characterRequest<{ realm: { realmId: string } }>(
      driver,
      {
        actor: owner,
        method: 'POST',
        path: '/v1/realms',
        body: { title, visibility: 'protected', contextId: fixture.contextId },
      },
      201,
    );
    await characterRequest(
      driver,
      { actor: owner, method: 'POST', path: `/v1/realms/${realm.realmId}/members`, body: { accountId: member.id } },
      202,
    );
    await driver.settle();
    return realm.realmId;
  };
  const implied = await join('Implied reader follow');
  const explicit = await join('Explicit reader follow');
  await characterRequest(driver, { actor: member, method: 'PUT', path: `/v1/follows/${explicit}` });
  await driver.settle();
  const state = async (realmId: string) =>
    (
      await queryCommunityDatabase<{ reason: string | null; held: boolean; events: number }>(
        `SELECT
         (SELECT reason FROM library.follow WHERE account_id = $1 AND target_id = $2) AS reason,
         EXISTS(SELECT 1 FROM access.membership_inverse WHERE account_id = $1 AND kind='realm' AND group_id = $2) AS held,
         (SELECT count(*)::int FROM core.outbox WHERE type='com.rezics.library.follow.updated.v1'
          AND subject=$1::text AND data->>'targetId'=$2::text) AS events`,
        [member.id, realmId],
      )
    )[0]!;
  const retained = await state(explicit);
  expect(retained).toMatchObject({ reason: 'explicit', held: true });
  for (const realmId of [implied, explicit]) {
    const path = `/v1/realms/${realmId}`;
    const before = await state(realmId);
    expect(before).toMatchObject({ reason: realmId === implied ? 'membership' : 'explicit', held: true });
    expect((await driver.request({ actor: member, method: 'GET', path })).status).toBe(200);
    const banKey = key(crypto.randomUUID());
    const ban = () =>
      characterRequest<{ ban: { workflowId: string } }>(driver, {
        actor: owner,
        method: 'PUT',
        path: `${path}/bans/${member.id}`,
        key: banKey,
        body: { reason: 'Protected access removal' },
      });
    const accepted = await ban();
    expect(accepted.ban.workflowId).toEqual(expect.any(String));
    await driver.settle();
    const after = await state(realmId);
    expect(after).toEqual({
      reason: realmId === implied ? null : 'explicit',
      held: false,
      events: before.events + (realmId === implied ? 1 : 0),
    });
    expect((await driver.request({ actor: member, method: 'GET', path })).status).toBe(404);
    expect((await ban()).ban).toEqual(accepted.ban);
    await driver.settle();
    expect(await state(realmId)).toEqual(after);
    if (realmId === implied) expect(await state(explicit)).toEqual(retained);
  }
});
