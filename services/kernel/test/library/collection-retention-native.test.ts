import { afterAll, beforeAll, expect, test } from 'bun:test';
import { principalCommandIdentity, runCommand } from '../../src/command/command.ts';
import { resourceAuthorization } from '../../src/library/access-port.ts';
import { recordPublicCollectionReduction } from '../../src/library/collections.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { createProfileEntryFixture, entryKey, type NativeProfileFixture } from './support/profile-entry-fixture.ts';

let f: NativeProfileFixture;
let owner: Awaited<ReturnType<NativeProfileFixture['identity']>>;
const now = Date.now();
const clock = () => new Date(now);
beforeAll(async () => {
  f = await createProfileEntryFixture({ clock });
  owner = await f.identity([
    'account:read',
    'account:update',
    'subject:read',
    'collection:create',
    'collection:read',
    'collection:update',
    'collection:delete',
    'library_pin:update',
  ]);
  expect((await f.send('steward', 'POST', '/v1/platform/exposure/collections:open')).status).toBe(200);
}, 120000);
afterAll(async () => {
  await f?.close();
});

async function make(visibility: 'private' | 'public' = 'private') {
  const r = await f.send(owner.bearer, 'POST', '/v1/collections', {
    title: 'Retained original',
    description: 'private payload',
    visibility,
  });
  expect(r.status).toBe(201);
  return (await r.json()).collection;
}
async function current(id: string) {
  const r = await f.send(owner.bearer, 'GET', `/v1/collections/${id}`);
  expect(r.status).toBe(200);
  return (await r.json()).collection;
}
async function remove(id: string, revision: number, key = entryKey()) {
  const r = await f.send(owner.bearer, 'DELETE', `/v1/collections/${id}?revision=${revision}`, undefined, key);
  expect(r.status).toBe(204);
  const deletionId = r.headers.get('Library-Collection-Deletion-Id');
  if (!deletionId) throw new Error('Missing committed deletion episode');
  return { deletionId, revision: Number(r.headers.get('Library-Collection-Deletion-Revision')) };
}
async function locator(id: string) {
  const row = (
    await f.pool.query<{ purgeAfter: string; deletionId: string; revision: number }>(
      'SELECT purge_after::text AS "purgeAfter", deletion_id::text AS "deletionId", revision FROM library.collection WHERE route=$1 AND collection_id=$2',
      [routeOf(id), id],
    )
  ).rows[0];
  if (!row) throw new Error('Missing retained Collection');
  return { ...row, route: routeOf(id)!, collectionId: id, accountId: owner.actor.accountId };
}
async function snapshot(id: string) {
  return (
    await f.pool.query('SELECT to_jsonb(c) AS row FROM library.collection c WHERE route=$1 AND collection_id=$2', [
      routeOf(id),
      id,
    ])
  ).rows;
}

test('clearing the owner ticket closes direct Collection Undo while leaving the graph intact', async () => {
  const { id, revision, title, description } = await make();
  const episode = await remove(id, revision);
  const before = await snapshot(id);
  const base = '/v1/accounts/' + owner.actor.accountId + '/trash';
  const point = await f.pool.query<{ ticket: string }>(
    "SELECT ticket FROM core.trash_item WHERE owner_id=$1 AND kind='library_collection' AND deletion_id=$2",
    [owner.actor.accountId, episode.deletionId],
  );
  const path = base + '/' + point.rows[0]!.ticket;
  const preview = await f.send(owner.bearer, 'GET', path);
  expect(preview.status).toBe(200);
  expect(await preview.json()).toMatchObject({ title, text: description });
  expect((await f.send(owner.bearer, 'POST', path + '/clear')).status).toBe(200);
  expect((await f.send(owner.bearer, 'GET', path)).status).toBe(404);
  expect((await f.send(owner.bearer, 'POST', path + '/restore')).status).toBe(404);
  expect((await f.send(owner.bearer, 'POST', `/v1/collections/${id}:restore`, episode)).status).toBe(409);
  expect(await snapshot(id)).toEqual(before);
}, 120000);

test('exact Undo does not revive an independently deleted duplicate; D1 cannot restore D3', async () => {
  const collection = await make(),
    id = collection.id;
  const subjectId = await f.createSubject('game');
  const added = [];
  for (const note of ['first', 'removed independently', 'last']) {
    const r = await f.send(owner.bearer, 'POST', `/v1/collections/${id}/members`, {
      target: { family: 'subject', id: subjectId },
      note,
    });
    expect(r.status).toBe(201);
    added.push((await r.json()).member);
  }
  const removed = await f.send(
    owner.bearer,
    'DELETE',
    `/v1/collections/${id}/members/${added[1].id}?revision=${(await current(id)).revision}`,
  );
  expect(removed.status).toBe(204);
  const before = await current(id),
    receipt = entryKey();
  const first = await remove(id, before.revision, receipt),
    d1 = await locator(id);
  expect(await remove(id, before.revision, receipt)).toEqual(first);
  const restored = await f.send(owner.bearer, 'POST', `/v1/collections/${id}:restore`, first);
  expect(restored.status).toBe(200);
  const page = await f.send(owner.bearer, 'GET', `/v1/collections/${id}/members`);
  expect((await page.json()).members).toEqual([added[0], added[2]]);
  await remove(id, (await current(id)).revision);
  const d3 = await locator(id),
    beforeStale = await snapshot(id);
  expect(d3.deletionId).not.toBe(d1.deletionId);
  expect((await f.send(owner.bearer, 'POST', `/v1/collections/${id}:restore`, first)).status).toBe(409);
  const shelfBeforeReplay = (
      await f.pool.query(
        'SELECT generation_id,bucket,type_id,n::text FROM library.shelf_count WHERE route=$1 AND account_id=$2 ORDER BY generation_id,bucket,type_id',
        [d3.route, owner.actor.accountId],
      )
    ).rows,
    deletedEventsBeforeReplay = (
      await f.pool.query(
        "SELECT count(*)::text AS count FROM core.outbox WHERE subject=$1 AND type='com.rezics.library.collection.deleted.v1'",
        [id],
      )
    ).rows[0]?.count;
  expect(deletedEventsBeforeReplay).toBe('2');
  expect(await remove(id, before.revision, receipt)).toEqual(first);
  expect(await snapshot(id)).toEqual(beforeStale);
  expect(
    (
      await f.pool.query(
        'SELECT generation_id,bucket,type_id,n::text FROM library.shelf_count WHERE route=$1 AND account_id=$2 ORDER BY generation_id,bucket,type_id',
        [d3.route, owner.actor.accountId],
      )
    ).rows,
  ).toEqual(shelfBeforeReplay);
  expect(
    (
      await f.pool.query(
        "SELECT count(*)::text AS count FROM core.outbox WHERE subject=$1 AND type='com.rezics.library.collection.deleted.v1'",
        [id],
      )
    ).rows[0]?.count,
  ).toBe(deletedEventsBeforeReplay);
}, 120000);

