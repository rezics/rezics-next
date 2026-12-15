import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createPool, withQueryAccounting } from '../../src/database/pool.ts';
import { settleChangePage } from '../../src/events/change-page.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { beginSemanticErasure, readSemanticErasure, stepSemanticErasure } from '../../src/semantic/account-erasure.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { linkProjection, LINKS_CONSUMER } from '../../src/semantic/links.ts';
import { accountErasureFixture, type AccountErasureFixture } from './support/account-erasure-fixture.ts';
import { signedLinkBirth } from './support/signed-link-birth.ts';

let f: AccountErasureFixture;
beforeAll(async () => {
  f = await accountErasureFixture();
}, 180_000);
afterAll(async () => {
  await f?.close();
}, 180_000);

test('a signed holder survives operator erasure and an interrupted expansion before inverse delivery', async () => {
  const actor = await f.person();
  await f.grant(GLOBAL_CONTEXT, actor, ['subject:create']);
  const pool = createPool(f.db.url, { pipeline: true });
  try {
    const {
      rows: [address],
    } = await pool.query<{ partition_no: number }>(
      'SELECT partition_no FROM core.partition WHERE partition_no BETWEEN 1 AND 15 AND position=0 ORDER BY partition_no LIMIT 1',
    );
    const home = address!.partition_no;
    const { target, books } = await signedLinkBirth(pool, [home], actor.accountId);
    const { id, attempt, original, replay } = books[0]!;
    const keys = [home, actor.accountId, original];
    const originalRoles = async () =>
      (
        await pool.query(
          `SELECT r.store, r.role, r.record_key::text FROM semantic.erasure_original o
       CROSS JOIN LATERAL semantic.original_role_records(o) r
       WHERE (o.partition_no,o.account_id,o.transaction_id)=($1,$2,$3) ORDER BY 1,2,3`,
          keys,
        )
      ).rows;
    const expandedRoles = async () =>
      (
        await pool.query(
          `SELECT l.store,l.role,l.record_key::text FROM semantic.erasure_locator l
       WHERE (l.partition_no,l.account_id,l.source_transaction_id)=($1,$2,$3) ORDER BY 1,2,3`,
          keys,
        )
      ).rows;
    const before = await originalRoles();
    expect(before.filter((r) => r.store === 'fact' && r.role === 'operator')).toHaveLength(2);
    expect(before.filter((r) => r.store === 'fact' && r.role === 'actor')).toHaveLength(2);
    expect(before.filter((r) => r.store === 'write_basis')).toHaveLength(1);
    expect(before.filter((r) => r.store === 'outbound_link')).toHaveLength(0);
    expect((await replay()).body.subject.id).toBe(id);
    await f.tombstone(actor);
    expect((await replay()).response.status).toBe(401);
    await beginSemanticErasure(pool, actor.accountId);
    const advance = () => stepSemanticErasure(pool, actor.accountId, 'workflow');
    for (let step = 0; step < 100 && (await readSemanticErasure(pool, actor.accountId))!.partition < home; step++)
      await advance();
    expect((await readSemanticErasure(pool, actor.accountId))!.partition).toBe(home);
    const interrupted = new Error('Lose the local expansion before commit');
    await expect(
      withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          async query(sql, _args, dispatch) {
            const value = await dispatch();
            if (sql.includes('semantic.expand_original_roles(')) throw interrupted;
            return value;
          },
        },
        advance,
      ),
    ).rejects.toBe(interrupted);
    expect(await originalRoles()).toEqual(before);
    expect(await expandedRoles()).toEqual([]);
    expect((await advance()).changed).toBe(true);
    expect(await originalRoles()).toEqual([]);
    expect(await expandedRoles()).toEqual(before);

    // Drive actual local minimization. Other homes and shared custody
    // remain outstanding and cannot lend a completion claim.
    const factsDone = async () =>
      (
        await pool.query(
          `SELECT FROM semantic.erasure_locator WHERE (partition_no,account_id,source_transaction_id)=($1,$2,$3)
       AND store='fact' AND state='minimized'`,
          keys,
        )
      ).rowCount;
    for (let step = 0; step < 32 && (await factsDone()) !== 4; step++) await advance();
    expect(await factsDone()).toBe(4);
    expect(
      (
        await pool.query(
          `SELECT FROM semantic.erasure_locator WHERE (partition_no,account_id)=($1,$2) AND store='outbound_link'`,
          [home, actor.accountId],
        )
      ).rowCount,
    ).toBe(0);
    expect((await linkProjection(pool).run(home)).status).toBe('read');
    const copies = await pool.query(
      `SELECT l.recorded_transaction_id AS attempt,n.value::int AS members,
        i.present AS inverse,f.body#>>'{value,content}' AS retained
       FROM semantic.outbound_link l JOIN semantic.outbound_link_count n USING(route,subject_id,property,filter_value)
       JOIN semantic.fact f ON (f.route,f.subject_id,f.statement_id)=(l.route,l.subject_id,l.statement_id)
       JOIN semantic.inbound_link i ON (i.subject_id,i.source_subject_id,i.statement_id)=
         (l.target_subject_id,l.subject_id,l.statement_id)
       WHERE (l.route,l.subject_id,l.target_subject_id)=($1,$2,$3) AND l.present AND f.operation='assert'`,
      [routeOf(id), id, target],
    );
    expect(copies.rows).toEqual([{ attempt, members: 1, inverse: true, retained: target }]);
    expect((await f.status(actor.accountId))?.participants.semantic?.outcome).toBe('pending');
  } finally {
    await pool.end();
  }
}, 120_000);

