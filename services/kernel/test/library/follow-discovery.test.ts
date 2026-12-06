import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readFollowDiscovery } from '../../src/library/follow-discovery.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { withQueryAccounting } from '../../src/database/pool.ts';
import { ensureAccountAgent } from '../../src/semantic/account-agents.ts';
import { readAccountDiscoverySummaries } from '../../src/access/account-discovery-source.ts';
import { createCollectionRulesFixture, type CollectionRulesFixture } from './support/collection-rules-fixture.ts';

let f: CollectionRulesFixture;
beforeAll(async () => {
  f = await createCollectionRulesFixture(['follow:create', 'follow:delete']);
}, 120000);
afterAll(async () => {
  await f?.close();
});

test('native Subject follow advice keeps exact type/source binding and original Library command semantics', async () => {
  const subject = await f.subject('Native mapped subject');
  const actor = await f.runtime.identity.access.authenticate(f.other, {
    pool: f.database.pool,
    deadline: Date.now() + 30000,
  });
  const targets = [{ targetId: subject, targetType: 'subject' as const, source: 'exact-native-mapping' }];
  const dependencies = { pool: f.database.pool, access: f.runtime.identity.access };
  const agent = await ensureAccountAgent(f.database.pool, {
    account: actor.accountId,
    kind: 'person',
    name: 'Native account person',
  });
  const accounts = await readAccountDiscoverySummaries(
    {
      ...dependencies,
      routeKey: f.runtime.identity.routeKey,
      actor: { kind: 'anonymous' },
      deadline: Date.now() + 30000,
    },
    [actor.accountId],
    { context: true },
  );
  expect(accounts.get(actor.accountId)?.context?.followTarget).toMatchObject({
    state: 'available',
    id: agent.subject.id,
  });
  let replaced = false;
  const changing = {
    ...dependencies.access,
    async prepareReadDecisions(input: Parameters<NonNullable<typeof dependencies.access.prepareReadDecisions>>[0]) {
      if (!replaced && input.actions.has('subject:read')) {
        replaced = true;
        await f.database.admin.query(
          "UPDATE access.account SET biography='Replacement biography' WHERE route=$1 AND account_id=$2",
          [routeOf(actor.accountId), actor.accountId],
        );
      }
      return dependencies.access.prepareReadDecisions!(input);
    },
  };
  const retired = await readAccountDiscoverySummaries(
    {
      ...dependencies,
      access: changing,
      routeKey: f.runtime.identity.routeKey,
      actor: { kind: 'anonymous' },
      deadline: Date.now() + 30000,
    },
    [actor.accountId],
    { context: true },
  );
  expect(replaced).toBe(true);
  expect(retired.get(actor.accountId)).toBeNull();
  expect(await readFollowDiscovery(dependencies, actor, targets, Date.now() + 30000)).toMatchObject({
    state: 'current',
    rows: [{ ...targets[0], following: false }],
  });
  expect((await f.send('PUT', `/v1/follows/${subject}`, undefined, f.other)).status).toBe(200);
  expect(await readFollowDiscovery(dependencies, actor, targets, Date.now() + 30000)).toMatchObject({
    state: 'current',
    rows: [{ ...targets[0], following: true }],
  });
  await expect(
    readFollowDiscovery(dependencies, actor, [{ ...targets[0]!, targetType: 'collection' }], Date.now() + 30000),
  ).rejects.toThrow('Follow discovery row changed');
}, 120000);

