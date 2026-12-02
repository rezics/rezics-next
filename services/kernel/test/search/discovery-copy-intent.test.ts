import { expect, test } from 'bun:test';
import pg from 'pg';
import { newId } from '../../src/route/route.ts';
import { retainDiscoveryCopyIntent } from '../../src/search/discovery-copy-intent.ts';

test('retains the native Discovery intent and returns the original high water on refusal', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  const client = await pool.connect();
  const target = { prefix: `copy-intent-${crypto.randomUUID()}-`, generation: 1 };
  const route = 0x5560;
  const book = { route, id: newId(route), kind: 'schema:Book' };
  const account = { route, id: newId(route), kind: 'account' };
  const bookPosition = 9007199254740993n;
  const intent = (key: typeof book, position: bigint, revision = 0n, deleted = false, repair = false) =>
    retainDiscoveryCopyIntent(client, key, target, { position, revision, deleted, repair });
  const settled = (id: string) =>
    client.query('UPDATE search.discovery_copy SET settled=true WHERE source_id=$1 AND prefix=$2', [id, target.prefix]);
  const authorityRevision = async () =>
    (
      await client.query<{ revision: string }>(
        `SELECT revision::text FROM search.public_filter_repair_authority
         WHERE physical_target=$1 AND lane=$2`,
        [target.prefix + 'discovery-g' + target.generation, (route >> 4) % 4],
      )
    ).rows[0]!.revision;
  try {
    await client.query('BEGIN');
    const created = { retained: true, position: String(bookPosition), revision: '0', deleted: false, settled: false };
    expect(await intent(book, bookPosition)).toEqual(created);
    expect(await intent(book, bookPosition)).toEqual(created); // An unsettled dispatch can be retried.
    await settled(book.id);
    const settledRevision = await authorityRevision();
    expect(await intent(book, bookPosition)).toEqual({ ...created, retained: false, settled: true });
    expect(await intent(book, bookPosition - 1n, 0n, true, true)).toEqual({
      ...created,
      retained: false,
      settled: true,
    });
    expect(await authorityRevision()).toBe(settledRevision);
    expect(await intent(book, bookPosition, 0n, false, true)).toEqual(created);

    const removed = { ...created, deleted: true, position: String(bookPosition + 1n) };
    expect(await intent(book, bookPosition + 1n, 0n, true)).toEqual(removed);
    expect(await intent(book, bookPosition + 1n, 0n, false, true)).toEqual({ ...removed, retained: false });
    expect(await intent(book, bookPosition + 2n)).toEqual({ ...created, position: String(bookPosition + 2n) });

    expect(await intent(account, 11n, 7n)).toMatchObject({ retained: true, position: '11', revision: '7' });
    expect(await intent(account, 12n, 6n)).toMatchObject({ retained: false, position: '11', revision: '7' });
    expect(await intent(account, 12n, 0n, true)).toMatchObject({ retained: true, position: '12', revision: '7' });
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await pool.end();
  }
});
