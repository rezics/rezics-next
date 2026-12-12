import { afterAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { fromPlainText } from '@rezics/document';
import { bundledRelease } from '@rezics/definitions/bundled';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { threadTarget } from '../../src/content/commands.ts';
import { SESSION_HEADER } from '../../src/http/request.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { createNativeContentSystem, nativeOperator, type NativeContentSystem } from './support/native-system.ts';
import { provisionNativeDiscussionPlace } from './support/native-board-host.ts';

let system: NativeContentSystem;

type Scenario = {
  route: number;
  actorId: string;
  threadId: string;
  postId: string;
  ownerValid: string;
  actorToken: string;
  governorToken: string;
};

afterAll(async () => {
  await system?.close();
});

async function setup<T>(bearer: string, path: string, body: unknown, status = 201, key = randomUUID()): Promise<T> {
  const response = await system.kernel.handle(
    new Request(`https://content.test${path}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${bearer}`,
        'content-type': 'application/json',
        'idempotency-key': JSON.stringify(key),
      },
      body: JSON.stringify(body),
    }),
  );
  const wire = await response.text();
  if (response.status !== status) throw new Error(`POST ${path}: ${response.status} ${wire}`);
  return JSON.parse(wire) as T;
}

async function fixture(): Promise<Scenario> {
  // Each scenario owns its accounts, Global grants, content and command slots.
  await system?.close();
  system = await createNativeContentSystem({ databaseUrl: process.env.DATABASE_URL! });
  await bootstrapRelease(system.database.pool, bundledRelease);
  const actor = system.actors.author;
  const actorId = actor.actor.accountId;
  const governor = nativeOperator(system);
  const governorId = governor.actor.accountId;
  const actorToken = actor.bearer;
  const governorToken = governor.bearer;
  await setup(governorToken, '/v1/grants', {
    resource: PLATFORM_RESOURCE,
    subject: { kind: 'account', id: actorId },
    actions: ['access:grant'],
    valid: '(,)',
  });
  // Retain a separate holder so public grant administration can restore self-read.
  await setup(actorToken, '/v1/grants', {
    resource: { route: routeOf(actorId)!, id: actorId },
    subject: { kind: 'account', id: governorId },
    actions: ['account:read'],
    valid: '(,)',
  });
  const { realmId: placeId } = await provisionNativeDiscussionPlace(system.kernel, system.database.pool, actor, {
    label: 'Erasure authority',
  });
  let threadKey = randomUUID();
  while (partitionOf(threadTarget(system.routeKey, actorId, threadKey).route) === partitionOf(routeOf(actorId)!))
    threadKey = randomUUID();
  const thread = await setup<{ thread: { id: string; firstPost: { id: string } } }>(
    actorToken,
    '/v1/threads',
    {
      title: 'Erasure fixture',
      body: fromPlainText('Erasure authority fixture'),
      licence: 'CC0-1.0',
      subjectIds: [],
      placeId,
      visibility: 'published',
    },
    201,
    threadKey,
  );
  const threadId = thread.thread.id;
  const postId = thread.thread.firstPost.id;
  const route = routeOf(threadId)!;
  if (partitionOf(route) === partitionOf(routeOf(actorId)!))
    throw new Error('Scenario account and content must have independent command slots');
  // The governor borrows only the non-Global actions needed to manage this role.
  // Its access:grant and post:erase come from operator-bootstrapped Global governance.
  await setup(actorToken, '/v1/grants', {
    resource: { route, id: postId },
    subject: { kind: 'account', id: governorId },
    actions: ['post:read', 'post:revise', 'post:sell', 'media:create'],
    valid: '(,)',
  });
  await setup(
    actorToken,
    '/v1/grants:revoke',
    {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: actorId },
      actions: ['access:grant'],
      valid: '(,)',
    },
    200,
  );
  return {
    route,
    actorId,
    threadId,
    postId,
    ownerValid: (
      await system.database.pool.query(
        "SELECT valid::text FROM access.resource_role_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND grant_role='content.post.owner'",
        [route, postId, actorId],
      )
    ).rows[0]!.valid as string,
    actorToken: (
      await system.auth.issue({
        accountId: actorId,
        clientId: system.auth.ordinaryClient.id,
        scopes: ['account:read', 'access:grant', 'post:erase'],
      })
    ).bearer,
    governorToken,
  };
}

