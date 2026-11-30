import { afterAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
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
    async function add(state: 'live' | 'retired', row: Row) {
      await connection.query(
        `INSERT INTO library.members_preparation
          (route, owner_account_id, collection_id, episode_id, canonical_basis, basis_digest,
           state, last_read_at, workflow_id, reserved_incarnation, reserved_generation)
         VALUES ($1,$2,$3,$4,'{}',decode(repeat('00',32),'hex'),$5,$6,$7,'i','g')`,
        [row.route, row.ownerAccountId, row.collectionId, row.episodeId, state, row.lastReadAt, row.episodeId],
      );
    }
    await add('live', locator(0, recent));
    expect(await sweep()).toEqual({ pages: [1], episodes: [] });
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
