import { afterAll, expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { createWorkClient, WORK_APPLICATION } from '../../src/work/client.ts';
import { createThread, revisePost } from '../../src/content/commands.ts';
import {
  createReviewDiscoverySource,
  pendingReviewCensusHomes,
  refreshEmptyReviewCensusHomes,
} from '../../src/content/review-discovery.ts';
import {
  maintainReviewCensusBatch,
  registerReviewCensusWork,
  REVIEW_CENSUS_WORKFLOW,
  REVIEW_CENSUS_BATCH_PAGES,
} from '../../src/content/review-census-work.ts';
import { softDeletePost } from '../../src/content/erase-post.ts';
import { restorePost } from '../../src/content/restore-post.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { standingFixture } from '../access/standing-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

const fixture = await standingFixture();
afterAll(() => fixture.close());
const routeKey = new Uint8Array(32).fill(73);
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(8)]]) };
const source = createReviewDiscoverySource(
  { clock: () => new Date(), pool: fixture.pool, access: fixture.access, tokens },
  () => ({
    actor: { kind: 'anonymous' },
    deadline: Date.now() + 30_000,
  }),
);

test('a census maintenance turn yields after bounded progress and stops when authority is preparing', async () => {
  let pages = 0;
  const changed = { state: 'changed' as const, generation: Bun.randomUUIDv7(), examined: 0 };
  expect(
    await maintainReviewCensusBatch(1, async () => {
      pages++;
      return changed;
    }),
  ).toBe(changed);
  expect(pages).toBe(REVIEW_CENSUS_BATCH_PAGES);
  pages = 0;
  expect(
    await maintainReviewCensusBatch(1, async () => {
      pages++;
      return { ...changed, state: 'preparing' };
    }),
  ).toMatchObject({ state: 'preparing' });
  expect(pages).toBe(1);
});