test('two signed holders reject a rename between cold discovery and inverse commit', async () => {
  const pool = createPool(f.db.url, { pipeline: true });
  try {
    const homes = (
      await pool.query<{ partition_no: number }>(
        'SELECT partition_no FROM core.partition WHERE partition_no BETWEEN 32 AND 64 AND position=0 ORDER BY partition_no LIMIT 2',
      )
    ).rows.map((r) => r.partition_no);
    expect(homes).toHaveLength(2);
    const { target, books, rename } = await signedLinkBirth(pool, homes);
    await pool.query(
      'INSERT INTO core.consumer_checkpoint(partition_no,consumer) SELECT unnest($1::int[]),$2 ON CONFLICT DO NOTHING',
      [homes, LINKS_CONSUMER],
    );
    const relay = () => linkProjection(pool, undefined, { receivePageDependencies: true });
    const receiver = partitionOf(routeOf(target)!);
    let order: string | undefined;
    const settled = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _args, dispatch) {
          const result = await dispatch();
          if (!order && sql.includes('i.live_transaction')) {
            order = await rename();
            expect((await relay().run(receiver)).status).toBe('read');
          }
          return result;
        },
      },
      async () =>
        settleChangePage(pool, [
          {
            consumer: LINKS_CONSUMER,
            homes: books.map(({ home, position }) => ({ partition_no: home, position })),
            projection: relay().projectionPage!,
          },
        ]),
    );
    expect(order).toBeString();
    expect(settled.get(LINKS_CONSUMER)?.size ?? 0).toBe(0);
    expect(
      (await pool.query('SELECT FROM semantic.inbound_link WHERE subject_id=$1 AND present', [target])).rowCount,
    ).toBe(0);
    expect(
      (
        await pool.query(
          'SELECT FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=ANY($2) AND position=0',
          [LINKS_CONSUMER, homes],
        )
      ).rowCount,
    ).toBe(2);
    for (const home of homes) expect((await relay().run(home)).status).toBe('read');
    const copies = await pool.query(
      `SELECT l.order_key,l.target_revision,n.value::int AS members
       FROM semantic.outbound_link l JOIN semantic.outbound_link_count n USING(route,subject_id,property,filter_value)
       JOIN semantic.inbound_link i ON (i.subject_id,i.source_subject_id,i.statement_id)=
         (l.target_subject_id,l.subject_id,l.statement_id)
       WHERE l.subject_id=ANY($1) AND l.target_subject_id=$2 AND l.present AND i.present`,
      [books.map((b) => b.id), target],
    );
    expect(copies.rows).toEqual(books.map(() => ({ order_key: order, target_revision: 2, members: 1 })));
  } finally {
    await pool.end();
  }
}, 120_000);
