import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { routeOf } from '../../src/route/route.ts';
import { LINKS_PROJECTED, SUBJECT_MERGED } from '../../src/semantic/events.ts';
import { runIdentityTerminalCommand } from '../../src/semantic/identity-terminal-closure-command.ts';
import { mergeSubjectsInCommand } from '../../src/semantic/merges.ts';
import { openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';
import { identityFixture, homeOf, deadline, release } from './identity-fixture.ts';

let db: GrowthDatabase;
beforeAll(async () => {
  db = await openGrowthDatabase();
}, 30_000);
afterAll(async () => {
  if (db) await db.close();
});

async function mergeEvents(id: string) {
  return (
    await db.pool.query(
      `SELECT epoch, position::text, data FROM core.outbox WHERE partition_no=$1 AND subject=$2 AND type=$3`,
      [homeOf(id), id, SUBJECT_MERGED],
    )
  ).rows;
}

test('a cross-home merge commits its original, revision and outbox together once, even after rollback and replay', async () => {
  const f = await identityFixture(db.pool, db.admin);
  const [source, root] = [await f.create(), await f.create(0x6e00)].sort() as [string, string];
  await f.baseline(source);
  expect(homeOf(source)).not.toBe(homeOf(root));
  const data = { id: source, survivor: root };
  const failure = new Error('Roll back the native redirect');
  await expect(
    runIdentityTerminalCommand(
      db.pool,
      {
        partition: homeOf(source),
        deadline: deadline(),
        authorization: await f.authorization('subject:merge'),
        principal: { kind: 'account', id: f.editor.accountId },
        basis: { clientId: f.editor.clientId, requestedBy: f.editor.requestedBy },
      },
      async (tx, { transactionId }) => {
        const merged = await mergeSubjectsInCommand(tx, transactionId, { survivor: root, redirected: source, release });
        expect(merged.events).toContainEqual({ type: SUBJECT_MERGED, subject: source, data });
        throw failure;
      },
    ),
  ).rejects.toBe(failure);
  expect(await mergeEvents(source)).toEqual([]);
  expect(
    (
      await db.pool.query('SELECT target FROM semantic.redirect WHERE route=$1 AND subject_id=$2', [
        routeOf(source),
        source,
      ])
    ).rows,
  ).toEqual([]);

  const key = randomUUID();
  const { component, revision } = await f.merge(source, root, key);
  expect(revision).toBe(2);
  expect(component.partition).toBe(homeOf(source));
  const committed = await db.pool.query(
    `SELECT r.revision, d.target, b.epoch, b.position::text
       FROM semantic.revision r JOIN semantic.redirect d USING (route,subject_id,recorded_transaction_id)
       JOIN editorial.write_basis b ON b.partition_no=$3 AND b.transaction_id=r.recorded_transaction_id
      WHERE r.route=$1 AND r.subject_id=$2`,
    [routeOf(source), source, homeOf(source)],
  );
  const fence = { epoch: component.epoch, position: component.position.toString() };
  expect(committed.rows).toEqual([{ revision, target: root, ...fence }]);
  expect(await mergeEvents(source)).toEqual([{ ...fence, data }]);
  expect((await f.merge(source, root, key)).component).toEqual(component);
  await f.finishMove(source, root);
  await f.finishMove(source, root);
  expect(await mergeEvents(source)).toEqual([{ ...fence, data }]);
  expect(await mergeEvents(root)).toEqual([]);
}, 30_000);

test('member maintenance projects an inherited redirect in its original home without a second merge revision', async () => {
  const f = await identityFixture(db.pool, db.admin);
  const [next, root, source] = [await f.create(0x6d00), await f.create(0x6e00), await f.create()].sort() as [
    string,
    string,
    string,
  ];
  const merged = await f.merge(source, root);
  await f.finishMove(source, root);
  await f.merge(root, next);
  await f.finishMove(root, next);
  await f.finishMove(source, next);
  await f.finishMove(source, next);
  const projections = await db.pool.query(
    `SELECT d.target, x.data FROM semantic.redirect d
       JOIN core.outbox x ON x.partition_no=$3 AND x.xmin=d.xmin AND x.type=$4
      WHERE d.route=$1 AND d.subject_id=$2 AND d.target=$5`,
    [routeOf(source), source, homeOf(source), LINKS_PROJECTED, next],
  );
  expect(projections.rows).toEqual([{ target: next, data: { subjects: [next] } }]);
  const revisions = await db.pool.query(
    'SELECT revision FROM semantic.revision WHERE route=$1 AND subject_id=$2 ORDER BY revision',
    [routeOf(source), source],
  );
  expect(revisions.rows).toEqual([{ revision: 1 }, { revision: merged.revision }]);
  expect(await mergeEvents(source)).toHaveLength(1);
}, 30_000);
