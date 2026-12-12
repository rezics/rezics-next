import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { runOperationalTransaction } from '../../src/command/operational.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { builtinCollectionId } from '../../src/library/builtin-identity.ts';
import { canonicalSourceCallAllowance } from '../../src/library/canonical-source-bounds.ts';
import {
  advanceCanonicalSourceCapture,
  beginCanonicalSourceRepair,
  observeCanonicalSource,
  repairCanonicalSourceStep,
} from '../../src/library/canonical-source-store.ts';
import { librarySemanticObservations } from '../../src/library/semantic-observation.ts';
import { createCollectionPublications } from '../../src/library/collection-publication.ts';
import {
  createNativeLibrarySourceCustody,
  type NativeSourceIdentity,
  type NativeSourceFrontier,
} from '../../src/library/native-source-custody.ts';
import {
  nativeSourceCustodyOperationBound,
  nativeSourceCustodyWorkDimensions,
} from '../../src/library/native-source-custody-bounds.ts';
import { stepOwnerIndex } from '../../src/library/owner-index.ts';
import { OWNER_INDEX_WORKFLOW } from '../../src/library/owner-index-work.ts';
import { identitySupport } from '../imports/identity-fixture.ts';
import { createCollectionRulesFixture, type CollectionRulesFixture } from './support/collection-rules-fixture.ts';

let f: CollectionRulesFixture;
let collectionId: string;
let scope: { identity: NativeSourceIdentity; frontier: NativeSourceFrontier | null };
beforeAll(async () => {
  f = await createCollectionRulesFixture();
  await f.entry(await f.subject('Native capture accounting member'));
  collectionId = await saved();
}, 120_000);
afterAll(async () => {
  await f?.close();
});

async function saved(): Promise<string> {
  const created = await f.send('POST', '/v1/collections', {
    membershipKind: 'dynamic',
    title: 'Native capture accounting',
    visibility: 'private',
    rule: { filter: { owner: { presence: true } } },
  });
  expect(created.status).toBe(201);
  return (await created.json()).collection.id;
}

test('canonical capture persists its zero-result scope write without spending result bytes on JSON framing', async () => {
  await advanceCanonicalSourceCapture(f.database.pool, {
    route: routeOf(collectionId)!,
    collectionId,
    deadline: Date.now() + 30_000,
    allowance: { reservationId: randomUUID(), ...canonicalSourceCallAllowance() },
  });
  const rows = await f.database.admin.query<typeof scope>(
    `SELECT identity,frontier FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2`,
    [routeOf(collectionId), collectionId],
  );
  expect(rows.rows).toHaveLength(1);
  scope = rows.rows[0]!;
  expect(scope.identity).toMatchObject({
    collectionId,
    accountId: f.runtime.identity.ordinary.accountId,
    scope: 'private_builtin',
  });
});

test('native capture admits the saved owner source under its independently declared capture-page bound', async () => {
  const result = await createNativeLibrarySourceCustody({ pool: f.database.pool }).capturePage({
    identity: scope.identity,
    frontier: scope.frontier,
    limit: 100,
    deadline: Date.now() + 30_000,
    allowance: {
      reservationId: randomUUID(),
      remaining: nativeSourceCustodyWorkDimensions(nativeSourceCustodyOperationBound('capturePage')),
    },
  });
  expect(result.status, JSON.stringify(result)).toBe('pending');
});

test('canonical capture restarts an unpublished scan after an independent native writer advances', async () => {
  const id = await saved();
  const route = routeOf(id)!;
  const call = () => ({
    route,
    collectionId: id,
    deadline: Date.now() + 30_000,
    allowance: { reservationId: randomUUID(), ...canonicalSourceCallAllowance() },
  });
  const current = async () =>
    (
      await f.database.admin.query<typeof scope>(
        'SELECT identity,frontier FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2',
        [route, id],
      )
    ).rows[0]!;
  expect(await advanceCanonicalSourceCapture(f.database.pool, call())).toMatchObject({ reason: 'incomplete' });
  const previous = await current();
  const captureId = previous.frontier!.captureId;
  if (previous.identity.scope === 'public_output') throw new Error('Expected a private owner capture');
  const account = previous.identity.accountId;
  // The account writer advances native custody without changing the Collection or its owner fact head.
  await f.database.admin.query('UPDATE access.account SET handle=handle WHERE route=$1 AND account_id=$2', [
    routeOf(account)!,
    account,
  ]);

  expect(await advanceCanonicalSourceCapture(f.database.pool, call())).toMatchObject({ reason: 'incomplete' });
  expect(await current()).toEqual({ identity: previous.identity, frontier: null });
  expect(
    (
      await f.database.admin.query('SELECT 1 FROM library.native_source_capture WHERE route=$1 AND capture_id=$2', [
        route,
        captureId,
      ])
    ).rowCount,
  ).toBe(0);

  expect(await advanceCanonicalSourceCapture(f.database.pool, call())).toMatchObject({ reason: 'incomplete' });
  const restarted = await current();
  expect(restarted.identity).toEqual(previous.identity);
  expect(restarted.frontier?.captureId).toEqual(expect.any(String));
  expect(restarted.frontier?.captureId).not.toBe(captureId);
});

