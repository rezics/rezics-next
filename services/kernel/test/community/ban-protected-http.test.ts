import { installIdentityGrants } from '../support/trusted-grants.ts';
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import type { Account, CommunityDriver, Fixture, Method, Thread } from '../../../../specs/community-driver.ts';
import { createDelegationCommands } from '../../src/access/delegation-commands.ts';
import type { RealmView } from '../../src/community/realm.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import {
  closeCommunityDrivers,
  communityFixtureRuntime,
  createCommunityDriver,
  queryCommunityDatabase,
  restartWorker,
  worker,
} from './community-driver.ts';

type Realm = Pick<RealmView, 'realmId' | 'headRevisionId' | 'contextId'>;

let driver: CommunityDriver;
let fixture: Fixture;
beforeEach(async () => {
  driver = await createCommunityDriver();
  fixture = await driver.provision();
}, 120_000);
afterAll(closeCommunityDrivers);

async function call(
  method: Method,
  path: string,
  actor: Account | null = fixture.owner,
  body?: unknown,
  ifMatch?: string,
) {
  return driver.request({
    method,
    path,
    actor,
    ...(body === undefined ? {} : { body }),
    ...(method === 'GET' ? {} : { key: JSON.stringify(crypto.randomUUID()) }),
    ...(ifMatch === undefined ? {} : { ifMatch }),
  });
}
async function json<T>(response: Response, status = 200): Promise<T> {
  expect(response.status).toBe(status);
  return response.json() as Promise<T>;
}
async function publicBody(response: Response, viewer?: Account) {
  // Signed-in viewers receive their own private deletion decision.
  const { authorErasure, ...publicValue } = await response.json();
  if (authorErasure !== undefined) {
    expect(viewer).toBeDefined();
    expect(authorErasure).toEqual({ authorId: viewer!.id, mayErase: false });
  }
  // Anonymous reads omit the optional empty viewer reaction slot.
  return JSON.parse(
    JSON.stringify(publicValue, (key, value) => (key === 'viewerReaction' && value === null ? undefined : value)),
  );
}
async function createRealm(visibility: 'public' | 'protected', configured = false) {
  const { realm } = await json<{ realm: Realm }>(
    await call('POST', '/v1/realms', fixture.owner, {
      title: 'Ban Realm',
      visibility,
      ...(configured ? { contextId: fixture.contextId } : {}),
    }),
    201,
  );
  expect(realm.contextId).toBe(configured ? fixture.contextId : null);
  return realm;
}

async function community(visibility: 'public' | 'protected', configured = true) {
  const realm = await createRealm(visibility, configured);
  const { thread } = await json<{ thread: Thread }>(
    await call('POST', '/v1/threads', fixture.owner, {
      placeId: realm.realmId,
      title: 'Ban thread',
      body: fromPlainText('Protected contribution'),
      licence: 'MIT',
      subjectIds: [],
      visibility: 'published',
    }),
    201,
  );
  if (configured)
    await json(
      await call('POST', `/v1/realms/${realm.realmId}/publications`, fixture.owner, { subjectId: fixture.subject.id }),
      201,
    );
  await driver.settle();
  return { realm, thread };
}
const realmPath = (realm: Realm) => `/v1/realms/${realm.realmId}`;
const ban = (realm: Realm, target: Account, actor = fixture.owner) =>
  call('PUT', `${realmPath(realm)}/bans/${target.id}`, actor, { reason: 'Repeated abuse' });
async function add(realm: Realm, target: Account) {
  return call('POST', `${realmPath(realm)}/members`, fixture.owner, { accountId: target.id });
}
async function grantRead(realm: Realm, reader: Account) {
  await json(
    await call('POST', '/v1/grants', fixture.owner, {
      resource: { route: routeOf(realm.realmId), id: realm.realmId },
      subject: { kind: 'account', id: reader.id },
      actions: ['realm:read'],
      valid: '(,)',
    }),
    201,
  );
}