async function call(
  scenario: Scenario,
  method: string,
  path: string,
  body?: unknown,
  account: 'actor' | 'governor' = 'actor',
  key: string = randomUUID(),
) {
  const bearer = account === 'actor' ? scenario.actorToken : scenario.governorToken;
  return system.kernel.handle(
    new Request(`http://kernel.test${path}`, {
      method,
      headers: {
        authorization: `Bearer ${bearer}`,
        ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(key) }),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}

function commandPath(kind: 'delete' | 'point' | 'thread', scenario: Scenario) {
  if (kind === 'delete') return { method: 'DELETE', path: `/v1/posts/${scenario.postId}`, body: undefined };
  if (kind === 'point')
    return {
      method: 'POST',
      path: `/v1/posts/${scenario.postId}:erase`,
      body: { reason: 'Initiator authority fixture' },
    };
  return { method: 'POST', path: `/v1/threads/${scenario.threadId}:erase`, body: { authorId: scenario.actorId } };
}

async function roleGrant(scenario: Scenario, operation: 'revoke' | 'create') {
  return call(
    scenario,
    'POST',
    `/v1/roleGrants${operation === 'revoke' ? ':revoke' : ''}`,
    {
      resource: { route: scenario.route, id: scenario.postId },
      subject: { kind: 'account', id: scenario.actorId },
      role: 'content.post.owner',
      valid: scenario.ownerValid,
    },
    'governor',
  );
}

async function accountRead(scenario: Scenario, present: boolean) {
  await setup(
    scenario.governorToken,
    `/v1/grants${present ? '' : ':revoke'}`,
    {
      resource: { route: routeOf(scenario.actorId)!, id: scenario.actorId },
      subject: { kind: 'account', id: scenario.actorId },
      actions: ['account:read'],
      valid: '(,)',
    },
    present ? 201 : 200,
  );
}

async function effects(scenario: Scenario) {
  const { pool } = system.database;
  const partition = partitionOf(scenario.route);
  const [position, receipts, outbox, operation, post, revisions, roles] = await Promise.all([
    pool.query('SELECT * FROM core.partition WHERE partition_no=$1', [partition]),
    pool.query('SELECT * FROM core.receipt WHERE partition_no=$1 ORDER BY idempotency_key', [partition]),
    pool.query('SELECT * FROM core.outbox WHERE partition_no=$1 ORDER BY position,event_seq', [partition]),
    pool.query('SELECT * FROM content.operation WHERE route=$1 ORDER BY operation_id', [scenario.route]),
    pool.query('SELECT * FROM content.post WHERE route=$1 AND post_id=$2', [scenario.route, scenario.postId]),
    pool.query('SELECT * FROM content.revision WHERE route=$1 AND post_id=$2 ORDER BY revision_id', [
      scenario.route,
      scenario.postId,
    ]),
    pool.query('SELECT * FROM access.resource_role_grant WHERE route=$1 AND resource_id=$2', [
      scenario.route,
      scenario.postId,
    ]),
  ]);
  return {
    position: position.rows,
    receipts: receipts.rows,
    outbox: outbox.rows,
    operation: operation.rows,
    post: post.rows,
    revisions: revisions.rows,
    roles: roles.rows,
  };
}

test('post:erase receipts require current self account read across all command routes', async () => {
  for (const kind of ['delete', 'point', 'thread'] as const) {
    const scenario = await fixture();
    const command = commandPath(kind, scenario);
    const key = `erasure-${kind}-${randomUUID()}`;
    const first = await call(scenario, command.method, command.path, command.body, 'actor', key);
    const firstWire = await first.text();
    expect(first.status).toBe(kind === 'thread' ? 202 : kind === 'delete' ? 204 : 200);

    const revoked = await roleGrant(scenario, 'revoke');
    expect(revoked.status).toBe(200);
    const committed = await effects(scenario);
    const receiptOnly = await call(scenario, command.method, command.path, command.body, 'actor', key);
    if (kind === 'thread') {
      // Author erasure initiation replays only while both the anchor post:erase and the self account read hold.
      expect(receiptOnly.status).toBe(403);
      expect(JSON.parse(await receiptOnly.text()).code).toBe('forbidden');
      expect(receiptOnly.headers.get(SESSION_HEADER)).toBeNull();
      expect(await effects(scenario)).toEqual(committed);
    } else {
      expect(receiptOnly.status).toBe(first.status);
      expect(await receiptOnly.text()).toBe(firstWire);
    }

    await accountRead(scenario, false);
    const denied = await call(scenario, command.method, command.path, command.body, 'actor', key);
    expect(denied.status).toBe(403);
    expect(JSON.parse(await denied.text()).code).toBe('forbidden');
    expect(denied.headers.get(SESSION_HEADER)).toBeNull();
    expect(await effects(scenario)).toEqual(committed);
  }
});

test('operation status and replay independently require current account read and the original post erase anchor', async () => {
  const scenario = await fixture();
  const key = randomUUID();
  const { operationId } = await startedOperation(scenario, key);
  const expectReplayDenied = async () => {
    const before = await effects(scenario);
    const command = commandPath('thread', scenario);
    const replay = await call(scenario, command.method, command.path, command.body, 'actor', key);
    expect(replay.status).toBe(403);
    expect(JSON.parse(await replay.text()).code).toBe('forbidden');
    expect(replay.headers.get(SESSION_HEADER)).toBeNull();
    expect(await effects(scenario)).toEqual(before);
  };
  const anchor = await system.database.pool.query(
    'SELECT anchor_post_id FROM content.operation WHERE route=$1 AND operation_id=$2',
    [scenario.route, operationId],
  );
  expect(anchor.rows[0]?.anchor_post_id).toBe(scenario.postId);

  const visible = async () => call(scenario, 'GET', `/v1/operations/${operationId}`);
  const initial = await visible();
  expect(initial.status).toBe(200);
  const visibleWire = await initial.text();

  await accountRead(scenario, false);
  await expectReplayDenied();
  const accountHidden = await visible();
  expect(accountHidden.status).toBe(404);
  expect(JSON.parse(await accountHidden.text()).code).toBe('not_found');
  await accountRead(scenario, true);
  const accountRestored = await visible();
  expect(accountRestored.status).toBe(200);
  expect(await accountRestored.text()).toBe(visibleWire);

  const revoked = await roleGrant(scenario, 'revoke');
  expect(revoked.status).toBe(200);
  await expectReplayDenied();
  const postHidden = await visible();
  expect(postHidden.status).toBe(404);
  expect(JSON.parse(await postHidden.text()).code).toBe('not_found');
  const restored = await roleGrant(scenario, 'create');
  expect(restored.status).toBe(201);
  const postRestored = await visible();
  expect(postRestored.status).toBe(200);
  expect(await postRestored.text()).toBe(visibleWire);
});

async function startedOperation(scenario: Scenario, key: string) {
  const command = commandPath('thread', scenario);
  const response = await call(scenario, command.method, command.path, command.body, 'actor', key);
  const wire = await response.text();
  expect(response.status, wire).toBe(202);
  const payload = JSON.parse(wire) as { name: string };
  return { wire, operationId: payload.name.slice('operations/'.length) };
}

test('author erasure replay preserves the original 202 and a fresh authorized start creates one operation', async () => {
  const scenario = await fixture();
  const firstKey = `author-erasure-both-${randomUUID()}`;
  const started = await startedOperation(scenario, firstKey);
  const beforeReplay = await effects(scenario);

  expect(await startedOperation(scenario, firstKey)).toEqual(started);
  expect(await effects(scenario)).toEqual(beforeReplay);

  const freshKey = `author-erasure-fresh-${randomUUID()}`;
  const fresh = await startedOperation(scenario, freshKey);
  expect(fresh.operationId).not.toBe(started.operationId);
  expect((await effects(scenario)).operation).toHaveLength(2);
});
