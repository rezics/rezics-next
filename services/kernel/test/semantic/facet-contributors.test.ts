import { expect, test } from 'bun:test';
import { Pool } from 'pg';
import { newId } from '../../src/route/route.ts';
import { readFacetContributors } from '../../src/semantic/facet-contributors.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

test('a facet reads each selected original once and detects a creation behind the cursor only on commit', async () => {
  const db = await openIsolatedDatabase();
  const pool = new Pool({ connectionString: db.url });
  const early = { route: 4, subject: newId(4) };
  const first = { route: 1024, subject: newId(1024) };
  const last = { route: 65535, subject: newId(65535) };
  const read = (after: typeof first | null = null) => readFacetContributors(pool, 'schema:genre', after, 1);
  try {
    for (const { route, subject } of [early, first, last]) {
      await pool.query(
        `WITH original AS (
           INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id)
           VALUES($1,$2,'schema:Book',$2) RETURNING current_release
         ) INSERT INTO semantic.revision(route,subject_id,revision,kind,release,recorded_transaction_id)
           SELECT $1,$2,1,'create',current_release,$2 FROM original`,
        [route, subject],
      );
    }
    const insert = `INSERT INTO semantic.search_selected
      (route,subject_id,slot_id,candidate_id,property,rank,ordinal,body,release,revision,relation,compact,active,log_seq)
      SELECT route,subject_id,gen_random_uuid(),gen_random_uuid(),$3,'normal',1,'{}',current_release,1,true,true,true,1
      FROM semantic.subject WHERE (route,subject_id)=($1,$2)`;
    for (const { route, subject } of [first, first, last]) {
      await pool.query(insert, [route, subject, 'schema:genre']);
    }
    const page = await read();
    expect(page?.subjects).toEqual([first]);
    const generation = page!.generation;
    const writer = await pool.connect();
    try {
      await writer.query('BEGIN');
      await writer.query(insert, [early.route, early.subject, 'schema:genre']);
      expect(await read(first)).toEqual({ subjects: [last], complete: false, generation });
      await writer.query('COMMIT');
    } finally {
      writer.release();
    }
    const end = await read(last);
    expect(end).toMatchObject({ subjects: [], complete: true });
    expect(end!.generation).not.toBe(generation);
    expect((await read())?.subjects).toEqual([early]);
    await pool.query("UPDATE semantic.search_selected SET property='schema:keywords' WHERE route=$1", [early.route]);
    const moved = await read();
    expect(moved?.subjects).toEqual([first]);
    expect(moved!.generation).not.toBe(end!.generation);
    await pool.query('UPDATE semantic.search_selection_state SET ready=false WHERE route=$1', [last.route]);
    expect(await read(last)).toBeUndefined();
  } finally {
    await pool.end();
    await db.close();
  }
});