async function delegate(principal: Account, actor: Account): Promise<Account> {
  const { system } = communityFixtureRuntime();
  const pool = system.database.pool;
  const route = routeOf(principal.id)!;
  await installIdentityGrants(pool, principal.id, principal.id, ['account:manage']);
  // Assignment creation uses the native command. Auth resolves that exact
  // assignment before issuing the actor's delegated bearer.
  const context = { pool, deadline: Date.now() + 30_000 };
  const commands = createDelegationCommands({ pool, access: system.access, action: 'account:manage' });
  const assignment = await commands.create(
    { ...context, actor: await system.access.authenticate(principal.bearer, context) },
    {
      principalId: principal.id,
      assignedActorId: actor.id,
      requestId: newId(route),
      valid: '(,)',
      key: crypto.randomUUID(),
    },
  );
  const issued = await system.auth.issue({
    accountId: actor.id,
    clientId: system.auth.ordinaryClient.id,
    scopes: system.auth.ordinaryScopes,
    requestedBy: assignment.value.requestedBy,
  });
  expect(issued.actor.requestedBy).toBe(assignment.value.requestedBy);
  return { id: actor.id, bearer: issued.bearer };
}

async function mixedAdvice(realm: Realm) {
  const visible = await createRealm('public');
  const ungranted = await createRealm('protected');
  const missing = newId(routeOf(realm.realmId)!);
  const resources = [ungranted.realmId, realm.realmId, visible.realmId, missing].map((id) => ({
    type: 'community.realm',
    id,
  }));
  const readable = (index: number) => ({
    ...resources[index],
    viewerActions: expect.arrayContaining([
      expect.objectContaining({ action: 'realm:read', operations: expect.arrayContaining(['realm.get']) }),
    ]),
  });
  const hidden = (index: number) => ({ ...resources[index], error: 'not_found' });
  return async (actor: Account, admitted: boolean) => {
    const response = await call('POST', '/v1/viewerActions', actor, { resources });
    expect(await json(response)).toEqual({
      resources: [hidden(0), admitted ? readable(1) : hidden(1), readable(2), hidden(3)],
    });
    expect((await call('GET', realmPath(realm), actor)).status).toBe(admitted ? 200 : 404);
  };
}

async function footprint() {
  return queryCommunityDatabase(`SELECT
    (SELECT count(*)::int FROM community.realm_membership_operation) AS operations,
    (SELECT count(*)::int FROM community.realm_member) AS memberships,
    (SELECT count(*)::int FROM community.realm_member_terminal) AS terminals,
    (SELECT count(*)::int FROM access.membership_inverse) AS inverses,
    (SELECT count(*)::int FROM access.resource_grant) AS grants,
    (SELECT count(*)::int FROM access.resource_role_grant) AS roles,
    (SELECT count(*)::int FROM access.resource_denial) AS denials,
    (SELECT count(*)::int FROM community.realm_ban) AS bans,
    (SELECT count(*)::int FROM library.follow) AS follows,
    (SELECT count(*)::int FROM core.receipt) AS receipts,
    (SELECT count(*)::int FROM core.outbox WHERE type LIKE 'com.rezics.community.%') AS events`);
}
function reads(c: Awaited<ReturnType<typeof community>>) {
  const unknown = newId(routeOf(c.realm.realmId)!);
  const pairs = [
    [realmPath(c.realm), `/v1/realms/${unknown}`],
    [`/v1/threads/${c.thread.id}`, `/v1/threads/${unknown}`],
    [`/v1/posts/${c.thread.firstPost.id}`, `/v1/posts/${unknown}`],
    [`${realmPath(c.realm)}/publications`, `/v1/realms/${unknown}/publications`],
  ];
  if (c.realm.contextId !== null)
    pairs.push([
      `${realmPath(c.realm)}/publications/${fixture.subject.id}`,
      `/v1/realms/${unknown}/publications/${fixture.subject.id}`,
    ]);
  const threads = (id: string, sort: string) => `/v1/publication-places/${id}/threads?kind=discussion&sort=${sort}`;
  for (const sort of ['newest', 'active', 'hot']) pairs.push([threads(c.realm.realmId, sort), threads(unknown, sort)]);
  return pairs as [string, string][];
}
async function hidden(c: Awaited<ReturnType<typeof community>>) {
  for (const [path, unknown] of reads(c)) {
    const denied = await call('GET', path, fixture.member);
    const missing = await call('GET', unknown, fixture.member);
    expect(denied.status).toBe(404);
    expect(denied.status).toBe(missing.status);
    const { request_id: deniedRequest, ...deniedBody } = await denied.json();
    const { request_id: missingRequest, ...missingBody } = await missing.json();
    expect(deniedRequest).toEqual(expect.any(String));
    expect(missingRequest).toEqual(expect.any(String));
    expect(deniedBody).toEqual(missingBody);
  }
}

