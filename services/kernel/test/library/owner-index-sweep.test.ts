import { expect, test } from 'bun:test';
import { Pool } from 'pg';
import { systemClock } from '../../src/clock.ts';
import claim from '../../src/library/owner-index-claim.sql';
import finish from '../../src/library/owner-index-finish.sql';
import lock from '../../src/library/owner-index-lock.sql';
import { advanceOwnerIndex } from '../../src/library/owner-index-work.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { createCollectionRulesFixture } from './support/collection-rules-fixture.ts';

test('native owner claims cross sparse homes and tied due times, and an expired attempt cannot settle its replacement', async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    const accounts = [newId(0x0100), ...[newId(0xfff0), newId(0xfff0)].sort()];
    for (const account of accounts)
      await client.query(
        `INSERT INTO library.fact_source_head(route,account_id,generation,owner_index_due_at)
         VALUES($1,$2,1,'-infinity')`,
        [routeOf(account), account],
      );
    const first = await claim.run(client, {});
    expect(first?.account_id).toBe(accounts[0]!);
    if (!first?.attempt) throw new Error('Missing first owner claim');
    const expired = { route: first.route, account_id: first.account_id, attempt: first.attempt };
    for (const account of accounts.slice(1)) expect((await claim.run(client, {}))?.account_id).toBe(account);

    await client.query(
      "UPDATE library.fact_source_head SET owner_index_due_at='-infinity' WHERE route=$1 AND account_id=$2",
      [expired.route, expired.account_id],
    );
    const replacement = await claim.run(client, {});
    expect(replacement?.account_id).toBe(expired.account_id);
    if (!replacement?.attempt) throw new Error('Missing replacement owner claim');
    expect(replacement.attempt).not.toBe(expired.attempt);
    expect(await lock.run(client, expired)).toBeNull();
    await finish.run(client, { ...expired, stalled: false });
    expect(await lock.run(client, { ...expired, attempt: replacement.attempt })).toMatchObject({
      route: expired.route,
    });
  } finally {
    try {
      await client.query('ROLLBACK');
    } finally {
      client.release();
      await pool.end();
    }
  }
});

test('a failed native owner page resumes its frontier, settles pins and chronology without SDK work, then wakes on a fact write', async () => {
  const f = await createCollectionRulesFixture();
  try {
    const { admin, pool } = f.database;
    const context = { pool, client: f.sourceWorkClient, clock: systemClock };
    const account = f.runtime.identity.ordinary.accountId;
    const key = [routeOf(account), account];
    const head = async () =>
      (
        await admin.query(
          `SELECT h.generation::text AS generation, w.generation::text AS writer,
              h.owner_index_due_at IS NOT NULL AS pending,
              mod(extract(epoch FROM h.owner_index_due_at),600)=0 AS scheduled,
              h.owner_index_attempt IS NOT NULL AS leased, h.owner_index_failures AS failures,
              c.phase, c.chronology_ready AS chronology,
              EXISTS (SELECT 1 FROM library.canonical_source_job j
                WHERE (j.route,j.account_id,j.collection_id)=(h.route,h.account_id,c.everything_id)) AS requested,
              EXISTS (SELECT 1 FROM library.owner_index_pin p WHERE p.route=h.route AND p.account_id=h.account_id
                AND p.meaning_ready AND p.continue_roles IS NOT NULL) AS metadata
       FROM library.fact_source_head h
       JOIN library.native_source_fence w ON (w.route,w.kind,w.owner_id)=(h.route,'account',h.account_id)
       LEFT JOIN library.owner_index_control c ON (c.route,c.account_id)=(h.route,h.account_id)
       WHERE h.route=$1 AND h.account_id=$2`,
          key,
        )
      ).rows[0]!;
    const expire = () =>
      admin.query(
        `UPDATE library.fact_source_head SET owner_index_due_at='-infinity'
       WHERE route=$1 AND account_id=$2 AND owner_index_due_at IS NOT NULL`,
        key,
      );
    const workflows = async () =>
      (await admin.query('SELECT workflow_uuid FROM dbos.workflow_status ORDER BY workflow_uuid')).rows;
    await f.entry(await f.subject('First owner page'));
    const initial = await head();
    expect(initial).toMatchObject({ pending: true, scheduled: true, leased: false, phase: null, metadata: false });
    const before = await workflows();
    await expire();
    expect(await advanceOwnerIndex(context)).toBe(true);
    expect(await head()).toMatchObject({ pending: true, leased: false, phase: 'session' });

    await admin.query(`
      CREATE FUNCTION library.interrupt_owner_index_fixture() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'owner page interrupted' USING ERRCODE='57014'; END $$;
      CREATE TRIGGER interrupt_owner_index_fixture BEFORE UPDATE OF phase ON library.owner_index_control
      FOR EACH ROW EXECUTE FUNCTION library.interrupt_owner_index_fixture()
    `);
    try {
      await expect(advanceOwnerIndex(context)).rejects.toMatchObject({ reason: 'deadline' });
    } finally {
      await admin.query('DROP TRIGGER interrupt_owner_index_fixture ON library.owner_index_control');
      await admin.query('DROP FUNCTION library.interrupt_owner_index_fixture()');
    }
    expect(await head()).toMatchObject({ pending: true, leased: false, failures: 1, phase: 'session' });
    await expire();
    for (let turn = 0; turn < 10 && (await head()).pending; turn++) expect(await advanceOwnerIndex(context)).toBe(true);
    expect(await head()).toMatchObject({
      generation: initial.generation,
      writer: initial.writer,
      pending: false,
      leased: false,
      failures: 0,
      phase: 'ready',
      chronology: true,
      metadata: true,
      requested: true,
    });
    expect(await workflows()).toEqual(before);

    await f.entry(await f.subject('Wake the idle owner'));
    const changed = await head();
    expect(changed).toMatchObject({ pending: true, scheduled: true, leased: false });
    expect(changed.generation).not.toBe(initial.generation);
    expect(changed.writer).not.toBe(initial.writer);
  } finally {
    await f.close();
  }
}, 120_000);
