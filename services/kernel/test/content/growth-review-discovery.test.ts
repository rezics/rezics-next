import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { afterAll, expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { createThread } from '../../src/content/commands.ts';
import { softDeletePost } from '../../src/content/erase-post.ts';
import { restorePost } from '../../src/content/restore-post.ts';
import {
  createReviewDiscoveryEffect,
  processReviewDiscoveryPage,
} from '../../src/content/review-discovery-lifecycle.ts';
import { createReviewDiscoverySource, pendingReviewCensusHomes } from '../../src/content/review-discovery.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { checkGrowth, openGrowthDatabase, seed, type GrowthDatabase, type Population } from '../support/growth.ts';
import { observeSql } from './support/sql-observer.ts';
import { standingFixture } from '../access/standing-fixture.ts';

const scales = [256, 1024, 4096] as const;
const routeKey = new Uint8Array(32).fill(73);
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(8)]]) };
const body = fromPlainText('A fixed native review discovery growth body.');

const fixture = await standingFixture();
let growth: GrowthDatabase | undefined;
afterAll(async () => {
  await growth?.close();
  await fixture.close();
});

function requestAt() {
  return { idempotencyKey: Bun.randomUUIDv7(), requestId: Bun.randomUUIDv7(), deadline: Date.now() + 30_000 };
}

async function original(
  pool: GrowthDatabase['pool'],
  outcome: { partition: number; position: bigint; epoch: number },
  type: string,
) {
  const row = (
    await pool.query<{ id: string; type: string; subject: string | null; data: unknown; recorded_at: Date }>(
      `SELECT id,type,subject,data,recorded_at FROM core.outbox
       WHERE partition_no=$1 AND position=$2 AND epoch=$3 AND type=$4`,
      [outcome.partition, outcome.position.toString(), outcome.epoch, type],
    )
  ).rows[0]!;
  return {
    specversion: '1.0' as const,
    datacontenttype: 'application/json' as const,
    id: row.id,
    type: row.type,
    ...(row.subject === null ? {} : { subject: row.subject }),
    data: row.data,
    time: row.recorded_at.toISOString(),
    source: `urn:rezics:log:${outcome.partition}.${outcome.epoch}`,
    sequence: outcome.position.toString().padStart(19, '0'),
  };
}

async function invalidate(
  pool: GrowthDatabase['pool'],
  outcome: { partition: number; position: bigint; epoch: number },
  type: string,
) {
  const event = await original(pool, outcome, type);
  await createReviewDiscoveryEffect(pool).run(event);
  const ref = { route: outcome.partition * 16, id: event.id };
  for (let page = 0; page < 20; page++) {
    const result = await processReviewDiscoveryPage(pool, ref);
    expect(result.examined).toBeLessThanOrEqual(100);
    if (result.complete) return;
  }
  throw new Error('Review discovery growth fixture exceeded its durable bound');
}