test.serial(
  "from the ban's T a banned account reads nothing of a protected Realm while its membership removal is still pending",
  async () => {
    const c = await community('protected');
    await json(await add(c.realm, fixture.member), 202);
    await driver.settle();
    // Both parties retain independent read grants after membership removal.
    await grantRead(c.realm, fixture.member);
    await grantRead(c.realm, fixture.outsider);
    const delegated = await delegate(fixture.member, fixture.outsider);
    const advice = await mixedAdvice(c.realm);
    await advice(fixture.member, true);
    await advice(delegated, true);
    for (const [path] of reads(c)) expect((await call('GET', path, fixture.member)).status).toBe(200);
    await worker.stop();
    try {
      await json(await ban(c.realm, fixture.member));
      expect(
        await queryCommunityDatabase(
          'SELECT role FROM community.realm_member WHERE realm_id=$1 AND account_id=$2 AND upper_inf(valid)',
          [c.realm.realmId, fixture.member.id],
        ),
      ).toEqual([{ role: 'member' }]);
      await hidden(c);
      await advice(fixture.member, false);
      await advice(delegated, false);
      await advice(fixture.outsider, true);
    } finally {
      await restartWorker();
      await driver.settle();
    }
    expect(
      await queryCommunityDatabase(
        'SELECT role FROM community.realm_member WHERE realm_id=$1 AND account_id=$2 AND upper_inf(valid)',
        [c.realm.realmId, fixture.member.id],
      ),
    ).toEqual([]);
    await hidden(c);
    await advice(fixture.member, false);
    await advice(delegated, false);
    expect((await call('DELETE', `${realmPath(c.realm)}/bans/${fixture.member.id}`)).status).toBe(204);
    await advice(fixture.member, true);
    await advice(delegated, true);
    await json(await ban(c.realm, fixture.outsider));
    await advice(delegated, false);
    await advice(fixture.member, true);
  },
  120_000,
);

test.serial(
  'a protected ban hides ordinary member reads and denies both admissions before native removal settles',
  async () => {
    const c = await community('protected');
    const membership = () =>
      queryCommunityDatabase(
        'SELECT role FROM community.realm_member WHERE realm_id=$1 AND account_id=$2 AND upper_inf(valid)',
        [c.realm.realmId, fixture.member.id],
      );
    const following = () =>
      queryCommunityDatabase(
        `SELECT reason FROM library.follow
          WHERE account_id=$1 AND target_type='realm' AND target_id=$2 AND state='following'`,
        [fixture.member.id, c.realm.realmId],
      );
    const ownMembership = () => call('GET', `${realmPath(c.realm)}/members/me`, fixture.member);
    expect((await ownMembership()).status).toBe(404);
    // This Realm has no independent read grant: only settled membership opens its reads.
    await hidden(c);
    await json(await add(c.realm, fixture.member), 202);
    await driver.settle();
    expect(await membership()).toEqual([{ role: 'member' }]);
    expect(await following()).toEqual([{ reason: 'membership' }]);
    expect((await ownMembership()).status).toBe(200);
    for (const [path] of reads(c)) expect((await call('GET', path, fixture.member)).status).toBe(200);

    await worker.stop();
    try {
      const { ban: committed } = await json<{ ban: { workflowId: string } }>(await ban(c.realm, fixture.member));
      expect(committed.workflowId).toEqual(expect.any(String));
      // Prove the ban's authorization barrier while the real removal is still queued.
      expect(await membership()).toEqual([{ role: 'member' }]);
      expect(await following()).toEqual([{ reason: 'membership' }]);
      expect((await ownMembership()).status).toBe(404);
      await hidden(c);

      const beforeJoin = await footprint();
      const concealedJoin = await json<{ code: string }>(
        await call('POST', `${realmPath(c.realm)}/membership`, fixture.member),
        404,
      );
      expect(concealedJoin.code).toBe('not_found');
      expect(await footprint()).toEqual(beforeJoin);

      const beforeAdd = await footprint();
      expect((await add(c.realm, fixture.member)).status).toBe(403);
      expect(await footprint()).toEqual(beforeAdd);
      expect(await membership()).toEqual([{ role: 'member' }]);
    } finally {
      await restartWorker();
      await driver.settle();
    }

    expect(await membership()).toEqual([]);
    expect(await following()).toEqual([]);
    await hidden(c);
    expect((await call('DELETE', `${realmPath(c.realm)}/bans/${fixture.member.id}`)).status).toBe(204);
    await driver.settle();
    expect(await membership()).toEqual([]);
    expect(await following()).toEqual([]);
    await hidden(c);
    expect((await ownMembership()).status).toBe(404);

    await json(await add(c.realm, fixture.member), 202);
    await driver.settle();
    expect(await membership()).toEqual([{ role: 'member' }]);
    expect(await following()).toEqual([{ reason: 'membership' }]);
    expect((await ownMembership()).status).toBe(200);
    for (const [path] of reads(c)) expect((await call('GET', path, fixture.member)).status).toBe(200);
  },
  120_000,
);

