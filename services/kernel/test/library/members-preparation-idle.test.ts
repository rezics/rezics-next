import { afterAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { Pool } from 'pg';
import cleanup from '../../src/library/members-preparation-cleanup.sql';
import orderedIdle from '../../src/library/members-preparation-ordered-idle.sql';
import { newId } from '../../src/route/route.ts';
import { readMembersPreparationIdlePage } from '../../src/library/members-preparation-work.ts';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(() => pool.end());

type Row = NonNullable<Parameters<typeof readMembersPreparationIdlePage>[2]>;
const cutoff = '8000-01-02T00:00:00.000001Z';
function locator(route: number, lastReadAt: string): Row {
  return { route, ownerAccountId: newId(route), collectionId: newId(route), episodeId: newId(route), lastReadAt };
}

test('native due seek covers sparse routes, tied instants, exact expiry and retired headers with bounded continuations', async () => {
  const connection = await pool.connect();
  await connection.query('BEGIN');
  try {
    // This time range isolates the test from other preparations in a shared test database.
    async function sweep() {
      let after: Row | null = locator(0, '7999-01-01T00:00:00Z');
      const pages: number[] = [];
      const episodes: string[] = [];
      do {
        const result = await readMembersPreparationIdlePage(connection, cutoff, after);
        pages.push(result.rows.length);
        for (const row of result.rows) episodes.push(row.episodeId);
        after = result.next;
      } while (after);
      return { pages, episodes };
    }
    const atDeadline = '8000-01-01T00:00:00.000001Z';
    const recent = '8000-01-01T00:00:00.000002Z';
    async function add(state: 'live' | 'retired', row: Row, mode: 'queued' | 'ordered' = 'queued') {
      await connection.query(
        `INSERT INTO library.members_preparation
          (route, owner_account_id, collection_id, episode_id, canonical_basis, basis_digest,
           state, last_read_at, workflow_id, reserved_incarnation, reserved_generation, mode, observation, ordered_source)
         VALUES ($1,$2,$3,$4,'{}',decode(repeat('00',32),'hex'),$5,$6,$7,'i','g',$8,$9,
                 CASE WHEN $8 = 'ordered' THEN repeat('a',64) END)`,
        [
          row.route,
          row.ownerAccountId,
          row.collectionId,
          row.episodeId,
          state,
          row.lastReadAt,
          mode === 'queued' ? row.episodeId : null,
          mode,
          mode === 'ordered' ? '{}' : null,
        ],
      );
    }
    await add('live', locator(0, recent));
    // Neither ordered range may send private locators to the queued sweep, even at exact expiry.
    const ordered = locator(32, atDeadline);
    await add('live', ordered, 'ordered');
    await add('retired', locator(33, cutoff), 'ordered');
    expect(await sweep()).toEqual({ pages: [0], episodes: [] });

    // Seek directly to this episode even if other tests have older ordered headers.
    const startToken = createHash('md5').update(ordered.episodeId).digest('hex');
    const due = await orderedIdle.run(connection, { cutoff, start: startToken });
    const epoch = due.find((row) => row.episodeId === ordered.episodeId)?.epoch;
    if (!epoch) throw new Error('Missing ordered expiry selection');
    const control = [ordered.route, ordered.ownerAccountId];
    await connection.query(
      'INSERT INTO library.members_preparation_owner (route,owner_account_id,live_count) VALUES ($1,$2,1)',
      control,
    );
    const exact = {
      route: ordered.route,
      owner_account_id: ordered.ownerAccountId,
      collection_id: ordered.collectionId,
      episode_id: ordered.episodeId,
      at: cutoff,
      mode: 'ordered',
      epoch,
    };
    expect((await cleanup.run(connection, { ...exact, mode: 'queued', epoch: null }))?.retired).toBe(false);
    expect((await cleanup.run(connection, { ...exact, epoch: epoch + 1 }))?.retired).toBe(false);
    expect((await cleanup.run(connection, { ...exact, at: '8000-01-02T00:00:00Z' }))?.retired).toBe(false);
    expect((await cleanup.run(connection, exact))?.retired).toBe(true);
    expect((await cleanup.run(connection, exact))?.retired).toBe(true);
    const count = await connection.query(
      'SELECT live_count FROM library.members_preparation_owner WHERE route=$1 AND owner_account_id=$2',
      control,
    );
    expect(count.rows[0]?.live_count).toBe(0);
    const expired = Array.from({ length: 64 }, (_, i) => locator(i % 2 === 0 ? 0 : 65535, atDeadline));
    for (const row of expired) await add('live', row);
    expired.sort((left, right) => left.route - right.route || left.ownerAccountId.localeCompare(right.ownerAccountId));
    const expected = expired.map((row) => row.episodeId);
    expect(await sweep()).toEqual({ pages: Array(8).fill(8), episodes: expected });
    const retired = locator(65535, cutoff);
    await add('retired', retired);
    expect(await sweep()).toEqual({ pages: [...Array(8).fill(8), 1], episodes: [...expected, retired.episodeId] });
  } finally {
    await connection.query('ROLLBACK');
    connection.release();
  }
});
