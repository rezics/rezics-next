import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Value } from 'typebox/value';
import '../../src/access/durable-initiator.ts';
import { withConnection } from '../../src/database/pool.ts';
import { runCollectionBulkPage } from '../../src/library/collection-bulk-work.ts';
import { pageCollectionBulkManifest, readCollectionBulk } from '../../src/library/collection-bulk-store.ts';
import { bulkPreviewSchema } from '../../src/library/bulk-schemas.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { testTokens } from '../support/test-kernel.ts';
import {
  createCollectionBatchFixture,
  entryKey,
  type CollectionBatchFixture,
} from './support/collection-batch-fixture.ts';

let f: CollectionBatchFixture;
let owner: Awaited<ReturnType<CollectionBatchFixture['identity']>>;
let time = Date.now();
const clock = () => new Date(time);

beforeAll(async () => {
  f = await createCollectionBatchFixture({ clock });
  owner = await f.identity([
    'subject:create',
    'subject:read',
    'collection:create',
    'collection:read',
    'collection:update',
    'library_entry:read',
    'library_entry:list',
    'library_entry:update',
  ]);
}, 120000);

afterAll(async () => {
  await f?.close();
});

const dependencies = () => ({
  pool: f.pool,
  access: f.access,
  tokens: testTokens(),
  clock,
  readConsent: async () => ({
    actorAccountId: owner.actor.accountId,
    clientId: owner.actor.clientId,
    scopes: owner.actor.scopes,
  }),
});

