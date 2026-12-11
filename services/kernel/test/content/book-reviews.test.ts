import { afterAll, expect, test } from 'bun:test';
import { fromMarkdown, fromPlainText } from '@rezics/document';
import { createThread, revisePost } from '../../src/content/commands.ts';
import { softDeletePost } from '../../src/content/erase-post.ts';
import { createReviewDiscoverySource, type RecentReviewSource } from '../../src/content/review-discovery.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { readBookReviews } from '../../src/zones/book-reviews.ts';
import { observeSql } from './support/sql-observer.ts';
import { standingFixture } from '../access/standing-fixture.ts';

const fixture = await standingFixture();
afterAll(() => fixture.close());
const request = () => ({
  idempotencyKey: Bun.randomUUIDv7(),
  deadline: Date.now() + 30_000,
  requestId: Bun.randomUUIDv7(),
});

test('recent reviews seek exact opening times and recheck edits, spoilers and withdrawal between pages', async () => {
  const author = (await fixture.context()).actor;
  const board = (
    await fixture.reader.query<{ route: number; board_id: string }>(
      "SELECT route,board_id FROM content.board WHERE realm_id IS NULL AND purpose='reviews'",
    )
  ).rows[0]!;
  await fixture.grant(author.accountId, 'thread:create', { route: board.route, id: board.board_id });
  const deps = {
    pool: fixture.pool,
    access: fixture.access,
    clock: () => new Date(),
    routeKey: new Uint8Array(32).fill(73),
    tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(8)]]) },
  };
  const source = createReviewDiscoverySource(deps, () => ({
    actor: { kind: 'anonymous' },
    deadline: Date.now() + 30_000,
  }));
  async function publish(publishedAt: string) {
    const workId = newId(0x6b30);
    await fixture.reader.query(
      `INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id,visibility,security_revision)
       VALUES ($1,$2,'schema:Book',$2,'visible',1)`,
      [routeOf(workId), workId],
    );
    const { value } = await createThread(
      deps,
      author,
      {
        kind: 'review',
        title: 'A review',
        body: fromPlainText('Readable opening'),
        licence: 'MIT',
        subjectIds: [workId],
        boardId: board.board_id,
        visibility: 'published',
      },
      request(),
    );
    // Pin equal clocks and a sub-millisecond difference that Date would collapse.
    await fixture.reader.query('UPDATE content.thread SET published_at=$3 WHERE route=$1 AND thread_id=$2', [
      routeOf(value.threadId),
      value.threadId,
      publishedAt,
    ]);
    return { threadId: value.threadId, workId, publishedAt, itemId: value.itemId };
  }

  const tiedAt = '2026-01-01T00:00:00.123456Z';
  const tied = [await publish(tiedAt), await publish(tiedAt)].sort((a, b) => a.threadId.localeCompare(b.threadId));
  const newest = await publish('2026-01-01T00:00:00.123457Z');
  const first = await source.recentCandidates(null, 2);
  expect(first.map((row) => row.threadId)).toEqual([newest.threadId, tied[0]!.threadId]);
  expect(first[0]!.publishedAt).toBe(newest.publishedAt);
  expect(await source.hydrateRecent(first)).toHaveLength(2);

  // Editing an older review changes its text eligibility without moving its opening.
  const older = tied[1]!;
  const revise = (text: string) =>
    revisePost(
      deps,
      author,
      { threadId: older.threadId, itemId: older.itemId, body: fromMarkdown(text) },
      request(),
    );
  await revise('a'.repeat(170) + ' >!hidden ending!<');
  const remaining = await source.recentCandidates(first[1]!, 2);
  expect(remaining).toEqual([{ threadId: older.threadId, workId: older.workId, publishedAt: tiedAt }]);
  expect(await source.hydrateRecent(remaining)).toEqual([]);
  await revise('Revised opening');
  expect(await source.hydrateRecent(remaining)).toMatchObject([{ excerpt: 'Revised opening', publishedAt: tiedAt }]);
  expect(await source.hydrateRecent([{ ...remaining[0]!, workId: newest.workId }])).toEqual([]);

  // Withdrawing the anchor cannot invalidate the strict tuple seek or return the old excerpt.
  const anchor = tied[0]!;
  await fixture.grant(author.accountId, 'post:erase', { route: routeOf(anchor.itemId)!, id: anchor.itemId });
  await softDeletePost(deps, author, { postId: anchor.itemId, reason: 'Withdraw' }, request());
  expect(await source.hydrateRecent([first[1]!])).toEqual([]);
  expect(await source.recentCandidates(first[1]!, 2)).toEqual(remaining);

  await verifySparseSeek(source, newest.threadId, newest.workId);
}, 30_000);

