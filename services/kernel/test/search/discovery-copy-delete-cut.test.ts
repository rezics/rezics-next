import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { createPool, withConnection } from '../../src/database/pool.ts';
import { newId } from '../../src/route/route.ts';
import { discoveryIndexName } from '../../src/search/indices.ts';

test('copy removal charges each lane once and invalidates only lanes that lost Books', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the check database');
  const pool = createPool(url, { max: 1 });
  const prefix = `retire-${crypto.randomUUID().slice(0, 8)}-`;
  const first = discoveryIndexName(prefix, 1);
  const second = discoveryIndexName(prefix, 2);
  try {
    await withConnection(pool, async (db) => {
      const clocks = async () =>
        (await db.query(
          `SELECT physical_target, lane, revision::text, book_rank_tip::text AS tip,
                  book_rank_floor::text AS floor, book_rank_history::text AS history
           FROM search.public_filter_repair_authority WHERE physical_target IN ($1,$2)
           ORDER BY physical_target,lane`,
          [first, second],
        )).rows;
      const writes = async () =>
        (await db.query<{ n: number }>(
          `SELECT (n_tup_ins+n_tup_upd)::int AS n FROM pg_stat_xact_user_tables
           WHERE relid='search.public_filter_repair_authority'::regclass`,
        )).rows[0]!.n;
      const remove = async () =>
        (await db.query<{ n: number }>(
          `WITH removed AS (
             DELETE FROM search.discovery_copy WHERE prefix=$1 AND (generation,route)<>(1,16)
             RETURNING 1
           ) SELECT count(*)::int AS n FROM removed`,
          [prefix],
        )).rows[0]!.n;

      await db.query('BEGIN');
      try {
        // One pending Book, a settled withdrawal in another home of the same lane, and a retained Book.
        await db.query(
          `INSERT INTO search.discovery_copy(prefix,generation,route,source_id,kind,settled,deleted)
           VALUES ($1,1,0,$2,'schema:Book',false,false), ($1,1,64,$3,'schema:Book',true,true),
                  ($1,1,16,$4,'schema:Book',false,false)`,
          [prefix, newId(0), newId(64), newId(16)],
        );
        // Make general revisions strictly greater than both rank tips before deletion.
        await db.query(
          `INSERT INTO search.discovery_copy(prefix,generation,route,source_id,kind,settled)
           VALUES ($1,1,128,$2,'schema:Person',true), ($1,1,80,$3,'schema:Person',true),
                  ($1,2,0,$4,'schema:Book',true), ($1,2,16,$5,'account',true)`,
          [prefix, newId(128), newId(80), newId(0), newId(16)],
        );
        // Exercise both insert branches in this rollback-only fixture.
        await db.query('DELETE FROM search.public_filter_repair_authority WHERE physical_target=$1', [second]);
        const [mixed, other] = await clocks();
        assert.equal(mixed.revision, '3');
        assert.equal(mixed.tip, '2');
        assert.notEqual(mixed.history, '{}');
        assert.equal(other.tip, '1');
        // An unwritable later lane rolls back the earlier lane and the locator set together.
        await db.query('SAVEPOINT prior_page');
        await db.query(
          'UPDATE search.public_filter_repair_authority SET revision=9223372036854775807 WHERE physical_target=$1 AND lane=1',
          [first],
        );
        await db.query('SAVEPOINT before_delete');
        await assert.rejects(remove(), { code: '22003' });
        await db.query('ROLLBACK TO before_delete');
        assert.deepEqual((await clocks())[0], mixed);
        const kept = await db.query('SELECT count(*)::int AS n FROM search.discovery_copy WHERE prefix=$1', [prefix]);
        assert.equal(kept.rows[0].n, 7);
        await db.query('ROLLBACK TO prior_page');

        const before = await writes();
        assert.equal(await remove(), 6);
        assert.equal((await writes()) - before, 4);
        const after = await clocks();
        assert.deepEqual(after, [
          { ...mixed, revision: '6', tip: '6', floor: '6' },
          { ...other, revision: '3', tip: '1', floor: '0' },
          { physical_target: second, lane: 0, revision: '1', tip: '1', floor: '1', history: '{}' },
          { physical_target: second, lane: 1, revision: '1', tip: '0', floor: '0', history: '{}' },
        ]);
        assert.equal(await remove(), 0);
        assert.equal((await writes()) - before, 4);
        assert.deepEqual(await clocks(), after);

        // Account-only deletion preserves a nonzero floor. The next Book links across the revision gap.
        await db.query(
          "INSERT INTO search.discovery_copy(prefix,generation,route,source_id,kind) VALUES ($1,1,0,$2,'account')",
          [prefix, newId(0)],
        );
        await db.query("DELETE FROM search.discovery_copy WHERE prefix=$1 AND kind='account'", [prefix]);
        assert.deepEqual((await clocks())[0], { ...after[0], revision: '8' });
        await db.query(
          "INSERT INTO search.discovery_copy(prefix,generation,route,source_id,kind) VALUES ($1,1,0,$2,'schema:Book')",
          [prefix, newId(0)],
        );
        const next = await db.query(
          `SELECT (book_rank_history[1]).previous_tip::text AS previous, (book_rank_history[1]).tip::text AS tip,
                  book_rank_floor::text AS floor
           FROM search.public_filter_repair_authority WHERE physical_target=$1 AND lane=0`,
          [first],
        );
        assert.deepEqual(next.rows, [{ previous: '6', tip: '9', floor: '6' }]);
      } finally {
        await db.query('ROLLBACK');
      }
    });
  } finally {
    await pool.end();
  }
});

test('a blocked removal leaves no partial progress and retry includes the competing change', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the check database');
  const parent = createPool(url, { max: 1 });
  const competitor = createPool(url, { max: 1 });
  const prefix = `retire-${crypto.randomUUID().slice(0, 8)}-`;
  const index = discoveryIndexName(prefix, 1);
  try {
    await withConnection(parent, async (client) => {
      const read = async () =>
        (await client.query(
          `SELECT lane, revision::text, book_rank_tip::text AS tip, book_rank_floor::text AS floor
           FROM search.public_filter_repair_authority WHERE physical_target=$1 ORDER BY lane`,
          [index],
        )).rows;
      const remove = () => client.query('DELETE FROM search.discovery_copy WHERE prefix=$1', [prefix]);
      await client.query(
        `INSERT INTO search.discovery_copy(prefix,generation,route,source_id,kind,settled)
         VALUES ($1,1,0,$2,'schema:Book',true), ($1,1,16,$3,'schema:Book',true)`,
        [prefix, newId(0), newId(16)],
      );
      const before = await read();
      await withConnection(competitor, async (other) => {
        await other.query('BEGIN');
        try {
          await other.query('SELECT search.advance_public_filter_repair_authority($1,1)', [index]);
          await client.query('BEGIN');
          try {
            await client.query("SET LOCAL lock_timeout='100ms'");
            await assert.rejects(remove(), { code: '55P03' });
          } finally {
            await client.query('ROLLBACK');
          }
          assert.deepEqual(await read(), before);
          await other.query('COMMIT');
        } catch (error) {
          await other.query('ROLLBACK');
          throw error;
        }
      });
      assert.equal((await remove()).rowCount, 2);
      assert.deepEqual(await read(), [
        { lane: 0, revision: '2', tip: '2', floor: '2' },
        { lane: 1, revision: '3', tip: '3', floor: '3' },
      ]);
      assert.equal((await remove()).rowCount, 0);
    });
  } finally {
    await Promise.all([parent.end(), competitor.end()]);
  }
});
