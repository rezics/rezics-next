import { expect, test } from 'bun:test';
import { Pool } from 'pg';
import { expireUploadPage } from '../src/objects.ts';

const databaseUrl = process.env.VAULT_TEST_DATABASE_URL;

test.skipIf(!databaseUrl)('expiry resumes at the remaining parts and leaves refreshed and committed uploads intact', async () => {
  // Keep the cascading child key, and isolate the queue on a single temporary connection.
  const pool = new Pool({ connectionString: databaseUrl!, max: 1, options: '-c search_path=pg_temp' });
  const remaining = async () =>
    (await pool.query(`SELECT id, count(position)::int AS parts
      FROM vault_objects LEFT JOIN vault_chunks ON object_id=id GROUP BY id ORDER BY id`)).rows;
  try {
    await pool.query(`
      CREATE TEMP TABLE vaults (id integer PRIMARY KEY);
      CREATE TEMP TABLE vault_objects (id bigint PRIMARY KEY, vault integer REFERENCES vaults, touched timestamptz);
      CREATE TEMP TABLE vault_chunks (
        object_id bigint REFERENCES vault_objects ON DELETE CASCADE, position bigint, PRIMARY KEY (object_id, position)
      );
      INSERT INTO vaults VALUES (1);
      INSERT INTO vault_objects VALUES
        (1,1,now()-interval '10 days'), (2,1,now()-interval '9 days'),
        (3,1,now()-interval '8 days'), (4,1,NULL);
      INSERT INTO vault_chunks SELECT 1,n FROM generate_series(0,64) n;
      INSERT INTO vault_chunks VALUES (2,0),(3,0),(4,0);
    `);
    const cutoff = await expireUploadPage(pool);
    expect(cutoff).toBeDefined();
    expect(await remaining()).toEqual([
      { id: '1', parts: 33 },
      { id: '2', parts: 1 },
      { id: '3', parts: 1 },
      { id: '4', parts: 1 },
    ]);
    await pool.query('UPDATE vault_objects SET touched=now() WHERE id=2');
    await pool.query('UPDATE vault_objects SET touched=NULL WHERE id=3');
    expect(await expireUploadPage(pool, cutoff)).toBe(cutoff);
    expect((await remaining())[0]).toEqual({ id: '1', parts: 1 });
    // A new process starts without the prior cutoff or any in-memory cursor.
    expect(await expireUploadPage(pool)).toBeDefined();
    expect(await expireUploadPage(pool)).toBeUndefined();
    expect(await remaining()).toEqual([
      { id: '2', parts: 1 },
      { id: '3', parts: 1 },
      { id: '4', parts: 1 },
    ]);
  } finally {
    await pool.end();
  }
});