function reviewPopulation(input: {
  route: number;
  authorId: string;
  boardId: string;
  subjectId: string;
  base: number;
}): Population {
  return {
    name: 'review-discovery-native-population',
    hotPartition: partitionOf(input.route),
    hotShare: 1,
    rows: ({ ordinal }) => {
      const threadId = newId(input.route);
      const postId = newId(input.route);
      const revisionId = newId(input.route);
      const transactionId = newId(input.route);
      const home = partitionOf(input.route);
      const position = input.base + ordinal + 1;
      return {
        'content.review_discovery_change': [
          {
            route: input.route,
            partition_no: home,
            thread_id: threadId,
            position,
            origin_id: transactionId,
            origin: {
              partition: home,
              epoch: 1,
              position: String(position),
              eventIndex: 0,
              id: transactionId,
              type: 'com.rezics.content.post.erased.v1',
            },
          },
        ],
        'content.thread': [
          {
            route: input.route,
            thread_id: threadId,
            author_account_id: input.authorId,
            board_id: input.boardId,
            publication_place_id: GLOBAL_CONTEXT,
            title: `Withheld review ${ordinal}`,
            visibility: 'published',
            security_revision: 1,
            recorded_transaction_id: transactionId,
            first_post_id: postId,
            availability: 'available',
            kind: 'review',
            review_subject_id: input.subjectId,
            review_live: false,
          },
        ],
        'content.post': [
          {
            route: input.route,
            thread_id: threadId,
            post_id: postId,
            reply_to_post_id: null,
            author_account_id: input.authorId,
            head_revision_id: revisionId,
            visibility: 'published',
            security_revision: 1,
            recorded_transaction_id: transactionId,
            availability: 'erased',
            deleted_at: '2026-10-30T00:00:00.000Z',
          },
        ],
        'content.revision': [
          {
            route: input.route,
            thread_id: threadId,
            post_id: postId,
            revision_id: revisionId,
            body: null,
            body_sha256: null,
            search_text: null,
            licence: 'MIT',
            subject_ids: [input.subjectId],
            board_id: input.boardId,
            availability: 'erased',
            recorded_transaction_id: transactionId,
            media_ids: [],
            vote_citation: null,
          },
        ],
      };
    },
  };
}

type PlanNode = Readonly<{
  'Node Type': string;
  'Subplan Name'?: string;
  'Relation Name'?: string;
  'Index Name'?: string;
  'Actual Rows'?: number;
  'Actual Loops'?: number;
  'Rows Removed by Filter'?: number;
  Plans?: readonly PlanNode[];
}>;
function planNodes(node: PlanNode): PlanNode[] {
  return [node, ...(node.Plans ?? []).flatMap(planNodes)];
}

async function assertReviewWithheld(
  growthDb: GrowthDatabase,
  source: ReturnType<typeof createReviewDiscoverySource>,
  partition: number,
) {
  const concealed = await growthDb.admin.query<{ thread_id: string }>(
    `SELECT thread_id::text FROM content.thread
     WHERE kind='review' AND route >= $1 AND route < $2 AND review_live=false
     ORDER BY route,thread_id LIMIT 1`,
    [partition * 16, (partition + 1) * 16],
  );
  expect(concealed.rows).toHaveLength(1);
  expect((await source.hydrate(partition, [concealed.rows[0]!.thread_id])).reviews).toEqual([]);
}