test('preview captures only exact curated occurrences and confirmed replay preserves their native receipts', async () => {
  const collection = await f.make('private', owner);
  const subjectId = await f.createSubject('game');
  const first = await f.commands.addMember(
    owner.actor,
    collection.id,
    { target: { family: 'subject', id: subjectId }, note: 'first' },
    entryKey(),
  );
  const selectedSibling = await f.commands.addMember(
    owner.actor,
    collection.id,
    { target: { family: 'subject', id: subjectId }, note: 'selected sibling' },
    entryKey(),
  );
  const unselectedSibling = await f.commands.addMember(
    owner.actor,
    collection.id,
    { target: { family: 'subject', id: subjectId }, note: 'unselected sibling' },
    entryKey(),
  );
  const nested = await f.make('private', owner);
  const target = { family: 'subject', subjectOwner: 'library', id: nested.id } as const;
  const added = await f.send(owner.bearer, 'POST', `/v1/collections/${collection.id}/members`, { target }, entryKey());
  expect(added.status).toBe(201);
  const mixed = (await added.json()).member;
  const selectedIds = [first.value.id, selectedSibling.value.id, mixed.id];
  const request = {
    action: 'remove_from_collection',
    collectionId: collection.id,
    selection: { kind: 'occurrences', memberIds: selectedIds },
  } as const;
  expect(Value.Check(bulkPreviewSchema, request)).toBe(true);
  const before = await f.pool.query<{
    memberId: string;
    subjectId: string | null;
    memberRevision: string;
    transactionId: string;
    addedAt: string;
    deletionId: string | null;
  }>(
    `SELECT member_id AS "memberId",subject_id AS "subjectId",member_revision::text AS "memberRevision",
      transaction_id AS "transactionId",added_at::text AS "addedAt",deletion_id AS "deletionId"
     FROM library.collection_member WHERE route=$1 AND collection_id=$2 AND member_id=ANY($3::uuid[])
     ORDER BY member_id`,
    [routeOf(collection.id), collection.id, selectedIds],
  );
  const idempotencyKey = entryKey();
  const response = await f.send(owner.bearer, 'POST', '/v1/libraryOperations', request, idempotencyKey);
  expect(response.status, await response.clone().text()).toBe(201);
  const created = (await response.json()) as {
    operation: { id: string; phase: string; counts: { capturedOccurrences: number; targets: number } };
  };
  const operationId = created.operation.id;
  expect(created.operation).toMatchObject({ phase: 'preview', destinationVisibility: 'private' });
  expect(created.operation.counts).toMatchObject({ capturedOccurrences: 3, targets: 3 });
  const replay = await f.send(owner.bearer, 'POST', '/v1/libraryOperations', request, idempotencyKey);
  expect(((await replay.json()) as { operation: { id: string } }).operation.id).toBe(operationId);

  const key = { route: routeOf(owner.actor.accountId)!, operationId, accountId: owner.actor.accountId };
  const stored = await withConnection(f.pool, async (tx) => ({
    operation: (await readCollectionBulk(tx, key))!,
    rows: await pageCollectionBulkManifest(tx, key),
  }));
  expect(stored.operation.phase).toBe('preview');
  expect(stored.rows.map((row) => row.target)).toEqual(
    selectedIds.map((memberId, ordinal) => {
      const row = before.rows.find((candidate) => candidate.memberId === memberId)!;
      return {
        kind: 'occurrence',
        operationId,
        ordinal: String(ordinal),
        collectionId: collection.id,
        memberId,
        subjectId: row.subjectId,
        resource: memberId === mixed.id ? target : { family: 'subject', id: row.subjectId },
        expected: {
          memberRevision: row.memberRevision,
          transactionId: row.transactionId,
          addedAt: row.addedAt,
        },
      };
    }),
  );
  const unchanged = await f.pool.query(
    `SELECT member_id AS "memberId",deletion_id AS "deletionId",member_revision::text AS revision,
      transaction_id AS "transactionId",added_at::text AS "addedAt"
     FROM library.collection_member WHERE route=$1 AND collection_id=$2 AND member_id=ANY($3::uuid[]) ORDER BY member_id`,
    [routeOf(collection.id), collection.id, selectedIds],
  );
  expect(unchanged.rows.map((row) => row.deletionId)).toEqual([null, null, null]);
  expect(unchanged.rows.map((row) => [row.revision, row.transactionId, row.addedAt])).toEqual(
    before.rows.map((row) => [row.memberRevision, row.transactionId, row.addedAt]),
  );

  await f.commands.updateMemberNote(
    owner.actor,
    collection.id,
    first.value.id,
    { note: 'edited after preview' },
    entryKey(),
  );
  const replacement = await f.commands.addMember(
    owner.actor,
    collection.id,
    { target: { family: 'subject', id: subjectId }, note: 'added after preview' },
    entryKey(),
  );
  const confirmKey = entryKey();
  const confirmed = await f.send(owner.bearer, 'POST', `/v1/libraryOperations/${operationId}:confirm`, {}, confirmKey);
  expect(confirmed.status).toBe(200);
  const confirmReplay = await f.send(
    owner.bearer,
    'POST',
    `/v1/libraryOperations/${operationId}:confirm`,
    {},
    confirmKey,
  );
  expect(confirmReplay.status).toBe(200);

  const work: Parameters<typeof runCollectionBulkPage>[0] = {
    ...dependencies(),
    readResources: async (_actor, targets) =>
      targets.map((resource) =>
        resource.subjectOwner === 'library' && resource.id === nested.id ? { ...resource, title: nested.title } : null,
      ),
  };
  await runCollectionBulkPage(work, { route: key.route, operationId });
  expect(await runCollectionBulkPage(work, { route: key.route, operationId })).toBe(false);
  const outcomes = await f.send(owner.bearer, 'GET', `/v1/libraryOperations/${operationId}/outcomes`);
  const page = await outcomes.json();
  expect(page.outcomes[2]).toMatchObject({ memberId: mixed.id, target, subjectId: null });
  expect(page.outcomes.map((row: { state: string; reason: string | null }) => [row.state, row.reason])).toEqual([
    ['conflict', 'revision_mismatch'],
    ['applied', null],
    ['applied', null],
  ]);
  const active = await f.pool.query<{ memberId: string }>(
    `SELECT member_id AS "memberId" FROM library.collection_member WHERE route=$1 AND collection_id=$2
     AND deletion_id IS NULL ORDER BY member_id`,
    [routeOf(collection.id), collection.id],
  );
  expect(active.rows.map((row) => row.memberId).sort()).toEqual(
    [first.value.id, unselectedSibling.value.id, replacement.value.id].sort(),
  );
  const deletion = await f.pool.query<{ deletionId: string; purgeAfter: string }>(
    `SELECT deletion_id AS "deletionId",purge_after::text AS "purgeAfter" FROM library.collection_member
     WHERE route=$1 AND collection_id=$2 AND member_id=$3`,
    [routeOf(collection.id), collection.id, selectedSibling.value.id],
  );
  expect(deletion.rows).toHaveLength(1);
  expect(deletion.rows[0]?.deletionId).toBeTruthy();
  const originalDeadline = deletion.rows[0]?.purgeAfter;
  time += 60_000;
  expect(await runCollectionBulkPage(work, { route: key.route, operationId })).toBe(false);
  const replayedDeletion = await f.pool.query<{ deletionId: string; purgeAfter: string }>(
    `SELECT deletion_id AS "deletionId",purge_after::text AS "purgeAfter" FROM library.collection_member
     WHERE route=$1 AND collection_id=$2 AND member_id=$3`,
    [routeOf(collection.id), collection.id, selectedSibling.value.id],
  );
  expect(replayedDeletion.rows).toEqual(deletion.rows);
  expect(replayedDeletion.rows[0]?.purgeAfter).toBe(originalDeadline);
}, 120000);

