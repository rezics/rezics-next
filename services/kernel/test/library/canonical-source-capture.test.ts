import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { routeOf } from '../../src/route/route.ts';
import { canonicalSourceCallAllowance } from '../../src/library/canonical-source-bounds.ts';
import { advanceCanonicalSourceCapture } from '../../src/library/canonical-source-store.ts';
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
    (await f.database.admin.query<typeof scope>(
      'SELECT identity,frontier FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2',
      [route, id],
    )).rows[0]!;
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
    (await f.database.admin.query('SELECT 1 FROM library.native_source_capture WHERE route=$1 AND capture_id=$2', [
      route,
      captureId,
    ])).rowCount,
  ).toBe(0);

  expect(await advanceCanonicalSourceCapture(f.database.pool, call())).toMatchObject({ reason: 'incomplete' });
  const restarted = await current();
  expect(restarted.identity).toEqual(previous.identity);
  expect(restarted.frontier?.captureId).toEqual(expect.any(String));
  expect(restarted.frontier?.captureId).not.toBe(captureId);
});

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