test.serial(
  'a banned account cannot be added or join until unbanned and the refusal writes nothing',
  async () => {
    const c = await community('public');
    await json(await ban(c.realm, fixture.member));
    await driver.settle();
    const before = await footprint();
    const join = await call('POST', `${realmPath(c.realm)}/membership`, fixture.member);
    const added = await add(c.realm, fixture.member);
    expect(join.status).toBe(403);
    expect(added.status).toBe(403);
    expect(await footprint()).toEqual(before);
    expect((await call('DELETE', `${realmPath(c.realm)}/bans/${fixture.member.id}`)).status).toBe(204);
    await json(await call('POST', `${realmPath(c.realm)}/membership`, fixture.member), 202);
    await driver.settle();
    expect((await call('DELETE', `${realmPath(c.realm)}/membership`, fixture.member)).status).toBe(202);
    await driver.settle();
    await json(await add(c.realm, fixture.member), 202);
    await driver.settle();
    expect((await call('GET', `${realmPath(c.realm)}/members/me`, fixture.member)).status).toBe(200);
  },
  120_000,
);

test.serial(
  "a ban of an account holding the Realm's owner or moderator role is refused",
  async () => {
    const c = await community('protected');
    expect((await driver.grantModerator(c.realm.realmId, fixture.moderator)).status).toBe(201);
    for (const [target, actor] of [
      [fixture.moderator, fixture.owner],
      [fixture.owner, fixture.moderator],
    ]) {
      const before = await footprint();
      const response = await ban(c.realm, target!, actor!);
      expect(response.status).toBe(409);
      expect(((await response.json()) as { detail: string }).detail).toMatch(/remove.*role.*first/i);
      expect(await footprint()).toEqual(before);
      expect((await call('GET', realmPath(c.realm), target!)).status).toBe(200);
    }
  },
  120_000,
);

test.serial(
  'a banned account reads a public Realm as an anonymous reader does',
  async () => {
    const c = await community('public');
    await json(await call('POST', `${realmPath(c.realm)}/membership`, fixture.member), 202);
    await driver.settle();
    await grantRead(c.realm, fixture.member);
    await json(await ban(c.realm, fixture.member));
    await driver.settle();
    for (const path of reads(c).map(([path]) => path)) {
      const banned = await call('GET', path, fixture.member);
      const anonymous = await call('GET', path, null);
      expect(banned.status).toBe(200);
      expect(banned.status).toBe(anonymous.status);
      expect(await publicBody(banned, fixture.member)).toEqual(await publicBody(anonymous));
    }
  },
  120_000,
);

test.serial(
  'an open ban follows Realm visibility changes despite an independent read grant',
  async () => {
    const c = await community('public', false);
    await grantRead(c.realm, fixture.member);
    const advice = await mixedAdvice(c.realm);
    await json(await ban(c.realm, fixture.member));
    await advice(fixture.member, true);
    await driver.settle();
    const protectedResult = await json<{ realm: Realm }>(
      await call(
        'PATCH',
        realmPath(c.realm),
        fixture.owner,
        { visibility: 'protected' },
        JSON.stringify(c.realm.headRevisionId),
      ),
    );
    await hidden(c);
    await advice(fixture.member, false);
    await json(
      await call(
        'PATCH',
        realmPath(c.realm),
        fixture.owner,
        { visibility: 'public' },
        JSON.stringify(protectedResult.realm.headRevisionId),
      ),
    );
    await advice(fixture.member, true);
    for (const [path] of reads(c)) {
      const banned = await call('GET', path, fixture.member);
      const anonymous = await call('GET', path, null);
      expect(banned.status).toBe(200);
      expect(await publicBody(banned, fixture.member)).toEqual(await publicBody(anonymous));
    }
  },
  120_000,
);