test('Review discovery source versions and continued reads stay physically bounded at three native scales', async () => {
  const signed = await fixture.context();
  const author = signed.actor;
  const board = (
    await fixture.reader.query<{ route: number; board_id: string }>(
      "SELECT route,board_id FROM content.publication_policy WHERE realm_id IS NULL AND purpose='reviews'",
    )
  ).rows[0]!;
  await fixture.grant(author.accountId, 'thread:create', { route: 0, id: GLOBAL_CONTEXT });
  const connectionString = fixture.pool.options.connectionString;
  if (typeof connectionString !== 'string') throw new Error('Native review pool has no connection string');
  growth = await openGrowthDatabase(connectionString);
  const db = growth;
  const authenticate = () =>
    fixture.access.authenticate(signed.bearer, { pool: db.pool, deadline: Date.now() + 30_000 });
  // A Review belongs to its author. Keep withheld rows after the live prefix.
  const liveRoute = routeOf(author.accountId)!;
  const partition = partitionOf(liveRoute);
  const sweep = Array.from({ length: 100 }, (_, n) => partition - 50 + n);
  const withheldRoute = liveRoute + 1;
  expect(partitionOf(withheldRoute)).toBe(partition);
  const withheldAuthor = newId(withheldRoute);
  const discussionRoute = liveRoute - 1;
  expect(partitionOf(discussionRoute)).toBe(partition);
  const discussionAuthor = newId(discussionRoute);
  const subjectIds: string[] = [];
  const liveReviews: Array<{ id: string; itemId: string }> = [];
  const source = createReviewDiscoverySource(
    { clock: () => new Date(), pool: db.pool, access: fixture.access, tokens },
    () => ({
      actor: { kind: 'anonymous' },
      deadline: Date.now() + 30_000,
    }),
  );
  async function addLiveReview(scale: number) {
    const subjectId = newId(0x6b52);
    subjectIds.push(subjectId);
    await fixture.reader.query(
      `INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id,visibility,security_revision)
       VALUES($1,$2,'schema:Book',$2,'visible',1)`,
      [routeOf(subjectId), subjectId],
    );
    const created = await createThread(
      { clock: () => new Date(), pool: db.pool, access: fixture.access, routeKey },
      await authenticate(),
      {
        kind: 'review',
        title: `Current review ${scale}`,
        body,
        licence: 'MIT',
        subjectId,
        placeId: GLOBAL_CONTEXT,
        visibility: 'published',
      },
      requestAt(),
    );
    await invalidate(db.pool, created, 'com.rezics.content.thread.created.v1');
    const beforeDelete = (await source.read(partition, [created.value.threadId])).reviews[0]!;
    await fixture.grant(author.accountId, 'post:delete', {
      route: routeOf(created.value.itemId)!,
      id: created.value.itemId,
    });
    const deleted = await softDeletePost(
      { clock: () => new Date(), pool: db.pool, access: fixture.access, routeKey },
      await authenticate(),
      { postId: created.value.itemId, reason: 'Growth lifecycle' },
      requestAt(),
    );
    await invalidate(db.pool, deleted, 'com.rezics.content.post.erased.v1');
    expect((await source.hydrate(partition, [created.value.threadId])).reviews).toEqual([]);
    const restored = await restorePost(
      { clock: () => new Date(), pool: db.pool, access: fixture.access, routeKey },
      await authenticate(),
      created.value.itemId,
      requestAt(),
    );
    await invalidate(db.pool, restored, 'com.rezics.content.post.restored.v1');
    const current = (await source.hydrate(partition, [created.value.threadId])).reviews[0]!;
    expect(current.revisionId).toBe(beforeDelete.revisionId);
    expect(current.sourceVersion).not.toBe(beforeDelete.sourceVersion);
    liveReviews.push({ id: created.value.threadId, itemId: created.value.itemId });
  }

  // Hold the complete three-page public prefix fixed. Growing that prefix by
  // one live review per scale adds a real request and its authorization.
  for (const label of scales) await addLiveReview(label);
  const frontier = await db.admin.query<{ position: string }>(
    'SELECT position::text FROM content.review_discovery_frontier WHERE route=$1',
    [partition * 16],
  );
  const base = Number(frontier.rows[0]!.position);
  const report = await checkGrowth(db, {
    name: 'Native review discovery continued current population',
    scales,
    bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
    repetitions: 1,
    warmups: 1,
    grow: async (growthDb, scale, previous) => {
      const subjectId = subjectIds.at(-1)!;
      const hidden = scale - liveReviews.length;
      // A merge can read every unrelated Post before the first matching
      // Review. Give the earlier route a growing independent discussion
      // population. It contributes no Review and no Review change.
      const background = reviewPopulation({
        route: discussionRoute,
        authorId: discussionAuthor,
        boardId: board.board_id,
        subjectId,
        base,
      });
      await seed(
        { pool: growthDb.pool, admin: growthDb.admin },
        {
          ...background,
          name: 'discussion-posts-before-review-prefix',
          rows(point) {
            const rows = background.rows!(point);
            return {
              'content.thread': rows['content.thread']!.map((thread) => ({
                ...thread,
                title: 'An unrelated discussion',
                kind: 'discussion',
                review_subject_id: null,
                review_live: true,
              })),
              'content.post': rows['content.post']!,
              'content.revision': rows['content.revision']!,
            };
          },
        },
        { from: previous, to: scale },
      );
      await seed(
        { pool: growthDb.pool, admin: growthDb.admin },
        reviewPopulation({ route: withheldRoute, authorId: withheldAuthor, boardId: board.board_id, subjectId, base }),
        { from: Math.max(0, previous - liveReviews.length), to: hidden },
      );
      await growthDb.admin.query('UPDATE content.review_discovery_frontier SET position=$2 WHERE route=$1', [
        partition * 16,
        base + hidden,
      ]);
      const count = await growthDb.admin.query<{ count: number }>(
        `SELECT count(*)::integer AS count FROM content.thread WHERE kind='review' AND route >= $1 AND route < $2`,
        [partition * 16, (partition + 1) * 16],
      );
      expect(count.rows[0]!.count).toBe(scale);
    },
    async warmup(growthDb) {
      const trace = observeSql(growthDb.pool);
      expect(await pendingReviewCensusHomes(growthDb.pool, sweep, Date.now() + 30_000)).toEqual([partition]);
      const scheduler = trace.records.find(({ statement }) => statement.includes('AS vacant'));
      if (!scheduler) throw new Error('Missing Review scheduling observation');
      const examined = await growthDb.admin.query<{ 'QUERY PLAN': Array<{ Plan: PlanNode }> }>(
        `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${scheduler.statement}`,
        [...scheduler.parameters],
      );
      const scheduleNodes = planNodes(examined.rows[0]!['QUERY PLAN'][0]!.Plan);
      expect(scheduleNodes.some((node) => node['Index Name'] === 'thread_review_discovery_population_idx')).toBe(true);
      const first = await source.pageWithCut!(partition, null, 1);
      if (first.state !== 'ready' || !first.next || first.reviews.length !== 1)
        throw new Error('Native review page did not retain a bounded continuation');
      const versions = [first.reviews[0]!.sourceVersion];
      let after: NonNullable<typeof first.next> | null = first.next;
      let sparse = false;
      for (let offset = 0; offset < liveReviews.length + 1; offset++) {
        const page = await source.pageWithCut!(partition, after, 1);
        if (page.state !== 'ready') throw new Error(`Native review continuation is ${page.state}`);
        if (page.reviews.length === 0) {
          sparse = true;
          expect(page.next).not.toBeNull();
          break;
        }
        versions.push(page.reviews[0]!.sourceVersion);
        after = page.next;
        if (after === null) break;
      }
      await assertReviewWithheld(growthDb, source, partition);
      const current = (await source.hydrate(partition, [first.reviews[0]!.id])).reviews[0]!;
      expect(current.sourceVersion).toBe(versions[0]!);
      expect(sparse).toBe(true);
      expect(first.next.token.length).toBeLessThan(65_536);
      const seeks = trace.records.filter(
        ({ statement }) =>
          statement.includes("WHERE t.kind = 'review'") && statement.includes('ORDER BY t.route, t.thread_id LIMIT $5'),
      );
      const opening = seeks.find(({ statement }) => statement.includes('WITH candidates AS MATERIALIZED'));
      const continuation = seeks.find(({ statement }) => !statement.includes('WITH candidates AS MATERIALIZED'));
      if (!opening || !continuation) throw new Error('Missing native Review opening or continuation');
      // A merge starting at the first post can pass the second-page probe.
      // Exercise the actual continuation at the middle and end of the tail.
      const anchors = await growthDb.admin.query<{ id: string }>(
        `WITH ranked AS (
           SELECT thread_id, row_number() OVER (ORDER BY thread_id DESC) AS n, count(*) OVER () AS total
           FROM content.thread WHERE kind='review' AND route=$1
         )
         SELECT thread_id::text AS id FROM ranked WHERE n IN (9, total / 2) ORDER BY n`,
        [withheldRoute],
      );
      expect(anchors.rows).toHaveLength(2);
      const extra = anchors.rows.map(({ id }) => ({
        statement: continuation.statement,
        parameters: [...continuation.parameters.slice(0, 2), withheldRoute, id, 5],
      }));
      for (const seek of [opening, continuation, ...extra]) {
        const plan = await growthDb.admin.query<{ 'QUERY PLAN': Array<{ Plan: PlanNode }> }>(
          `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${seek.statement}`,
          [...seek.parameters],
        );
        const root = plan.rows[0]!['QUERY PLAN'][0]!.Plan;
        const nodes = planNodes(root);
        // Both paths must limit the raw population before optional point
        // reads. Only the returned prefix may require ordering afterwards.
        const population = nodes.find((node) => node['Subplan Name'] === 'CTE review_prefix');
        if (!population || population['Node Type'] !== 'Limit') throw new Error('Missing Review page limit');
        const input = planNodes(population);
        expect(input.some((node) => node['Index Name'] === 'thread_review_discovery_population_idx')).toBe(true);
        expect(input.some((node) => node['Node Type'].includes('Sort'))).toBe(false);
        for (const table of ['thread', 'post', 'review_discovery_change']) {
          const reads = nodes.filter((node) => node['Relation Name'] === table);
          expect(reads.length).toBeGreaterThan(0);
          for (const read of reads) {
            expect(read['Node Type']).toContain('Index');
            expect(
              (read['Actual Rows']! + (read['Rows Removed by Filter'] ?? 0)) * read['Actual Loops']!,
            ).toBeLessThanOrEqual(5);
          }
        }
        for (const sort of nodes.filter((node) => node['Node Type'].includes('Sort'))) {
          expect(sort.Plans?.[0]?.['Actual Rows']).toBeLessThanOrEqual(5);
        }
        expect(root['Actual Rows']).toBe(5);
      }
      await trace.close();
    },
    async operation(growthDb) {
      const trace = observeSql(growthDb.pool);
      expect(await pendingReviewCensusHomes(growthDb.pool, sweep, Date.now() + 30_000)).toEqual([partition]);
      const first = await source.pageWithCut!(partition, null, 1);
      if (first.state !== 'ready' || !first.next || first.reviews.length !== 1)
        throw new Error('Native review page did not retain a bounded continuation');
      let after: NonNullable<typeof first.next> | null = first.next;
      let pages = 1;
      let sparse = false;
      for (let offset = 0; offset < liveReviews.length + 1; offset++) {
        const page = await source.pageWithCut!(partition, after, 1);
        if (page.state !== 'ready') throw new Error(`Native review continuation is ${page.state}`);
        pages += 1;
        if (page.reviews.length === 0) {
          sparse = true;
          expect(page.next).not.toBeNull();
          break;
        }
        after = page.next;
        if (after === null) break;
      }
      await assertReviewWithheld(growthDb, source, partition);
      const current = (await source.hydrate(partition, [first.reviews[0]!.id])).reviews[0]!;
      expect(current.sourceVersion).toBe(first.reviews[0]!.sourceVersion);
      expect(sparse).toBe(true);
      expect(pages).toBe(4);
      expect(first.next.token.length).toBeLessThan(65_536);
      const controls = trace.records.filter(({ statement }) => /^(BEGIN|COMMIT|ROLLBACK|SET LOCAL)\b/i.test(statement));
      const seeks = trace.records.filter(
        ({ statement }) =>
          statement.includes("WHERE t.kind = 'review'") && statement.includes('ORDER BY t.route, t.thread_id LIMIT $5'),
      );
      expect(controls.length).toBeLessThan(100);
      expect(seeks.length).toBe(pages);
      await trace.close();
    },
  });

  expect(report.samples.map(({ scale }) => scale)).toEqual([...scales]);
  for (const sample of report.samples) {
    expect(sample.cost.rows).toBeLessThan(20_000);
    expect(sample.cost.statements).toBeLessThan(600);
    expect(sample.cost.controlStatements).toBeLessThan(100);
  }
}, 300_000);
