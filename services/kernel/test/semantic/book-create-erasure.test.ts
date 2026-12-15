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

const sourceLabels = { en: 'Signed local copy', ja: '署名', fr: 'Exemplaire' };
test.each([
  { facts: 2, labels: { en: sourceLabels.en }, extra: 0 },
  { facts: 4, labels: sourceLabels, extra: 4 },
  { facts: 6, labels: { ...sourceLabels, de: 'Exemplar', es: 'Copia' }, extra: 12 },
  {
    facts: 9,
    labels: { ...sourceLabels, de: 'Exemplar', es: 'Copia', it: 'Edizione', ko: '사본', zh: '副本' },
    extra: 24,
  },
])(
  'a signed holder with $facts facts survives erasure and interrupted expansion before inverse delivery',
  async ({ facts, labels, extra }) => {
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
      const { target, books } = await signedLinkBirth(pool, [home], actor.accountId, labels);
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
      expect(before.filter((r) => r.store === 'fact' && r.role === 'operator')).toHaveLength(facts);
      expect(before.filter((r) => r.store === 'fact' && r.role === 'actor')).toHaveLength(facts);
      expect(before.filter((r) => r.store === 'write_basis')).toHaveLength(1);
      expect(before.filter((r) => r.store === 'outbound_link')).toHaveLength(0);
      expect(before).toHaveLength(11 + 4 * facts);
      // The role packet and the Source membership have different limits.
      // Every actual member address needs both roles in either representation.
      const members = (
        await pool.query<{ key: string; inline: boolean }>(
          `SELECT m.erasure_key::text AS key, false AS inline FROM semantic.record_source_set_member m
           WHERE (m.partition_no,m.transaction_id)=($1,$2)
           UNION ALL
           SELECT m.erasure_key::text, true FROM semantic.record_source_set s
             CROSS JOIN LATERAL unnest(s.initial_sources) m
           WHERE (s.partition_no,s.transaction_id)=($1,$2)
           ORDER BY 1`,
          [home, original],
        )
      ).rows;
      expect(members).toHaveLength(facts);
      expect(members.filter((m) => m.inline)).toHaveLength(facts <= 6 ? facts : 0);
      for (const role of ['actor', 'operator']) {
        const actual = before.filter((r) => r.store === 'record_source_set_member' && r.role === role);
        expect(actual.map((r) => r.record_key)).toEqual(members.map((m) => m.key));
      }
      expect(await expandedRoles()).toEqual([]);
      if (extra) {
        // A small byte image can exceed the key ceiling. A legal key count
        // can exceed the byte ceiling. Neither may become one sweep command.
        const budget = await pool.query(
          `SELECT EXISTS (SELECT FROM semantic.original_expansion_cost(o,o)) AS all_roles,
              EXISTS (SELECT FROM semantic.original_expansion_cost(o,jsonb_populate_record(o,
                jsonb_build_object('continuation',NULL,'images',
                  jsonb_set(to_jsonb(o.images),'{0,release}',to_jsonb(repeat('x',16384))))))) AS oversized
           FROM semantic.erasure_original o WHERE (o.partition_no,o.account_id,o.transaction_id)=($1,$2,$3)`,
          keys,
        );
        expect(budget.rows).toEqual([{ all_roles: false, oversized: false }]);
        // No caller can forge progress or discard the remaining original.
        for (const change of [
          'continuation=NULL',
          'continuation=NULL,identity_epoch=identity_epoch+1',
          'images=images[1:11]',
        ]) {
          await expect(
            pool.query(
              `UPDATE semantic.erasure_original SET ${change}
          WHERE (partition_no,account_id,transaction_id)=($1,$2,$3)`,
              keys,
            ),
          ).rejects.toMatchObject({ code: '23514' });
        }
        await expect(
          pool.query(
            `DELETE FROM semantic.erasure_original WHERE
        (partition_no,account_id,transaction_id)=($1,$2,$3)`,
            keys,
          ),
        ).rejects.toMatchObject({ code: '23514' });
      }
      expect((await replay()).body.subject.id).toBe(id);
      await f.tombstone(actor);
      expect((await replay()).response.status).toBe(401);
      await beginSemanticErasure(pool, actor.accountId);
      const advance = () => stepSemanticErasure(pool, actor.accountId, 'workflow');
      for (let step = 0; step < 100 && (await readSemanticErasure(pool, actor.accountId))!.partition < home; step++)
        await advance();
      expect((await readSemanticErasure(pool, actor.accountId))!.partition).toBe(home);
      const interrupted = new Error('Lose the local expansion before commit');
      const fail = () =>
        expect(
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
      await fail();
      expect(await originalRoles()).toEqual(before);
      expect(await expandedRoles()).toEqual([]);
      if (extra) {
        // Even with every continuation role installed, the same update
        // cannot change the identity evidence of a surviving primary.
        await pool.query(`CREATE FUNCTION public.change_primary_epoch() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN NEW.identity_epoch:=OLD.identity_epoch+1; RETURN NEW; END $$;
          CREATE TRIGGER change_primary_epoch BEFORE UPDATE OF continuation ON semantic.erasure_original
            FOR EACH ROW EXECUTE FUNCTION public.change_primary_epoch()`);
        try {
          await expect(advance()).rejects.toMatchObject({ code: '23514' });
        } finally {
          await pool.query(`DROP TRIGGER change_primary_epoch ON semantic.erasure_original;
            DROP FUNCTION public.change_primary_epoch()`);
        }
        expect(await originalRoles()).toEqual(before);
        expect(await expandedRoles()).toEqual([]);
        const promoted = await advance();
        expect(promoted).toMatchObject({ changed: true, localComplete: false, rawKeys: 4 * extra + 4 });
        expect(promoted.bytes).toBeGreaterThan(0);
        expect(promoted.bytes).toBeLessThanOrEqual(65536);
        const primary = await originalRoles();
        const partial = await expandedRoles();
        expect(primary).toHaveLength(23);
        expect(partial).toHaveLength(extra);
        expect(primary).toContainEqual(expect.objectContaining({ store: 'write_basis', role: 'actor' }));
        expect([...primary, ...partial]).toEqual(expect.arrayContaining(before));
        expect((await readSemanticErasure(pool, actor.accountId))!.partition).toBe(home);
        await expect(
          pool.query(
            `INSERT INTO semantic.erasure_source_seal(partition_no,account_id,version,at)
          VALUES($1,$2,1,statement_timestamp())`,
            [home, actor.accountId],
          ),
        ).rejects.toMatchObject({ code: '23514' });
        await fail();
        expect(await originalRoles()).toEqual(primary);
        expect(await expandedRoles()).toEqual(partial);
      }
      // A new command rediscovers the remainder without a caller-supplied cursor.
      const completed = await stepSemanticErasure(f.db.pool, actor.accountId, 'workflow');
      expect(completed).toMatchObject({
        changed: true,
        localComplete: false,
        rawKeys: 4 * (before.length - extra) + 4,
      });
      expect(completed.bytes).toBeGreaterThan(0);
      expect(completed.bytes).toBeLessThanOrEqual(65536);
      expect(await originalRoles()).toEqual([]);
      expect(await expandedRoles()).toEqual(before);
      expect(
        (
          await pool.query(
            `SELECT store,role,record_key::text FROM semantic.erasure_source_record
      WHERE (partition_no,account_id,source_transaction_id)=($1,$2,$3) AND native_present ORDER BY 1,2,3`,
            keys,
          )
        ).rows,
      ).toEqual(before);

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
      for (let step = 0; step < 64 && (await factsDone()) !== 2 * facts; step++) await advance();
      expect(await factsDone()).toBe(2 * facts);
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
  },
  120_000,
);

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