test('a retained native census resumes, replaces restored lifecycles and keeps incomplete authority preparing', async () => {
  const signed = await fixture.context();
  const author = () =>
    fixture.access.authenticate(signed.bearer, { pool: fixture.pool, deadline: Date.now() + 30_000 });
  const board = (
    await fixture.reader.query("SELECT route,board_id FROM content.board WHERE realm_id IS NULL AND purpose='reviews'")
  ).rows[0]!;
  await fixture.grant(signed.actor.accountId, 'thread:create', { route: board.route, id: board.board_id });
  const subject = newId(0x6bd0);
  await fixture.reader.query(
    `INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id,visibility,security_revision)
     VALUES($1,$2,'schema:Book',$2,'visible',1)`,
    [routeOf(subject), subject],
  );
  const create = async (target: string) =>
    createThread(
      { clock: () => new Date(), pool: fixture.pool, access: fixture.access, routeKey },
      await author(),
      {
        kind: 'review',
        title: 'A census review',
        body: fromPlainText('A readable opening.'),
        licence: 'MIT',
        subjectIds: [target],
        boardId: board.board_id,
        visibility: 'published',
      },
      { idempotencyKey: Bun.randomUUIDv7(), requestId: Bun.randomUUIDv7(), deadline: Date.now() + 30_000 },
    );
  const written = await create(subject);
  for (let index = 1; index < 26; index++) {
    const target = newId(0x6bd0);
    await fixture.reader.query(
      `INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id,visibility,security_revision)
       VALUES($1,$2,'schema:Book',$2,'visible',1)`,
      [routeOf(target), target],
    );
    await create(target);
  }
  const partition = partitionOf(routeOf(written.value.threadId)!);
  expect(await source.censusCoverage(partition)).toMatchObject({ state: 'preparing', installed: false });
  expect(await source.count(partition)).toMatchObject({ unavailable: true });
  expect(await source.maintainCensus(partition)).toMatchObject({ state: 'progress', examined: 25 });
  const beforeRepair = await source.censusCoverage(partition);
  const commitObserver = observeSql(fixture.pool);
  try {
    await source.pageWithCut(partition, null, 1);
    const statement = commitObserver.records.find(
      ({ statement }) =>
        statement.includes('AS "lifecycleState"') && statement.includes('ORDER BY t.route,t.thread_id'),
    )!.statement;
    const barrier = commitObserver.hold({ statement }, 'after');
    const pending = source.maintainCensus(partition);
    try {
      await barrier.entered;
      await fixture.reader.query(
        'UPDATE content.thread SET security_revision=security_revision+1 WHERE route >= $1 AND route < $2',
        [partition * 16, (partition + 1) * 16],
      );
    } finally {
      barrier.release();
    }
    expect(await pending).toMatchObject({ state: 'changed', examined: 0 });
    expect((await source.censusCoverage(partition)).generation).not.toBe(beforeRepair.generation);
  } finally {
    await commitObserver.close();
  }
  expect(await source.maintainCensus(partition)).toMatchObject({ state: 'progress', examined: 25 });
  expect(await source.censusCoverage(partition)).toMatchObject({ installed: false, missing: 'census-installation' });
  const resumed = createReviewDiscoverySource(
    { clock: () => new Date(), pool: fixture.pool, access: fixture.access, tokens },
    () => ({
      actor: { kind: 'anonymous' },
      deadline: Date.now() + 30_000,
    }),
  );
  expect(await resumed.maintainCensus(partition)).toMatchObject({ state: 'exhausted', examined: 1 });
  const installed = await source.censusCoverage(partition);
  expect(installed).toMatchObject({ state: 'ready', installed: true, total: 26 });
  expect(await source.count(partition)).toMatchObject({
    position: installed.position,
    total: 26,
    coverage: 'complete',
    generation: installed.generation,
  });
  const replay = await source.maintainCensus(partition);
  expect(replay).toMatchObject({ state: 'exhausted', examined: 0, generation: installed.generation });
  const retained = await fixture.reader.query(
    'SELECT board_id,subject_id,opening_id,source_version,eligible FROM content.review_census_episode WHERE route=$1 AND thread_id=$2',
    [routeOf(written.value.threadId), written.value.threadId],
  );
  expect(retained.rows).toHaveLength(2);
  expect(new Set(retained.rows.map((row) => row.source_version)).size).toBe(2);
  for (const row of retained.rows)
    expect(row).toMatchObject({
      board_id: board.board_id,
      subject_id: subject,
      opening_id: written.value.itemId,
      source_version: expect.stringMatching(/^rv1_/),
      eligible: true,
    });
  await revisePost(
    { clock: () => new Date(), pool: fixture.pool, access: fixture.access, routeKey },
    await author(),
    {
      itemId: written.value.itemId,
      threadId: written.value.threadId,
      body: fromPlainText('A replacement opening.'),
      subjectIds: [subject],
      mediaIds: [],
      licence: 'MIT',
      title: 'A replacement title',
    },
    { idempotencyKey: Bun.randomUUIDv7(), requestId: Bun.randomUUIDv7(), deadline: Date.now() + 30_000 },
  );
  expect(await resumed.censusCoverage(partition)).toMatchObject({ installed: false, missing: 'population-cut' });
  expect(await resumed.maintainCensus(partition)).toMatchObject({ state: 'changed' });
  expect(
    (
      await fixture.reader.query(
        'SELECT count(*)::integer AS count FROM content.review_census_episode WHERE route=$1 AND thread_id=$2',
        [routeOf(written.value.threadId), written.value.threadId],
      )
    ).rows[0]?.count,
  ).toBe(2);
  expect(await maintainReviewCensusBatch(partition, resumed.maintainCensus)).toMatchObject({ state: 'exhausted' });
  expect(
    (
      await fixture.reader.query(
        'SELECT observed_public::integer AS count FROM content.review_census_installation WHERE route=$1',
        [partition * 16],
      )
    ).rows[0]?.count,
  ).toBe(26);
  const beforeRestoration = await source.censusCoverage(partition);
  const before = (await source.hydrate(partition, [written.value.threadId])).reviews[0]!;
  const deps = { clock: () => new Date(), pool: fixture.pool, access: fixture.access, routeKey };
  const request = () => ({
    idempotencyKey: Bun.randomUUIDv7(),
    requestId: Bun.randomUUIDv7(),
    deadline: Date.now() + 30_000,
  });
  await softDeletePost(deps, await author(), { postId: written.value.itemId, reason: 'Withdraw review' }, request());
  await restorePost(deps, await author(), written.value.itemId, request());
  const restored = (await source.hydrate(partition, [written.value.threadId])).reviews[0]!;
  expect(restored.revisionId).toBe(before.revisionId);
  expect(restored.sourceVersion).not.toBe(before.sourceVersion);
  expect(await source.censusCoverage(partition)).toMatchObject({ installed: false, missing: 'population-cut' });
  expect(await source.count(partition)).toMatchObject({ unavailable: true });
  expect(await maintainReviewCensusBatch(partition, resumed.maintainCensus)).toMatchObject({ state: 'exhausted' });
  expect((await source.censusCoverage(partition)).generation).not.toBe(beforeRestoration.generation);
  expect(await source.count(partition)).toMatchObject({ total: 26, coverage: 'complete' });

  // Repair an already-exhausted generation without a domain publication. The
  // bounded coverage read must reject it even though there is no page to hydrate.
  const nativePosition = async () =>
    (await fixture.reader.query('SELECT position::text FROM core.partition WHERE partition_no=$1', [partition]))
      .rows[0]!.position;
  for (const repair of [
    [
      'UPDATE content.thread SET security_revision=security_revision+1 WHERE route=$1 AND thread_id=$2',
      [routeOf(written.value.threadId), written.value.threadId],
    ],
    [
      'UPDATE content.post SET security_revision=security_revision+1 WHERE route=$1 AND post_id=$2',
      [routeOf(written.value.itemId), written.value.itemId],
    ],
    [
      "UPDATE content.board SET visibility='protected',security_revision=security_revision+1 WHERE route=$1 AND board_id=$2",
      [board.route, board.board_id],
    ],
    [
      "UPDATE content.board SET visibility='published',security_revision=security_revision+1 WHERE route=$1 AND board_id=$2",
      [board.route, board.board_id],
    ],
    [
      "DELETE FROM content.review_discovery_dependency WHERE route=$1 AND thread_id=$2 AND gate_kind='context'",
      [routeOf(written.value.threadId), written.value.threadId],
    ],
  ] as const) {
    const previous = await source.censusCoverage(partition);
    const at = await nativePosition();
    await fixture.reader.query(repair[0], [...repair[1]]);
    expect(await nativePosition()).toBe(at);
    expect(await source.censusCoverage(partition)).toMatchObject({ installed: false, missing: 'population-cut' });
    expect(await source.count(partition)).toMatchObject({ unavailable: true });
    expect(await source.maintainCensus(partition)).toMatchObject({ state: 'changed', examined: 0 });
    expect((await source.censusCoverage(partition)).generation).not.toBe(previous.generation);
    expect(await maintainReviewCensusBatch(partition, source.maintainCensus)).toMatchObject({ state: 'exhausted' });
  }

  // A native projection repair need not publish a new domain position. Its source
  // row must still match after owner hydration before a census episode is retained.
  const observer = observeSql(fixture.pool);
  try {
    await source.pageWithCut(partition, null, 1);
    const statement = observer.records.find(
      ({ statement }) => statement.includes('AS "lifecycleState"') && statement.includes('LIMIT $5'),
    )!.statement;
    const barrier = observer.hold({ statement }, 'after');
    const pending = source.pageWithCut(partition, null, 1);
    try {
      await barrier.entered;
      await fixture.reader.query(
        'UPDATE content.thread SET security_revision=security_revision+1 WHERE route >= $1 AND route < $2',
        [partition * 16, (partition + 1) * 16],
      );
    } finally {
      barrier.release();
    }
    expect(await pending).toMatchObject({
      state: 'changed',
      missing: 'eligibility-dependency',
      reviews: [],
      next: null,
    });
  } finally {
    await observer.close();
  }
  expect(await source.pageWithCut(partition, null, 1)).not.toHaveProperty('census');
}, 60_000);

