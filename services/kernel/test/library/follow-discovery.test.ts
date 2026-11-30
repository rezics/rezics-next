import { afterAll, beforeAll, expect, test } from 'bun:test';
import { prepareViewerFollowSnapshots, readFollowDiscovery } from '../../src/library/follow-discovery.ts';
import { prepareViewerFacts, readViewerFacts, viewerFactsCurrent } from '../../src/library/viewer-facts.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/votes.ts';
import { withReadTransaction } from '../../src/semantic/read.ts';
import { routeOf } from '../../src/route/route.ts';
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
  ).rejects.toThrow('Follow discovery target type changed');
}, 120000);

test('viewer snapshots preserve native follow grants and reject an actual membership change between phases', async () => {
  const dependencies = { pool: f.database.pool, access: f.runtime.identity.access };
  const deadline = Date.now() + 30_000;
  const actor = await dependencies.access.authenticate(f.other, { pool: dependencies.pool, deadline });
  const subject = await f.subject('Shared follow snapshot target');
  const targets = [{ targetId: subject, targetType: 'subject' as const, source: 'original-public-target' }];
  async function read(change?: () => Promise<void>) {
    const follows = prepareViewerFollowSnapshots(dependencies, actor, targets, deadline);
    const prepared = await prepareViewerFacts(
      dependencies,
      actor,
      [{ rowKey: 'source', subjectId: subject }],
      STANDARD_QUESTION_ID,
      deadline,
    );
    const before = await follows.prepare('before');
    await withReadTransaction(dependencies.pool, (client) => readViewerFacts(client, actor, prepared, before));
    expect(follows.observed()).toBe(true);
    await expect(
      withReadTransaction(dependencies.pool, (client) => readViewerFacts(client, actor, prepared, before)),
    ).rejects.toThrow('Follow snapshot does not belong to this actor and phase');
    if (change) await change();
    expect(await viewerFactsCurrent(dependencies, actor, prepared, deadline, follows)).toBe(true);
    return follows.result();
  }
  expect(await read()).toEqual(await readFollowDiscovery(dependencies, actor, targets, deadline));
  expect(
    await read(async () => {
      expect((await f.send('PUT', `/v1/follows/${subject}`, undefined, f.other)).status).toBe(200);
    }),
  ).toEqual({ state: 'unavailable', reason: 'changed' });
  expect(await read()).toEqual(await readFollowDiscovery(dependencies, actor, targets, deadline));
}, 120000);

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
