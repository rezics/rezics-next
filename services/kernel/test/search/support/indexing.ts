import pg from 'pg';
import { createPool } from '../../../src/database/pool.ts';
import { subjectGenerations, subjectIndexName } from '../../../src/search/indices.ts';
import { createOpenSearch } from '../../../src/search/opensearch.ts';
import { subjectPartition, type IndexedSubject } from '../../../src/search/source.ts';

export const emptyListing = {
  async read() {
    return new Map<string, number>();
  },
};

// Every test uses its own partitions. Its envelopes reach the other tests' consumers, whose sources do not know them.
export const book = (partition: number, n: number): IndexedSubject => ({
  id: `018f0000-0000-7000-8000-${(partition * 16).toString(16).padStart(4, '0')}${String(n).padStart(8, '0')}`,
  type: 'schema:Book',
  visibility: 'visible',
  redirect: null,
  securityRevision: 1,
  labels: [{ language: 'en', value: `Book ${n}` }],
  aliases: [],
  descriptions: [],
  statements: [],
});

export async function eventually(check: () => Promise<boolean>, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('condition not reached in time');
    await Bun.sleep(50);
  }
}

export function createGenerationFixture() {
  const databaseUrl = process.env.DATABASE_URL;
  const searchUrl = process.env.OPENSEARCH_URL;
  if (!databaseUrl || !searchUrl)
    throw new Error('DATABASE_URL and OPENSEARCH_URL must name the check database and node');
  const pool = createPool(databaseUrl);
  const search = createOpenSearch(searchUrl);
  const prefixes: string[] = [];
  function freshPrefix(label = 'test') {
    const prefix = `${label}-${crypto.randomUUID().slice(0, 8)}-`;
    prefixes.push(prefix);
    return prefix;
  }
  async function close() {
    try {
      for (const prefix of prefixes) {
        const { generations } = await subjectGenerations(search, prefix);
        for (const generation of generations)
          await search.request('DELETE', `/${subjectIndexName(prefix, generation)}`);
      }
    } finally {
      await pool.end();
    }
  }
  return { databaseUrl, pool, search, freshPrefix, close };
}

export function createIndexingFixture() {
  const fixture = createGenerationFixture();
  const admin = new pg.Pool({ connectionString: fixture.databaseUrl, max: 2 });
  const { search } = fixture;
  /** Appends one envelope naming `subject`, allowing a foreign partition for rejection tests. */
  async function append(subject: string, partition = subjectPartition(subject)): Promise<bigint> {
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<{ epoch: number; position: string }>(
        'UPDATE core.partition SET position = position + 1 WHERE partition_no = $1 RETURNING epoch, position::text',
        [partition],
      );
      await client.query(
        `INSERT INTO core.outbox (partition_no, position, event_seq, event_count, epoch, id, type, subject, data)
       VALUES ($1, $2, 0, 1, $3, $4, 'com.rezics.subject.created.v1', $5, jsonb_build_object('id', $5::text))`,
        [partition, rows[0]!.position, rows[0]!.epoch, crypto.randomUUID(), subject],
      );
      await client.query('COMMIT');
      return BigInt(rows[0]!.position);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async function count(index: string): Promise<number> {
    return (await search.request<{ count: number }>('GET', `/${index}/_count`)).body.count;
  }

  async function close() {
    try {
      await fixture.close();
    } finally {
      await admin.end();
    }
  }
  return { ...fixture, admin, append, count, close };
}