test('an empty census and a stale cut remain distinguishable from a complete zero total', async () => {
  const partition = 0xfed;
  const due = () => pendingReviewCensusHomes(fixture.pool, [partition], Date.now() + 30_000);
  expect(await due()).toEqual([partition]);
  expect(await source.maintainCensus(partition)).toMatchObject({ state: 'exhausted', examined: 0 });
  const before = await source.censusCoverage(partition);
  expect(await due()).toEqual([]);
  expect(before).toMatchObject({ state: 'preparing', installed: true, missing: 'empty-population' });
  expect(await source.count(partition)).toMatchObject({ unavailable: true });
  await fixture.reader.query(
    `UPDATE content.review_census_installation SET cut=jsonb_set(cut,'{homes}',
      (SELECT jsonb_agg(home-'projection') FROM jsonb_array_elements(cut->'homes') home)) WHERE route=$1`,
    [partition * 16],
  );
  const workId = newId(partition * 16);
  await fixture.reader.query(
    "INSERT INTO content.review_discovery_work(route,id,origin,scopes) VALUES ($1,$2,jsonb_build_object('partition',$3::integer,'epoch',1,'position','1','eventIndex',0,'id',$2::uuid,'type','com.rezics.subject.revised.v1'),jsonb_build_array(jsonb_build_object('kind','subject','id',$2::uuid)))",
    [partition * 16, workId, partition],
  );
  try {
    const missing = partition - 1;
    expect(await pendingReviewCensusHomes(fixture.pool, [partition, missing], Date.now() + 30_000)).toEqual([missing]);
    expect(await refreshEmptyReviewCensusHomes(fixture.pool, [partition, missing], Date.now() + 30_000)).toEqual([
      partition,
      missing,
    ]);
    expect(await source.maintainCensus(partition)).toMatchObject({ state: 'preparing', examined: 0 });
  } finally {
    await fixture.reader.query('DELETE FROM content.review_discovery_work WHERE route=$1 AND id=$2', [
      partition * 16,
      workId,
    ]);
  }
  expect(await due()).toEqual([partition]);
  expect(await source.censusCoverage(partition)).toMatchObject({ installed: false, missing: 'population-cut' });
  expect(await source.maintainCensus(partition)).toMatchObject({ state: 'changed', examined: 0 });
  expect((await source.censusCoverage(partition)).generation).not.toBe(before.generation);
  expect(await source.maintainCensus(partition)).toMatchObject({ state: 'exhausted', examined: 0 });
  await fixture.reader.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [partition]);
  try {
    expect(await due()).toEqual([partition]);
    expect(await source.censusCoverage(partition)).toMatchObject({ state: 'unavailable', installed: false });
  } finally {
    await fixture.reader.query("UPDATE core.partition SET write_state='active' WHERE partition_no=$1", [partition]);
  }
  expect(await source.count(partition)).toMatchObject({ unavailable: true });
});