test('public Collection reductions keep head, log and unresolved coverage atomic for associated and standalone commands', async () => {
  const collection = await make('public');
  const id = collection.id,
    route = routeOf(id)!,
    partition = partitionOf(route);
  const subjectId = await f.createSubject('game');
  const member = await f.send(owner.bearer, 'POST', `/v1/collections/${id}/members`, {
    target: { family: 'subject', id: subjectId },
  });
  expect(member.status).toBe(201);
  const memberId = (await member.json()).member.id;
  const log = async () =>
    (
      await f.pool.query(
        `SELECT h.owner_epoch,h.position::text,l.affected,l.impacts,p.through_position::text
     FROM semantic.public_filter_privacy_head h
     JOIN semantic.public_filter_privacy_log l USING(partition_no,owner_epoch,position)
     JOIN semantic.public_filter_privacy_pending p ON p.partition_no=h.partition_no
       AND p.input_key=$2 AND p.through_position=h.position
     WHERE h.partition_no=$1`,
        [partition, JSON.stringify(['scope', 'unresolved'])],
      )
    ).rows;
  const check = async () => {
    const rows = await log();
    expect(rows).toHaveLength(1);
    expect(rows[0].affected).toEqual([{ kind: 'collection', route, collection: id }]);
    expect(rows[0].impacts).toEqual([{ kind: 'dependency', locator: { kind: 'collection', route, collection: id } }]);
    expect(rows[0].position).toBe(rows[0].through_position);
  };
  // Native HTTP commands carry the actual Library request accounting association.
  expect(
    (
      await f.send(
        owner.bearer,
        'DELETE',
        `/v1/collections/${id}/members/${memberId}?revision=${(await current(id)).revision}`,
      )
    ).status,
  ).toBe(204);
  await check();
  expect(
    (
      await f.send(owner.bearer, 'PATCH', `/v1/collections/${id}`, {
        revision: (await current(id)).revision,
        visibility: 'private',
      })
    ).status,
  ).toBe(200);
  await check();
  expect(
    (
      await f.send(owner.bearer, 'PATCH', `/v1/collections/${id}`, {
        revision: (await current(id)).revision,
        visibility: 'public',
      })
    ).status,
  ).toBe(200);
  const commandOptions = () => {
    const actor = owner.actor;
    const deadline = Date.now() + 30_000;
    return {
      ...principalCommandIdentity(actor),
      partition,
      clock,
      deadline,
      authorization: resourceAuthorization({
        access: f.access,
        actor,
        action: 'collection:update',
        anchor: {
          resource: { route, id },
          async validate(client) {
            const { rowCount } = await client.query(
              `SELECT 1 FROM library.collection WHERE route=$1 AND collection_id=$2
               AND curator_account_id=$3 AND state='active'`,
              [route, id, actor.accountId],
            );
            return rowCount === 1;
          },
        },
        context: { pool: f.pool, partition, deadline },
      }),
    };
  };
  const standalone = () =>
    runCommand(f.pool, commandOptions(), async (tx, command) => {
      await recordPublicCollectionReduction(tx, route, id, command.transactionId);
      return {
        value: null,
        events: [{ type: 'com.rezics.library.collection.updated.v1', subject: id, data: { collectionId: id } }],
      };
    });
  await standalone();
  await check();
  const before = await log();
  await expect(
    runCommand(f.pool, commandOptions(), async (tx, command) => {
      await recordPublicCollectionReduction(tx, route, id, command.transactionId);
      throw new Error('Rollback original Collection reduction');
    }),
  ).rejects.toThrow('Rollback original Collection reduction');
  expect(await log()).toEqual(before);
  await expect(
    runCommand(f.pool, commandOptions(), async (tx, command) => {
      await tx.query('UPDATE semantic.public_filter_privacy_head SET owner_epoch=owner_epoch+1 WHERE partition_no=$1', [
        partition,
      ]);
      await recordPublicCollectionReduction(tx, route, id, command.transactionId);
      return { value: null, events: [] };
    }),
  ).rejects.toThrow();
  expect(await log()).toEqual(before);
  await remove(id, (await current(id)).revision);
  await check();
}, 120000);