test('an empty Follow overlay observes the live account twice without preparing target actions', async () => {
  const pool = f.database.pool;
  const base = f.runtime.identity.access;
  const actor = await base.authenticate(f.other, { pool, deadline: Date.now() + 30_000 });
  if (actor.kind !== 'account') throw new Error('Expected an authenticated Follow reader');
  const route = routeOf(actor.accountId)!;
  const actions: string[] = [];
  let clockReads = 0;
  const dependencies = {
    pool,
    access: {
      ...base,
      async prepare(...args: Parameters<NonNullable<typeof base.prepare>>) {
        actions.push(args[1]);
        return base.prepare?.(...args);
      },
    },
    clock() {
      clockReads++;
      return new Date();
    },
  };
  async function read(afterFirstSnapshot?: () => Promise<void>) {
    let authorityReads = 0;
    let separateReads = 0;
    let followReads = 0;
    let commits = 0;
    const value = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _, dispatch) {
          if (sql.includes('FROM core.partition') && sql.includes('JOIN access.account')) authorityReads++;
          else if (sql.includes('FROM access.account') || sql.includes('FROM core.partition')) separateReads++;
          if (sql.includes('JOIN library.follow')) followReads++;
          const result = await dispatch();
          if (sql === 'COMMIT' && ++commits === 1) await afterFirstSnapshot?.();
          return result;
        },
      },
      () => readFollowDiscovery(dependencies, actor, [], Date.now() + 30_000),
    );
    return { value, authorityReads, separateReads, followReads, commits };
  }
  const initial = await read();
  expect(initial.value).toEqual({
    state: 'current',
    accountId: actor.accountId,
    partition: partitionOf(route),
    rows: [],
  });
  expect(initial.authorityReads).toBe(2);
  expect(initial.separateReads).toBe(0);
  expect(initial.commits).toBe(2);
  expect(initial.followReads).toBe(0);
  expect(actions).toEqual([]);
  expect(clockReads).toBe(0);

  try {
    const fenced = await read(async () => {
      await f.database.admin.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [
        route,
        actor.accountId,
      ]);
    });
    expect(fenced).toEqual({
      value: { state: 'unavailable', reason: 'identity' },
      authorityReads: 2,
      separateReads: 0,
      followReads: 0,
      commits: 2,
    });
    expect(actions).toEqual([]);
    expect(clockReads).toBe(0);
  } finally {
    await f.database.admin.query('UPDATE access.account SET authn_fenced=false WHERE route=$1 AND account_id=$2', [
      route,
      actor.accountId,
    ]);
  }
}, 120_000);

test('private preparation rejects changed edges, respects withdrawn write scopes and fences retired authority', async () => {
  const collection = await f.collection({ visibility: 'public' });
  const actor = await f.runtime.identity.access.authenticate(f.owner, {
    pool: f.database.pool,
    deadline: Date.now() + 30000,
  });
  const base = f.runtime.identity.access;
  const dependencies = { pool: f.database.pool, access: base };
  const targets = [{ targetId: collection.id, targetType: 'collection' as const, source: 'native-source' }];
  let preparations = 0;
  const changing = {
    ...base,
    async prepare(...args: Parameters<NonNullable<typeof base.prepare>>) {
      if (args[1] === 'follow:create' && ++preparations === 2)
        expect((await f.send('PUT', `/v1/follows/${collection.id}`)).status).toBe(200);
      return base.prepare?.(...args);
    },
  };
  expect(await readFollowDiscovery({ ...dependencies, access: changing }, actor, targets, Date.now() + 30000)).toEqual({
    state: 'unavailable',
    reason: 'changed',
  });
  expect(
    await readFollowDiscovery(
      dependencies,
      actor.kind === 'account' ? { ...actor, scopes: [] } : actor,
      targets,
      Date.now() + 30000,
    ),
  ).toMatchObject({ state: 'current', rows: [{ following: true, actions: { follow: false, unfollow: false } }] });
  await f.database.admin.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [
    routeOf(actor.accountId),
    actor.accountId,
  ]);
  expect(await readFollowDiscovery(dependencies, actor, targets, Date.now() + 30000)).toEqual({
    state: 'unavailable',
    reason: 'identity',
  });
  expect(await readFollowDiscovery(dependencies, { kind: 'anonymous' }, targets, Date.now() + 30000)).toEqual({
    state: 'signed-out',
  });
  await expect(readFollowDiscovery(dependencies, actor, [...targets, ...targets], Date.now() + 30000)).rejects.toThrow(
    'Invalid bounded follow discovery targets',
  );
}, 120000);