test('a real scheduled round renews eight empty cuts with one durable step and keeps raced owners due', async () => {
  const homes = Array.from({ length: 8 }, (_, index) => 0xa60 + index);
  for (const home of homes)
    expect(await source.maintainCensus(home)).toMatchObject({ state: 'exhausted', examined: 0 });
  const read = async () =>
    (
      await fixture.reader.query(
        'SELECT generation,revision::text FROM content.review_census_installation WHERE route=ANY($1::integer[]) ORDER BY route',
        [homes.map((home) => home * 16)],
      )
    ).rows;
  const before = await read();
  const advance = (chosen: number[]) =>
    fixture.reader.query('UPDATE core.partition SET position=position+1 WHERE partition_no=ANY($1::integer[])', [
      chosen,
    ]);
  await advance(homes);
  const observer = observeSql(fixture.pool);
  const home = homes[0]!;
  try {
    // A native cut changes after the first, deliberately unlocked read.
    const barrier = observer.hold(
      { statement: 'SELECT partition_no FROM core.partition WHERE partition_no=$1 FOR SHARE' },
      'before',
    );
    const pending = refreshEmptyReviewCensusHomes(fixture.pool, [home], Date.now() + 30_000);
    try {
      await barrier.entered;
      await advance([home]);
    } finally {
      barrier.release();
    }
    expect(await pending).toEqual([home]);
    expect(await read()).toEqual(before);
  } finally {
    await observer.close();
  }
  const url = process.env.DATABASE_URL!;
  const client = await createWorkClient(url);
  const queue = 'review-census-test';
  const workflowID = crypto.randomUUID();
  const env = {
    KERNEL_ROUTE_KEY: Buffer.from(routeKey).toString('base64url'),
    KERNEL_SESSION_KEYS: '1:' + Buffer.from(tokens.keys.get(1)!).toString('base64url'),
    AUTH_ISSUER: 'https://issuer.test',
    AUTH_AUDIENCE: 'https://kernel.test',
    AUTH_JWKS_URL: 'https://issuer.test/jwks',
  };
  registerReviewCensusWork({ pool: fixture.pool, clock: () => new Date(), env }, fixture.access, homes);
  try {
    DBOS.setConfig({
      name: WORK_APPLICATION,
      systemDatabaseUrl: url,
      systemDatabaseSchemaName: 'dbos',
      runMigrations: false,
      logLevel: 'error',
    });
    await client.registerQueue(queue);
    await DBOS.launch();
    const sweep = await client.enqueue(
      { queueName: queue, workflowName: REVIEW_CENSUS_WORKFLOW, workflowID },
      new Date(),
      null,
    );
    await sweep.getResult({ pollingIntervalMs: 20 });
    const steps = await client.listWorkflowSteps(workflowID);
    expect(steps?.filter((step) => step.name === 'content.review-census.group-page')).toHaveLength(1);
    expect(
      (
        await fixture.reader.query('SELECT count(*)::int AS n FROM dbos.workflow_status WHERE parent_workflow_id=$1', [
          workflowID,
        ])
      ).rows[0]!.n,
    ).toBe(0);
    const after = await read();
    for (let i = 0; i < homes.length; i++) {
      expect(after[i]!.generation).not.toBe(before[i]!.generation);
      expect(BigInt(after[i]!.revision)).toBe(BigInt(before[i]!.revision) + 2n);
      expect(await source.censusCoverage(homes[i]!)).toMatchObject({ installed: true, missing: 'empty-population' });
    }
    expect(await pendingReviewCensusHomes(fixture.pool, homes, Date.now() + 30_000)).toEqual([]);
  } finally {
    await DBOS.shutdown({ deregister: true });
    await client.close();
  }
}, 60_000);
