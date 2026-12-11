import { afterAll, expect, test } from 'bun:test';
import { fromMarkdown, fromPlainText } from '@rezics/document';
import { createThread, revisePost } from '../../src/content/commands.ts';
import { softDeletePost } from '../../src/content/erase-post.ts';
import { createReviewDiscoverySource } from '../../src/content/review-discovery.ts';
import { newId, routeOf } from '../../src/route/route.ts';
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
});