async function prepareLogicalOwnerIndex(accountId: string) {
  // Drive the real owner steps without starting the maintenance consumer that would also race this fixture.
  for (let turn = 0; turn < 8; turn++) {
    const frontier = await runOperationalTransaction(
      f.database.pool,
      {
        mode: 'work-step',
        kind: OWNER_INDEX_WORKFLOW,
        partition: partitionOf(routeOf(accountId)!),
        accounts: [accountId],
        workClient: f.sourceWorkClient,
      },
      (tx) => stepOwnerIndex(tx, accountId),
    );
    if (frontier.phase === 'ready') return;
  }
  throw new Error('Finite logical owner index fixture did not become ready');
}

test('logical Everything replays the first committed native page after its canonical checkpoint rolls back', async () => {
  const accountId = f.runtime.identity.ordinary.accountId;
  const id = builtinCollectionId(accountId, { kind: 'everything' });
  const route = routeOf(id)!;
  await prepareLogicalOwnerIndex(accountId);
  const { admin } = f.database;
  expect(
    (
      await admin.query(
        'SELECT incarnation FROM library.logical_everything_source WHERE route=$1 AND collection_id=$2',
        [route, id],
      )
    ).rows,
  ).toEqual([{ incarnation: `${id}:everything` }]);
  const call = () =>
    advanceCanonicalSourceCapture(f.database.pool, {
      route,
      collectionId: id,
      deadline: Date.now() + 30_000,
      allowance: { reservationId: randomUUID(), ...canonicalSourceCallAllowance() },
    });
  const captures = async () =>
    (
      await admin.query<{ id: string; version: number; xmin: string }>(
        `SELECT capture_id AS id,version,xmin::text FROM library.native_source_capture
       WHERE (route,collection_id,account_id,incarnation)=($1,$2,$3,$4)`,
        [route, id, accountId, `${id}:everything`],
      )
    ).rows;
  const checkpoints = async () =>
    (
      await admin.query<{ frontier: NativeSourceFrontier | null }>(
        'SELECT frontier FROM library.canonical_source_scope WHERE (route,collection_id,logical_owner_id)=($1,$2,$3)',
        [route, id, accountId],
      )
    ).rows;

  await admin.query(`
    CREATE FUNCTION library.reject_logical_capture_checkpoint_fixture() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'fixture logical capture checkpoint rollback'; END $$;
    CREATE TRIGGER reject_logical_capture_checkpoint_fixture
    BEFORE UPDATE OF frontier ON library.canonical_source_scope FOR EACH ROW
    WHEN (OLD.logical_owner_id IS NOT NULL AND OLD.frontier IS NULL AND NEW.frontier IS NOT NULL)
    EXECUTE FUNCTION library.reject_logical_capture_checkpoint_fixture()
  `);
  try {
    await expect(call()).rejects.toThrow('fixture logical capture checkpoint rollback');
  } finally {
    await admin.query(`
      DROP TRIGGER reject_logical_capture_checkpoint_fixture ON library.canonical_source_scope;
      DROP FUNCTION library.reject_logical_capture_checkpoint_fixture()
    `);
  }
  expect(await checkpoints()).toEqual([{ frontier: null }]);
  const committed = await captures();
  expect(committed).toEqual([{ id: expect.any(String), version: 1, xmin: expect.any(String) }]);

  expect(await call()).toMatchObject({ reason: 'incomplete' });
  expect(await captures()).toEqual(committed);
  expect(await checkpoints()).toEqual([
    {
      frontier: {
        captureId: committed[0]!.id,
        driver: 'entry',
        after: '',
        tie: '',
        sessionId: null,
        scanned: '0',
        version: 1,
      },
    },
  ]);
  expect(await call()).toMatchObject({ reason: 'incomplete' });
  expect(await captures()).toEqual([{ id: committed[0]!.id, version: 2, xmin: expect.any(String) }]);
}, 60_000);

