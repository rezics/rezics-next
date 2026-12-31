import { expect, test } from 'bun:test';
import { Pool } from 'pg';
import claim from '../../src/library/canonical-source-job-claim.sql';
import finish from '../../src/library/canonical-source-job-finish.sql';
import request from '../../src/library/canonical-source-job-request.sql';
import { newId } from '../../src/route/route.ts';

test('a Source wake survives an active lease, expiry, a stale completion and a late retry after removal', async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  const key = { route: 0xfffe, account_id: newId(0xfffe), collection_id: newId(0xfff1) };
  const row = async () =>
    (
      await client.query(
        `SELECT pending,attempt,failures FROM library.canonical_source_job
     WHERE (route,account_id,collection_id)=($1,$2,$3)`,
        [key.route, key.account_id, key.collection_id],
      )
    ).rows;
  const take = async () => {
    await client.query(
      "UPDATE library.canonical_source_job SET due_at='-infinity' WHERE (route,account_id,collection_id)=($1,$2,$3)",
      [key.route, key.account_id, key.collection_id],
    );
    const job = await claim.run(client, {});
    expect(job).toMatchObject(key);
    if (!job?.attempt) throw new Error('Missing native Source attempt');
    return job.attempt;
  };
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await request.run(client, key);
    await request.run(client, key);
    const first = await take();
    await request.run(client, key);
    expect(await row()).toEqual([{ pending: true, attempt: first, failures: 0 }]);
    await finish.run(client, { ...key, attempt: first, failures: 0, delay_seconds: 0 });
    expect(await row()).toEqual([{ pending: true, attempt: null, failures: 0 }]);

    const expired = await take();
    const replacement = await take();
    expect(replacement).not.toBe(expired);
    await finish.run(client, { ...key, attempt: expired, failures: 0, delay_seconds: 0 });
    expect(await row()).toEqual([{ pending: false, attempt: replacement, failures: 0 }]);
    await finish.run(client, { ...key, attempt: replacement, failures: 1, delay_seconds: 1 });
    expect(await row()).toEqual([{ pending: true, attempt: null, failures: 1 }]);

    const final = await take();
    await finish.run(client, { ...key, attempt: final, failures: 0, delay_seconds: 0 });
    expect(await row()).toEqual([]);
    await finish.run(client, { ...key, attempt: final, failures: 1, delay_seconds: 1 });
    expect(await row()).toEqual([]);
  } finally {
    try {
      await client.query('ROLLBACK');
    } finally {
      client.release();
      await pool.end();
    }
  }
});
