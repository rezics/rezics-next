import { expect, test } from 'bun:test';
import pg from 'pg';
import { newId } from '../../src/route/route.ts';
import {
  retainDiscoveryCopyIntent,
  settleDiscoveryBookCopyGroups,
  settleDiscoveryBookCopyIntents,
} from '../../src/search/discovery-copy-intent.ts';
import { lockDiscoveryReplacement, reserveDiscoveryReplacement } from '../../src/search/discovery-replacement.ts';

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
    const created = {
      retained: true,
      position: String(bookPosition),
      revision: '0',
      deleted: false,
      settled: false,
      bookWriteAttempt: expect.any(String),
    };
    const original = await intent(book, bookPosition);
    const retry = await intent(book, bookPosition);
    expect(original).toEqual(created);
    expect(retry).toEqual(created);
    expect(retry?.bookWriteAttempt).not.toBe(original?.bookWriteAttempt);
    await settled(book.id);
    const settledRevision = await authorityRevision();
    expect(await intent(book, bookPosition)).toEqual({
      ...created,
      retained: false,
      settled: true,
      bookWriteAttempt: null,
    });
    expect(await intent(book, bookPosition - 1n, 0n, true, true)).toEqual({
      ...created,
      retained: false,
      settled: true,
      bookWriteAttempt: null,
    });
    expect(await authorityRevision()).toBe(settledRevision);
    expect(await intent(book, bookPosition, 0n, false, true)).toEqual(created);

    const removed = { ...created, deleted: true, position: String(bookPosition + 1n), bookWriteAttempt: null };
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

test('Book copy settlement commits complete homes independently of moves and duplicate keys', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  const client = new pg.Client({ connectionString: url });
  const target = { prefix: `copy-birth-batch-${crypto.randomUUID()}-`, generation: 1 };
  const route = 0x5560;
  const keys = [route, route, route + 16, route + 32].map((routed) => ({
    route: routed,
    id: newId(routed),
    kind: 'schema:Book',
  }));
  const version = 9007199254740993n;
  const retain = (key: (typeof keys)[number]) =>
    retainDiscoveryCopyIntent(client, key, target, { position: version, revision: 0n, deleted: false, repair: false });
  const pending = async () =>
    (
      await client.query('SELECT count(*)::int AS count FROM search.discovery_copy WHERE prefix=$1 AND NOT settled', [
        target.prefix,
      ])
    ).rows[0].count;
  await client.connect();
  try {
    await client.query('BEGIN');
    const entries = [];
    for (const key of keys) {
      const intent = await retain(key);
      entries.push({ key, version, bookWriteAttempt: intent!.bookWriteAttempt });
    }
    const successor = await retain(keys[1]!);
    const [first, moved, sibling, other] = entries;
    expect(await settleDiscoveryBookCopyIntents(client, target, [first!, moved!])).toBe(false);
    expect(await pending()).toBe(4);
    expect(await settleDiscoveryBookCopyIntents(client, target, [first!, first!])).toBe(false);
    expect(await pending()).toBe(4);
    expect(await settleDiscoveryBookCopyGroups(client, target, [[first!, moved!], [sibling!], [other!]])).toEqual(
      new Set([1, 2]),
    );
    expect(await pending()).toBe(2);
    const updated = { ...moved!, bookWriteAttempt: successor!.bookWriteAttempt };
    expect(await settleDiscoveryBookCopyGroups(client, target, [[first!, updated], [first!]])).toEqual(new Set());
    expect(await pending()).toBe(2);
    expect(await settleDiscoveryBookCopyIntents(client, target, [first!, updated])).toBe(true);
    expect(await pending()).toBe(0);
  } finally {
    await client.query('ROLLBACK');
    await client.end();
  }
});

test('reserves a physically settled Discovery replacement without named coverage', async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  const client = new pg.Client({ connectionString: url });
  const prefix = `copy-reservation-${crypto.randomUUID().slice(0, 16)}-`;
  const previous = { prefix, generation: 1, uuid: 'previous-index', incarnation: crypto.randomUUID() };
  const target = { prefix, generation: 2, uuid: 'target-index', incarnation: crypto.randomUUID() };
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO search.discovery_generation(prefix,generation,index_uuid,incarnation,kinds,state)
       VALUES ($1,1,$2,$3,ARRAY[]::text[],'active'),($1,2,$4,$5,ARRAY[]::text[],'ready')`,
      [prefix, previous.uuid, previous.incarnation, target.uuid, target.incarnation],
    );
    await lockDiscoveryReplacement(client, prefix);
    const attempt = await reserveDiscoveryReplacement(client, target, previous, true, undefined);
    expect(attempt).toEqual({ pending: false, token: expect.any(String), hasCoverage: false });
    expect(await reserveDiscoveryReplacement(client, target, previous, true, undefined)).toEqual(attempt);
  } finally {
    await client.query('ROLLBACK');
    await client.end();
  }
});