test('logical Everything replaces only a superseded scope that never acquired native custody', async () => {
  const accountId = identitySupport(f.runtime.identity).additionalAccountIds.get('another@identity.test')!;
  const id = builtinCollectionId(accountId, { kind: 'everything' });
  const route = routeOf(id)!;
  const { admin, pool } = f.database;
  const addEntry = async (title: string) => {
    const subjectId = await f.subject(title);
    const created = await f.send('PUT', `/v1/libraryEntries/${subjectId}`, { state: f.state }, f.other);
    expect(created.status).toBe(201);
  };
  const advance = () =>
    advanceCanonicalSourceCapture(pool, {
      route,
      collectionId: id,
      deadline: Date.now() + 30_000,
      allowance: { reservationId: randomUUID(), ...canonicalSourceCallAllowance() },
    });
  const scopes = async () =>
    (
      await admin.query<{ fence: string; frontier: NativeSourceFrontier | null; opened: boolean }>(
        `SELECT s.source_fence AS fence,s.frontier,
           EXISTS(SELECT 1 FROM library.native_source_capture c
             WHERE (c.route,c.collection_id,c.account_id,c.effect_key)=
               (s.route,s.collection_id,s.logical_owner_id,'collection-source:' || s.source_fence)) AS opened
         FROM library.canonical_source_scope s
         WHERE (s.route,s.collection_id,s.logical_owner_id)=($1,$2,$3) ORDER BY s.source_fence`,
        [route, id, accountId],
      )
    ).rows;
  const fail = async (table: 'canonical_source_scope' | 'native_source_capture') => {
    const onFirstWrite = table === 'canonical_source_scope' ? 'UPDATE OF frontier' : 'INSERT';
    await admin.query(`
      CREATE FUNCTION library.reject_logical_retirement_fixture() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'fixture interrupted canonical preparation'; END $$;
      CREATE TRIGGER reject_logical_retirement_fixture BEFORE ${onFirstWrite} ON library.${table}
      FOR EACH ROW EXECUTE FUNCTION library.reject_logical_retirement_fixture()
    `);
    try {
      await expect(advance()).rejects.toThrow('fixture interrupted canonical preparation');
    } finally {
      await admin.query(`
        DROP TRIGGER reject_logical_retirement_fixture ON library.${table};
        DROP FUNCTION library.reject_logical_retirement_fixture()
      `);
    }
  };
  await addEntry('Keep logical scope with an independently committed native page');
  await prepareLogicalOwnerIndex(accountId);
  await fail('canonical_source_scope');
  const [retained] = await scopes();
  if (!retained) throw new Error('Interrupted capture must retain its source scope');
  expect(retained).toEqual({ fence: expect.any(String), frontier: null, opened: true });

  await addEntry('Discard logical scope interrupted before native capture');
  await fail('native_source_capture');
  const before = await scopes();
  expect(before).toHaveLength(2);
  const empty = before.find(({ opened }) => !opened)!;
  expect(empty.frontier).toBeNull();

  await addEntry('Resume the current logical Source within its two-scope limit');
  expect(await advance()).toMatchObject({ reason: 'incomplete' });
  const after = await scopes();
  expect(after).toHaveLength(2);
  expect(after).toContainEqual(retained);
  expect(after.some(({ fence }) => fence === empty.fence)).toBe(false);
  expect(after.find(({ fence }) => fence !== retained.fence)).toMatchObject({
    opened: true,
    frontier: { driver: 'entry', version: 1 },
  });
}, 60_000);

test('completed native capture admits an explicit empty publication through the native command', async () => {
  const collectionId = await saved();
  await f.prepareSource(collectionId);
  const identity = f.runtime.identity;
  const actor = await identity.access.authenticate(f.owner, { pool: f.database.pool, deadline: Date.now() + 30_000 });
  const result = await createCollectionPublications({
    pool: f.database.pool,
    access: identity.access,
    tokens: identity.tokenKeys,
  }).publishSelected(actor, collectionId, { revision: 1, subjectIds: [] }, randomUUID());
  expect(result.value.publication).toMatchObject({ state: 'complete', itemCount: 0 });
}, 30_000);

test('a competing repair adopts the committed page without overwriting it or claiming progress', async () => {
  const id = await saved();
  await f.entry(await f.subject('Concurrent repair second source'));
  await f.prepareSource(id);
  const pool = f.database.pool;
  const call = (rawKeys = 100) => ({
    route: routeOf(id)!,
    collectionId: id,
    deadline: Date.now() + 30_000,
    allowance: { reservationId: randomUUID(), ...canonicalSourceCallAllowance(), rawKeys },
  });
  const admitted = await observeCanonicalSource(pool, call());
  if (admitted.state !== 'admitted') throw new Error(admitted.reason);
  const { basis } = admitted;
  const started = await beginCanonicalSourceRepair(pool, { ...call(), basis });
  if (started.state !== 'working') throw new Error(started.reason);
  const page = { basis, repair: started.repair };
  const native = librarySemanticObservations();
  let committed: string | undefined;
  const follower = await repairCanonicalSourceStep(pool, {
    ...call(1),
    ...page,
    semanticObservations: {
      ...native,
      canonical: {
        ...native.canonical,
        async readMappings(client, originals) {
          const mappings = await native.canonical.readMappings(client, originals);
          const winner = await repairCanonicalSourceStep(pool, { ...call(1), ...page });
          if (winner.state !== 'working') throw new Error('Expected a committed first page');
          committed = winner.repair.after?.factId;
          return mappings;
        },
      },
    },
  });
  expect(committed).toBeDefined();
  expect(follower).toMatchObject({ state: 'working', repair: { after: { factId: committed } }, examined: [] });
  expect(follower.work.candidateKeys).toBe(1);
  const resumed = await beginCanonicalSourceRepair(pool, { ...call(), basis });
  expect(resumed).toMatchObject({ state: 'working', repair: { after: { factId: committed } } });
  await f.entry(await f.subject('Concurrent repair changed owner facts'));
  const invalidated = await repairCanonicalSourceStep(pool, { ...call(1), ...page });
  expect(invalidated.state).toBe('basis_changed');
}, 120_000);
