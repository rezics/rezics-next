import { afterAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { Pool } from 'pg';
import cleanup from '../../src/library/members-preparation-cleanup.sql';
import orderedIdle from '../../src/library/members-preparation-ordered-idle.sql';
import { newId } from '../../src/route/route.ts';
import {
  readMembersPreparationIdlePage,
  runMembersPreparationIdleSegment,
} from '../../src/library/members-preparation-work.ts';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(() => pool.end());

type Sweep = Parameters<typeof runMembersPreparationIdleSegment>[0];
type Row = NonNullable<Sweep['after']>;
const cutoff = '8000-01-02T00:00:00.000001Z';
function locator(route: number, lastReadAt: string): Row {
  return { route, ownerAccountId: newId(route), collectionId: newId(route), episodeId: newId(route), lastReadAt };
}

test('recorded partition pages replay the original drains, cursor and continuation before a new page starts', async () => {
  const input: Sweep = { root: 'old', segment: 3, partition: 14, cutoff, after: null };
  const full = Array.from({ length: 8 }, () => locator(239, cutoff));
  const calls: unknown[] = [];
  const drained: Row['episodeId'][] = [];
  let next: Sweep | undefined;
  await runMembersPreparationIdleSegment(
    input,
    async (partition, readCutoff, after) => {
      calls.push([partition, readCutoff, after]);
      return calls.length === 1 ? full : [];
    },
    async (row) => {
      drained.push(row.episodeId);
    },
    async (continuation) => {
      next = continuation;
    },
  );
  expect(calls).toEqual([
    [14, cutoff, null],
    [14, cutoff, full[7]],
    ...[15, 16, 17, 18, 19, 20].map((number) => [number, cutoff, null]),
  ]);
  expect(drained).toEqual(full.map((row) => row.episodeId));
  expect(next).toEqual({ ...input, segment: 4, partition: 21 });
});

test('native due seek covers sparse routes, tied instants, exact expiry and retired headers with bounded continuations', async () => {
  const connection = await pool.connect();
  await connection.query('BEGIN');
  try {
    // This time range isolates the test from other preparations in a shared test database.
    const start: Sweep = {
      root: 'due',
      segment: 0,
      partition: 'due',
      cutoff,
      after: locator(0, '7999-01-01T00:00:00Z'),
    };
    async function sweep() {
      let next: Sweep | undefined = start;
      const pages: number[] = [];
      const episodes: string[] = [];
      while (next) {
        const input: Sweep = next;
        next = undefined;
        let reads = 0;
        await runMembersPreparationIdleSegment(
          input,
          (scope, time, after) => {
            reads++;
            return readMembersPreparationIdlePage(connection, scope, time, after);
          },
          async (row) => {
            episodes.push(row.episodeId);
          },
          async (continuation) => {
            next = continuation;
          },
        );
        pages.push(reads);
      }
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
    expect(await sweep()).toEqual({ pages: [1], episodes: [] });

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
    expect(await sweep()).toEqual({ pages: [8], episodes: expected });
    const retired = locator(65535, cutoff);
    await add('retired', retired);
    expect(await sweep()).toEqual({ pages: [8, 1], episodes: [...expected, retired.episodeId] });
    // An old partially completed partition's cursor is not a position in the new global order.
    const firstUnrecorded = await readMembersPreparationIdlePage(connection, 4095, cutoff, retired);
    expect(firstUnrecorded.due).toEqual((await readMembersPreparationIdlePage(connection, 'due', cutoff, null)).due);
  } finally {
    await connection.query('ROLLBACK');
    connection.release();
  }
});