test('local occurrence refusal at Subject restoration closes pending rows without member deletion', async () => {
  const collection = await f.make('private', owner);
  const subjectId = await f.createSubject('game');
  const memberIds: string[] = [];
  for (let n = 0; n < 2; n++) {
    const added = await f.commands.addMember(
      owner.actor,
      collection.id,
      { target: { family: 'subject', id: subjectId }, note: String(n) },
      entryKey(),
    );
    memberIds.push(added.value.id);
  }
  const preview = await f.send(owner.bearer, 'POST', '/v1/libraryOperations', {
    action: 'remove_from_collection',
    collectionId: collection.id,
    selection: { kind: 'occurrences', memberIds },
  });
  expect(preview.status).toBe(201);
  const { id: operationId, route } = (await preview.json()).operation;
  const url = '/v1/libraryOperations/' + operationId;
  expect((await f.send(owner.bearer, 'POST', url + ':confirm', {})).status).toBe(200);
  let checks = 0;
  const runtime = dependencies();
  await runCollectionBulkPage(
    { ...runtime, readConsent: async () => (++checks === 1 ? runtime.readConsent() : null) },
    { route, operationId },
  );
  expect(checks).toBe(2);
  const rows = await withConnection(f.pool, (tx) =>
    pageCollectionBulkManifest(tx, { route, operationId, accountId: owner.actor.accountId }),
  );
  expect(rows.map((row) => [row.state, row.reason, row.evidence])).toEqual([
    ['denied', 'authority_lost', null],
    ['denied', 'authority_lost', null],
  ]);
  expect(await runCollectionBulkPage(runtime, { route, operationId })).toBe(false);
  const page = await f.send(owner.bearer, 'GET', '/v1/collections/' + collection.id + '/members');
  expect(page.status).toBe(200);
  expect((await page.json()).members.map((row: { id: string }) => row.id)).toEqual(memberIds);
}, 120000);

for (const remote of [false, true]) {
  test(
    (remote ? 'remote' : 'same-home') + ' bulk effects retain the reviewed audience across confirmation and replay',
    async () => {
      const route = routeOf(owner.actor.accountId)!;
      const curator = remote ? await f.identity(owner.actor.scopes, partitionOf(route) === 1 ? 2 : 1) : owner;
      const collection = await f.make('private', curator);
      const collectionId = collection.id;
      expect(routeOf(collectionId) !== route).toBe(remote);
      if (remote) await f.grant(collectionId, owner.actor.accountId);
      const subjectId = await f.createSubject('game');
      const member = (
        await f.commands.addMember(
          curator.actor,
          collectionId,
          { target: { family: 'subject', id: subjectId } },
          entryKey(),
        )
      ).value;
      const other = await f.createSubject('game');
      const requests = [
        { action: 'add_to_collection', collectionId, selection: { kind: 'explicit', targets: [{ subjectId: other }] } },
        { action: 'remove_from_collection', collectionId, selection: { kind: 'occurrences', memberIds: [member.id] } },
      ];
      const operations = [];
      for (const request of requests) {
        const key = entryKey();
        const response = await f.send(owner.bearer, 'POST', '/v1/libraryOperations', request, key);
        expect(response.status, await response.clone().text()).toBe(201);
        const { operation } = await response.json();
        expect(operation).toMatchObject({ collectionId, destinationVisibility: 'private', counts: { targets: 1 } });
        const url = '/v1/libraryOperations/' + operation.id;
        const confirmKey = entryKey();
        const confirmed = await f.send(owner.bearer, 'POST', url + ':confirm', {}, confirmKey);
        expect(confirmed.status).toBe(200);
        operations.push({ operationId: operation.id, request, key, confirmKey, url });
      }

      // The parent changes after both dispatches and before either worker can touch membership.
      const header = await f.send(curator.bearer, 'GET', '/v1/collections/' + collectionId);
      const published = await f.commands.updateCollection(
        curator.actor,
        collectionId,
        {
          revision: (await header.json()).collection.revision,
          visibility: remote ? 'unlisted' : 'public',
        },
        entryKey(),
      );
      for (const { operationId, request, key, url } of operations) {
        const replay = await f.send(owner.bearer, 'POST', '/v1/libraryOperations', request, key);
        expect((await replay.json()).operation).toMatchObject({ id: operationId, destinationVisibility: 'private' });
        await runCollectionBulkPage(dependencies(), { route, operationId });
        const status = await f.send(owner.bearer, 'GET', url);
        expect((await status.json()).operation).toMatchObject({
          phase: 'completed_with_errors',
          destinationVisibility: 'private',
          counts: { conflict: 1, applied: 0, pending: 0 },
        });
        const outcomes = await f.send(owner.bearer, 'GET', url + '/outcomes?state=conflict');
        expect((await outcomes.json()).outcomes).toMatchObject([
          {
            state: 'conflict',
            reason: 'revision_mismatch',
            resultingMemberId: null,
            memberDeletion: null,
          },
        ]);
      }
      // Returning to the old audience cannot reactivate a terminal conflict.
      await f.commands.updateCollection(
        curator.actor,
        collectionId,
        { revision: published.value.revision, visibility: 'private' },
        entryKey(),
      );
      for (const { url, operationId, confirmKey } of operations) {
        const replay = await f.send(owner.bearer, 'POST', url + ':confirm', {}, confirmKey);
        expect((await replay.json()).operation).toMatchObject({ id: operationId, destinationVisibility: 'private' });
        expect(await runCollectionBulkPage(dependencies(), { route, operationId })).toBe(false);
      }
      const remaining = await f.send(curator.bearer, 'GET', '/v1/collections/' + collectionId + '/members');
      expect((await remaining.json()).members.map(({ id }: { id: string }) => id)).toEqual([member.id]);
    },
    120000,
  );
}