type SeekPlan = {
  'Node Type': string;
  'Index Name'?: string;
  'Index Cond'?: string;
  'Actual Rows': number;
  'Rows Removed by Filter'?: number;
  Plans?: SeekPlan[];
};

async function verifySparseSeek(source: RecentReviewSource, threadId: string, workId: string) {
  // Surround the eligible opening with two large, out-of-scope ties. No body reads
  // should be necessary for the synthetic keys outside the admitted works list.
  const route = routeOf(threadId)!;
  const newer = '2026-01-01T00:00:00.123458Z';
  const earlier = '2026-01-01T00:00:00.123455Z';
  const keys = Array.from({ length: 2400 }, () => newId(route)).sort();
  await fixture.reader.query(
    `INSERT INTO content.thread
       (route, thread_id, author_account_id, board_id, publication_place_id, kind, review_subject_id,
        visibility, security_revision, recorded_transaction_id, published_at)
     SELECT t.route, k.id, t.author_account_id, t.board_id, t.publication_place_id, 'review', k.id,
            'published', 1, k.id, CASE WHEN k.n <= 1200 THEN $4::timestamptz ELSE $5::timestamptz END
     FROM content.thread t CROSS JOIN unnest($3::uuid[]) WITH ORDINALITY AS k(id,n)
     WHERE t.route = $1 AND t.thread_id = $2`,
    [route, threadId, keys, newer, earlier],
  );
  await fixture.reader.query('ANALYZE content.thread');
  const trace = observeSql(fixture.pool);
  try {
    const first = await source.recentCandidates(null, 3);
    expect(first.map((row) => row.threadId)).toEqual(keys.slice(0, 3));
    const read = {
      source,
      works: async (ids: readonly string[]) => new Map(ids.filter((id) => id === workId).map((id) => [id, 'Book'])),
      authors: async (ids: readonly string[]) => new Map(ids.map((id) => [id, 'Author'])),
      limit: 1,
    };
    const sparse = await readBookReviews({ ...read, after: { publishedAt: newer, threadId: keys[1049]! } });
    expect(sparse).toEqual({ rows: [], next: { publishedAt: newer, threadId: keys[1149] } });
    const resumed = await readBookReviews({ ...read, after: sparse.next });
    expect(resumed.rows.map((row) => row.threadId)).toEqual([threadId]);
    expect(resumed.next).toEqual({ publishedAt: '2026-01-01T00:00:00.123457Z', threadId });

    // Explain the actual producer SQL and parameters, without disabling sequential scans.
    const seeks = trace.records.filter(({ statement }) => statement.includes('t.review_subject_id::text AS "workId"'));
    expect(seeks.map(({ parameters }) => parameters.at(-1))).toEqual([3, 101, 101, 51]);
    for (const { statement, parameters } of seeks) {
      const result = await fixture.reader.query<{ 'QUERY PLAN': Array<{ Plan: SeekPlan }> }>(
        `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${statement}`,
        [...parameters],
      );
      const root = result.rows[0]!['QUERY PLAN'][0]!.Plan;
      expect(root['Node Type']).toBe('Limit');
      const scan = root.Plans![0]!;
      expect(scan['Index Name']).toBe('thread_review_discovery_recent_idx');
      expect(['Index Only Scan', 'Index Scan']).toContain(scan['Node Type']);
      expect(scan['Index Cond']).toContain('published_at');
      if (parameters.length === 3) expect(scan['Index Cond']).toContain('thread_id >');
      expect(scan['Rows Removed by Filter'] ?? 0).toBe(0);
      expect(scan['Actual Rows']).toBeLessThanOrEqual(Number(parameters.at(-1)));
    }
  } finally {
    trace.close();
  }
}
