import { afterAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import { nativeQueryValues, nativeSourceQuery } from '../../src/database/native-source-query.ts';
import apply from '../../src/library/ordered-collection-apply.sql';
import createEpisode from '../../src/library/ordered-collection-create.sql';
import header from '../../src/library/ordered-collection-header.sql';
import acquire from '../../src/library/ordered-collection-lease.sql';
import seek from '../../src/library/ordered-collection-seek.sql';
import validate from '../../src/library/ordered-collection-validate.sql';
import { newId } from '../../src/route/route.ts';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(() => pool.end());

// Exercise the SQL boundary, including the actual bytea array codec and ordered index key width.
test('ordered Members seal across batches, release a coverage-only lease and seek through a cross-home tie', async () => {
  const tx = await pool.connect();
  try {
    await tx.query('BEGIN');
    const route = 42;
    const key = { route, owner_account_id: newId(route), collection_id: newId(route), episode_id: newId(route) };
    const lease = newId(route);
    const at = '8000-01-01T00:00:00Z';
    const until = '8000-01-01T00:00:05Z';
    const digest = Buffer.alloc(32);
    await tx.query(
      createEpisode.sql,
      nativeQueryValues(createEpisode, {
        ...key,
        lease,
        until,
        at,
        basis: 'order',
        digest,
        source: 'source',
        observation: 'cut',
        incarnation: 'i',
        generation: '1',
      }),
    );
    const terminals = Array.from({ length: 101 }, (_, i) => newId(1024 + 16 * i)).sort();
    const batch = (subjects: string[]) => ({
      subjects,
      originals: subjects.map(() => newId(4096)),
      occurrences: subjects.map(() => newId(route)),
      keys: subjects.map(() => Buffer.alloc(1546, 255)),
    });
    const first = {
      ...key,
      lease,
      version: '0',
      after: null,
      next: '100',
      watermark: 'A',
      reader: 'pit',
      ...batch(terminals.slice(1).reverse()),
    };
    expect((await tx.query(apply.sql, nativeQueryValues(apply, first))).rowCount).toBe(1);
    const boundary = { ...key, count: 101, limit: 100, version: '2', after: null, at };
    const partial = { ...boundary, count: 100, version: '1' };
    expect((await tx.query(seek.sql, nativeQueryValues(seek, partial))).rows).toHaveLength(0);
    const later = { ...key, version: '1', until, lease: newId(route) };
    expect((await tx.query(acquire.sql, nativeQueryValues(acquire, later))).rowCount).toBe(1);
    const proof = { ...key, version: '1', previous: 'A', watermark: 'B', lease: later.lease };
    expect((await tx.query(validate.sql, nativeQueryValues(validate, proof))).rowCount).toBe(1);
    const resumed = await nativeSourceQuery(tx, header, { ...key, digest, at });
    expect([
      resumed?.version,
      resumed?.checkpoint,
      resumed?.count,
      resumed?.reader,
      resumed?.watermark,
      resumed?.lease,
    ]).toEqual(['1', '100', 100, 'pit', 'B', null]);
    const last = {
      ...key,
      version: '1',
      lease: later.lease,
      after: '100',
      next: null,
      reader: null,
      watermark: 'C',
      ...batch([terminals[0]!]),
    };
    expect((await tx.query(apply.sql, nativeQueryValues(apply, last))).rowCount).toBe(0);
    const nextLease = newId(route);
    expect((await tx.query(acquire.sql, nativeQueryValues(acquire, { ...later, lease: nextLease }))).rowCount).toBe(1);
    expect((await tx.query(apply.sql, nativeQueryValues(apply, { ...last, lease: nextLease }))).rowCount).toBe(1);

    const page = await tx.query<{ terminal: string }>(seek.sql, nativeQueryValues(seek, boundary));
    expect(page.rows.map((row) => row.terminal)).toEqual(terminals.slice(0, 100));
    const final = await tx.query<{ terminal: string }>(
      seek.sql,
      nativeQueryValues(seek, { ...boundary, after: page.rows[99]!.terminal }),
    );
    expect(final.rows.map((row) => row.terminal)).toEqual(terminals.slice(100));
    const missing = await tx.query(seek.sql, nativeQueryValues(seek, { ...boundary, after: newId(5100) }));
    expect(missing.rows).toHaveLength(0);
  } finally {
    await tx.query('ROLLBACK');
    tx.release();
  }
});
