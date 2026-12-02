import { test } from 'bun:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { newId, routeOf } from '../../src/route/route.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

test('Book tag eligibility serializes visibility and erasure in either commit order', async () => {
  const database = await openIsolatedDatabase();
  const client = () => new pg.Client({ connectionString: database.url });
  const readers = [client(), client(), client()] as const;
  const [control, first, second] = readers;
  const transaction = crypto.randomUUID();
  const route = 160;
  const subject = (id: string, type: string, visibility: string) =>
    control.query(
      'INSERT INTO semantic.subject(route,subject_id,type,visibility,recorded_transaction_id) VALUES($1,$2,$3,$4,$5)',
      [routeOf(id), id, type, visibility, transaction],
    );
  const lanes = async () =>
    (await control.query('SELECT lane,xmin::text,revision FROM semantic.discovery_book_tag_revision ORDER BY lane'))
      .rows;
  try {
    await Promise.all(readers.map((client) => client.connect()));
    const backend = async (writer: pg.Client) => (await writer.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    const [firstPid, secondPid] = await Promise.all([backend(first), backend(second)]);
    const beforeBook = await lanes();
    await subject(newId(route), 'schema:Book', 'visible');
    assert.deepEqual(await lanes(), beforeBook);

    for (const [erasureFirst, repeatableRead] of [
      [false, false],
      [true, false],
      [false, true],
    ]) {
      const account = newId(route);
      await control.query(
        "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES($1,$2,'actor','deleted',$3)",
        [route, account, transaction],
      );
      const tag = (await control.query('SELECT semantic.personal_agent_id($1) AS id', [account])).rows[0].id as string;
      await subject(tag, 'skos:Concept', 'hidden');
      await first.query('BEGIN');
      await second.query(repeatableRead ? 'BEGIN ISOLATION LEVEL REPEATABLE READ' : 'BEGIN');
      if (repeatableRead) await second.query('SELECT revision FROM semantic.discovery_book_tag_revision WHERE lane=2');
      const reveal = (client: pg.Client) =>
        client.query(
          "UPDATE semantic.subject SET visibility='visible',security_revision=security_revision+1 WHERE (route,subject_id)=($1,$2)",
          [route, tag],
        );
      const erase = async (client: pg.Client) => {
        if (erasureFirst) await client.query('SET LOCAL session_replication_role=replica');
        await client.query('INSERT INTO access.erasure(route,account_id,version,at) VALUES($1,$2,1,now())', [
          route,
          account,
        ]);
      };
      await (erasureFirst ? erase(first) : reveal(first));
      if (erasureFirst) {
        // SET LOCAL lasts only for the erasure transaction. The other session still uses normal writers.
        assert.equal((await first.query('SHOW session_replication_role')).rows[0].session_replication_role, 'replica');
      }
      const competing = erasureFirst ? reveal(second) : erase(second);
      void competing.catch(() => {});
      let waiting = false;
      for (let attempt = 0; attempt < 150 && !waiting; attempt++) {
        waiting = (
          await control.query('SELECT $1::integer=ANY(pg_blocking_pids($2::integer)) AS waiting', [firstPid, secondPid])
        ).rows[0].waiting;
        if (!waiting) await Bun.sleep(10);
      }
      assert.ok(waiting, 'Expected the competing writer to wait on the same native lane');
      await first.query('COMMIT');
      if (repeatableRead) {
        await assert.rejects(competing, { code: '40001' });
        await second.query('ROLLBACK');
        await erase(second);
      } else {
        await competing;
        await second.query('COMMIT');
      }
      const state = (
        await control.query(
          'SELECT s.visibility,EXISTS (SELECT 1 FROM semantic.discovery_book_direct_tag t WHERE t.subject_id=s.subject_id) AS direct FROM semantic.search_subject s WHERE (s.route,s.subject_id)=($1,$2)',
          [route, tag],
        )
      ).rows[0];
      assert.deepEqual(state, { visibility: 'hidden', direct: false });
    }
  } finally {
    await Promise.allSettled([first.query('ROLLBACK'), second.query('ROLLBACK')]);
    await Promise.allSettled(readers.map((client) => client.end()));
    await database.close();
  }
}, 45_000);
