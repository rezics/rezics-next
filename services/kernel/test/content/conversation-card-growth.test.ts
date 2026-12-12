import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { completedFrontiers, seedActivityFrontiers, seedRetiredFrontiers } from './support/activity-history.ts';
import { fromPlainText } from '@rezics/document';
import { createSubjectThreadEffect } from '../../src/content/subject-thread-index.ts';
import {
  createConversationActivityEffect,
  repairConversationActivityPage,
} from '../../src/content/conversation-activity.ts';
import type { Envelope } from '../../src/events/log.ts';
import { deliverThread } from './support/feed-delivery.ts';
import { exerciseSubjectWatches } from './support/subject-watch-page.ts';
import watches from '../../src/content/watch-selected.sql';
import { validateContentDocument } from '../../src/content/document.ts';
import { threadTarget } from '../../src/content/commands.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import {
  captureWithFoldedCost as captureDatabase,
  costOf,
  openGrowthDatabase,
  type CostFoldedCapture as Capture,
  type GrowthDatabase,
} from '../support/growth.ts';
import { catalogStatementBound, isControlStatement } from '../support/growth-cost.ts';
import { growthByteViolations } from '../support/growth-bound.ts';
import { RankingWorld, requireStatus, type RankedThread } from './board-ranking-native-convergence-fixture.ts';
import { createReactionRelayBase } from './reaction-relay-convergence-fixture.ts';

const scales = [256, 1024, 4096] as const;
const pageSize = 20;
// Personal Home reserves six Continue, seven Discover and seven Following slots.
const homeWidth = 7;
const staleContinuationRows = 65;
const adjacentRows = 4096;
const axes = [
  'unrelated-content',
  'selected-history',
  'account-authority',
  'repair-backlog',
  'other-follows',
  'watch-history',
] as const;
type Axis = (typeof axes)[number];
type Population = {
  subjectIds: string[];
  threadIds: string[];
  postIds: string[];
  revisionIds: string[];
  historyPostIds: string[];
  transactionIds: string[];
  boardIds: string[];
};
type PageMeasurement = {
  homeRequestBytes: number;
  followingRequestBytes: number;
  subjectRequestBytes: number;
  admittedBytes: number;
  retainedUtf8Bytes: number;
  materializedUtf8Bytes: number;
  serializedUtf8Bytes: number;
  snapshotReads: number;
  poolQueries: number;
  poolRequestBytes: number;
  poolResponseBytes: number;
  backendCount: number;
  runnerQueries: number;
  runnerRows: number;
  runnerBlocks: number;
  jsonStringifies: number;
  jsonSerializedUtf8: number;
  jsonParses: number;
  jsonParsedUtf8: number;
  homeKeys: string;
  followingKeys: string;
  subjectKeys: string;
  representedHomes: string;
};
type Sample = {
  scale: number;
  capture: Capture;
  cost: ReturnType<typeof costOf>;
  measurement: PageMeasurement;
};

let database: GrowthDatabase;
let base: Awaited<ReturnType<typeof createReactionRelayBase>>;
let world: RankingWorld;
let boardId = '';
let subjectId = '';
let subjectRoute = 0;
let realmId = '';
let contentRoute = 0;
let sourceRoute = 0;
let selected: RankedThread[] = [];
let selectedThreadIds: string[] = [];
let representedHomePartitions: number[] = [];
let activityAt = '';
let staleThreadIds: string[] = [];
let project: (envelopes: readonly Envelope[]) => Promise<void>;

// Reads outside a command can use PostgreSQL time. Creating grants at future
// instants would change the active authority population during the measurement.
async function commandTime() {
  const { rows } = await database.admin.query<{ at: string }>(
    "SELECT date_trunc('milliseconds', clock_timestamp())::text AS at",
  );
  return new Date(rows[0]!.at).toISOString();
}

beforeAll(async () => {
  base = await createReactionRelayBase();
  database = await openGrowthDatabase(base.system.database.pool.options.connectionString!);

  // Keep HTTP, Access and Content on the growth pool so the full route is charged.
  const authenticate = base.system.access.authenticate;
  base.system.access.authenticate = (token, context) => authenticate(token, { ...context, pool: database.pool });
  world = new RankingWorld(base, database.pool);
  await world.time(await commandTime());
  boardId = base.mainTarget.boardId;
  realmId = base.mainTarget.realmId;
  contentRoute = routeOf(boardId)!;
  for (const group of ['personal_library', 'reading_progress', 'search'])
    await world.command('POST', `/v1/platform/exposure/${group}:open`, undefined, base.governance, 200);
  const createdSubject = await world.command('POST', '/v1/subjects', {
    type: 'wd:Q95074',
    labels: { en: 'Discussion character' },
  });
  subjectId = createdSubject.subject.id;
  subjectRoute = routeOf(subjectId)!;
  await world.command('POST', `/v1/realms/${realmId}/publications`, { subjectId });
  await world.command('PUT', `/v1/follows/${realmId}`, undefined, base.other, 200);

  const keys = Array.from({ length: 40 }, () => randomUUID());
  const targets = keys.map((key) => threadTarget(world.base.system.routeKey, world.base.author.accountId, key));
  const partitions = [...new Set(targets.map((target) => partitionOf(target.route)))];
  // Deliver the committed openings to one inbox and project only the two native
  // consumers read here. No unrelated runner traffic overlaps a capture.
  const effects = [createConversationActivityEffect(database.pool), createSubjectThreadEffect(database.pool)];
  project = async (envelopes) => {
    for (const { events } of envelopes)
      for (const event of events)
        for (const effect of effects) if (effect.types.includes(event.type)) await effect.run(event);
  };

  for (let ordinal = 0; ordinal < keys.length; ordinal++) {
    const key = keys[ordinal]!;
    const target = targets[ordinal]!;
    await world.time(await commandTime());
    const created = await world.capture(partitionOf(target.route), () =>
      world.command(
        'POST',
        '/v1/threads',
        {
          title: `Conversation card ${ordinal + 1}`,
          body: fromPlainText(`Opening contribution ${ordinal + 1}`),
          licence: 'CC0-1.0',
          subjectIds: [subjectId],
          placeId: realmId,
          visibility: 'published',
        },
        world.base.author,
        201,
        key,
      ),
    );
    await project(created.envelopes);
    const thread = created.value.thread;
    await deliverThread(base, realmId, thread.id);
    selected.push({
      id: thread.id,
      postId: thread.firstPost.id,
      boardId,
      createdAt: thread.createdAt,
      activityAt: thread.createdAt,
      score: 0,
      reactions: {},
    });
  }
  selectedThreadIds = selected.map(({ id }) => id);
  representedHomePartitions = [...new Set(selected.slice(-pageSize).map(({ id }) => partitionOf(routeOf(id)!)))].sort(
    (left, right) => left - right,
  );

  const startThread = selected.at(-1)!;
  await world.command('PUT', `/v1/threads/${startThread.id}/watch`, undefined, base.author, 204);
  sourceRoute = routeOf(startThread.id)!;
  const firstReply = await world.reply(startThread, world.base.author, await commandTime());
  await project(firstReply.envelopes);
  const secondReply = await world.reply(startThread, world.base.author, await commandTime());
  await project(secondReply.envelopes);
  activityAt = secondReply.value.post.createdAt;
  const authority = await database.admin.query<{ roles: number; future: number }>(
    `SELECT count(*)::int AS roles,
      count(*) FILTER (WHERE lower(valid) > statement_timestamp())::int AS future
     FROM access.resource_role_grant WHERE resource_id = ANY($1::uuid[])`,
    [[subjectId, boardId, realmId, ...selected.flatMap(({ id, postId }) => [id, postId])]],
  );
  expect(authority.rows[0]!.roles).toBeGreaterThan(0);
  expect(authority.rows[0]!.future).toBe(0);
  if (process.env.REZICS_DISCUSSION_TIMING === '1')
    console.info('conversation-authority', JSON.stringify(authority.rows[0]));

  for (const partition of partitions) {
    for (let page = 0; ; page++) {
      if (page === 50) throw new Error('Native conversation activity repair did not converge');
      const result = await repairConversationActivityPage(database.pool, partition, Date.now() + 30_000);
      if (result.kind === 'idle') break;
    }
  }
}, 300_000);

afterAll(async () => {
  try {
    if (staleThreadIds.length)
      await database?.admin.query('DELETE FROM content.subject_thread WHERE route=$1 AND thread_id=ANY($2::uuid[])', [
        subjectRoute,
        staleThreadIds,
      ]);
  } finally {
    try {
      await database?.close();
    } finally {
      await base?.system.close();
    }
  }
});

function utf8Json(value: unknown, stringify: typeof JSON.stringify): number {
  const text = stringify(value);
  return typeof text === 'string' ? Buffer.byteLength(text, 'utf8') : 0;
}

async function withJsonMeter<T>(operation: (stringify: typeof JSON.stringify) => Promise<T>) {
  const meter = { stringifies: 0, serializedUtf8: 0, parses: 0, parsedUtf8: 0 };
  const originalStringify = JSON.stringify;
  const originalParse = JSON.parse;
  Object.defineProperty(JSON, 'stringify', {
    configurable: true,
    writable: true,
    value: (value: unknown, replacer?: unknown, space?: unknown) => {
      const text = originalStringify(value as never, replacer as never, space as never);
      if (typeof text === 'string') {
        meter.stringifies++;
        meter.serializedUtf8 += Buffer.byteLength(text, 'utf8');
      }
      return text;
    },
  });
  Object.defineProperty(JSON, 'parse', {
    configurable: true,
    writable: true,
    value: (text: string, reviver?: unknown) => {
      meter.parses++;
      meter.parsedUtf8 += Buffer.byteLength(text, 'utf8');
      return originalParse(text, reviver as never);
    },
  });
  try {
    return { value: await operation(originalStringify), meter };
  } finally {
    Object.defineProperty(JSON, 'stringify', { configurable: true, writable: true, value: originalStringify });
    Object.defineProperty(JSON, 'parse', { configurable: true, writable: true, value: originalParse });
  }
}

function activityFor(item: { summary?: Record<string, any> }): Record<string, any> | undefined {
  return item.summary?.conversationActivity;
}

function assertCurrentActivity(value: Record<string, any> | undefined, count: number): void {
  expect(value).toMatchObject({
    state: 'current',
    cohort: 'public',
    count: { kind: 'exact', value: count },
    lastActivityAt: activityAt,
  });
}

function feedPath(stream: 'home' | 'following') {
  return `/v1/feedItems?stream=${stream}&kind=thread&limit=${pageSize}`;
}

async function readFeed(stream: 'home' | 'following') {
  const result = await world.call('GET', feedPath(stream), {
    bearer: world.base.other.bearer,
  });
  requireStatus(result, 200);
  if (result.value === null) throw new Error('Feed response omitted its page');
  expect(result.value.sources.following).toBe('ready');
  expect(result.response.headers.get('cache-control')).toBe('private, no-store');
  return { ...result, value: result.value };
}

async function readSubject(limit: number, cursor?: string) {
  const query = new URLSearchParams({ place: realmId, kind: 'discussion', limit: String(limit) });
  if (cursor !== undefined) query.set('cursor', cursor);
  const result = await world.call('GET', `/v1/subjects/${subjectId}/threads?${query}`, {
    bearer: world.base.author.bearer,
  });
  requireStatus(result, 200);
  if (result.value === null) throw new Error('Subject thread response omitted its page');
  return { ...result, value: result.value };
}

async function addSparseSubjectRows(): Promise<string[]> {
  const stale = Array.from({ length: staleContinuationRows }, () => newId(sourceRoute));
  const staleRoute = stale.map((id) => routeOf(id)!);
  // Tie the stale records just after the first page, ahead of every
  // remaining candidate. Their thread IDs determine the cursor order.
  const boundary = selected.length - pageSize;
  const gapAt = Date.parse(selected[boundary]!.createdAt) - 1;
  expect(gapAt).toBeGreaterThan(Date.parse(selected[boundary - 1]!.createdAt));
  const staleAt = stale.map(() => new Date(gapAt).toISOString());
  await database.admin.query(
    `INSERT INTO content.subject_thread
       (route, subject_id, thread_route, thread_id, place_id, kind, last_activity_at, source_epoch, source_position)
     SELECT $1, $2, item.thread_route, item.thread_id, $3, 'discussion', item.last_activity_at, 1, item.ordinal
       FROM unnest($4::integer[], $5::uuid[], $6::timestamptz[]) WITH ORDINALITY
         AS item(thread_route, thread_id, last_activity_at, ordinal)`,
    [subjectRoute, subjectId, realmId, staleRoute, stale, staleAt],
  );
  return stale;
}

function makePopulation(): Population {
  const limit = scales.at(-1)!;
  return {
    subjectIds: Array.from({ length: limit }, () => newId(subjectRoute)),
    threadIds: Array.from({ length: limit }, () => newId(contentRoute)),
    postIds: Array.from({ length: limit }, () => newId(contentRoute)),
    revisionIds: Array.from({ length: limit }, () => newId(contentRoute)),
    historyPostIds: Array.from({ length: limit }, () => newId(sourceRoute)),
    transactionIds: Array.from({ length: limit }, () => randomUUID()),
    boardIds: Array.from({ length: limit }, () => newId(contentRoute)),
  };
}

// A handful of rows fits on a heap page and favors a sequential scan. Keep
// another reader's inventory and expired role assignments fixed at every scale.
async function seedAdjacentRows(population: Population) {
  const readerRoute = routeOf(world.base.other.accountId)!;
  const neighbor = newId(readerRoute);
  const neighboringBoard = newId(routeOf(boardId)!);
  const targets = population.subjectIds.slice(0, adjacentRows);
  await database.admin.query(
    `INSERT INTO library.follow
       (route, account_id, target_id, target_type, state, reason, created_at, updated_at, transaction_id)
     SELECT $1, $2, item.target_id, 'subject', 'following', 'explicit',
            '2000-01-01T00:00:00Z', '2000-01-01T00:00:00Z', item.transaction_id
       FROM unnest($3::uuid[], $4::uuid[]) AS item(target_id, transaction_id)`,
    [readerRoute, neighbor, targets, population.transactionIds.slice(0, targets.length)],
  );
  await database.admin.query(
    `INSERT INTO access.resource_role_grant
       (route, resource_id, subject_id, grant_role, valid, transaction_id)
     SELECT $1, $2, item.subject_id, 'fixture.reader', '[2020-01-01T00:00:00Z,2020-01-02T00:00:00Z)', item.transaction_id
       FROM unnest($3::uuid[], $4::uuid[]) AS item(subject_id, transaction_id)`,
    [routeOf(neighboringBoard), neighboringBoard, targets, population.transactionIds.slice(0, targets.length)],
  );
  await database.admin.query('ANALYZE access.resource_role_grant');
  // A popular thread on this exact route should not require walking other subscribers.
  const watcherRoute = routeOf(world.base.author.accountId)!;
  await database.admin.query(
    `INSERT INTO content.thread_watch (route, thread_id, watcher_account_id, watch_id, created_at)
     SELECT $1, $2, item.watcher, item.id, '2000-01-01T00:00:00Z'
     FROM unnest($3::uuid[], $4::uuid[]) AS item(watcher,id)`,
    [watcherRoute, selected.at(-1)!.id, targets.map(() => newId(watcherRoute)), targets.map(() => newId(watcherRoute))],
  );
}

async function grow(axis: Axis, population: Population, start: number, scale: number): Promise<void> {
  const ids = population.threadIds.slice(start, scale);
  const posts = population.postIds.slice(start, scale);
  const revisions = population.revisionIds.slice(start, scale);
  const transactions = population.transactionIds.slice(start, scale);
  if (axis === 'unrelated-content') {
    const document = validateContentDocument({
      body: fromPlainText('Unrelated growth revision'),
      licence: 'CC0-1.0',
      subjectIds: [subjectId],
    });
    const client = await database.admin.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO content.thread
           (route, thread_id, author_account_id, board_id, title, visibility, security_revision,
            recorded_transaction_id, created_at, published_at, publication_place_id, first_post_id)
         SELECT $1, item.thread_id, $2, $3, 'Unrelated growth thread', 'published', 1,
                item.transaction_id, $4, $4, $8, item.post_id
           FROM unnest($5::uuid[], $6::uuid[], $7::uuid[]) AS item(thread_id, transaction_id, post_id)`,
        [contentRoute, world.base.author.accountId, boardId, '2020-01-01T00:00:00Z', ids, transactions, posts, realmId],
      );
      await client.query(
        `INSERT INTO content.post
         (route, thread_id, post_id, author_account_id, head_revision_id, visibility, security_revision, recorded_transaction_id, created_at)
       SELECT $1, item.thread_id, item.post_id, $2, item.revision_id, 'published', 1, item.transaction_id, $3
         FROM unnest($4::uuid[], $5::uuid[], $6::uuid[], $7::uuid[]) AS item(thread_id, post_id, revision_id, transaction_id)`,
        [contentRoute, world.base.author.accountId, '2020-01-01T00:00:00Z', ids, posts, revisions, transactions],
      );
      await client.query(
        `INSERT INTO content.revision
         (route, thread_id, post_id, revision_id, body, body_sha256, search_text, licence, subject_ids,
          board_id, availability, recorded_transaction_id)
       SELECT $1, item.thread_id, item.post_id, item.revision_id, $8::bytea, $9::bytea, $10::text,
              'CC0-1.0', ARRAY[$3::uuid], $2, 'available', item.transaction_id
         FROM unnest($4::uuid[], $5::uuid[], $6::uuid[], $7::uuid[]) AS item(thread_id, post_id, revision_id, transaction_id)`,
        [
          contentRoute,
          boardId,
          subjectId,
          ids,
          posts,
          revisions,
          transactions,
          Buffer.from(document.canonicalBytes),
          Buffer.from(document.sha256, 'hex'),
          document.searchText,
        ],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    await database.admin.query(
      `INSERT INTO content.subject_thread
         (route, subject_id, thread_route, thread_id, place_id, kind, last_activity_at, source_epoch, source_position)
       SELECT $1, $2, $3, item.thread_id, $4, 'discussion', '2020-01-01T00:00:00Z', 1, item.ordinal
         FROM unnest($5::uuid[]) WITH ORDINALITY AS item(thread_id, ordinal)`,
      [subjectRoute, subjectId, contentRoute, realmId, ids],
    );
  } else if (axis === 'selected-history') {
    await database.admin.query(
      `INSERT INTO content.conversation_activity_episode
         (route, post_id, thread_id, opening, contributed_at, native_eligible, security_revision, source_epoch, source_position)
       SELECT $1, item.post_id, $2, false,
              CASE WHEN item.ordinal % 2 = 0 THEN TIMESTAMPTZ '2020-01-01T00:00:00Z' + item.ordinal * INTERVAL '1 second' END,
              false, 1, 1, item.ordinal
         FROM unnest($3::uuid[]) WITH ORDINALITY AS item(post_id, ordinal)`,
      [sourceRoute, selected.at(-1)!.id, population.historyPostIds.slice(start, scale)],
    );
  } else if (axis === 'account-authority') {
    await database.admin.query(
      `INSERT INTO access.resource_grant
         (route, resource_id, subject_id, subject_role, action, valid, transaction_id)
       SELECT $1, $2, item.subject_id, '', 'board:read', '[2020-01-01T00:00:00Z,2020-01-02T00:00:00Z)', item.transaction_id
         FROM unnest($3::uuid[], $4::uuid[]) AS item(subject_id, transaction_id)`,
      [routeOf(boardId), boardId, ids, transactions],
    );
  } else if (axis === 'watch-history') {
    const watcher = world.base.author.accountId;
    const watcherRoute = routeOf(watcher)!;
    await database.admin.query(
      `INSERT INTO content.thread_watch (route, thread_id, watcher_account_id, watch_id, created_at)
       SELECT $1, item.thread_id, $2, item.id, '2000-01-01T00:00:00Z'
       FROM unnest($3::uuid[], $4::uuid[]) AS item(thread_id,id)`,
      [watcherRoute, watcher, ids, ids.map(() => newId(watcherRoute))],
    );
  } else if (axis === 'other-follows') {
    const reader = world.base.other.accountId;
    await database.admin.query(
      `INSERT INTO library.follow
         (route, account_id, target_id, target_type, state, reason, created_at, updated_at, transaction_id)
       SELECT $1, $2, item.target_id, 'subject', 'following', 'explicit',
              '2000-01-01T00:00:00Z', '2000-01-01T00:00:00Z', item.transaction_id
         FROM unnest($3::uuid[], $4::uuid[]) AS item(target_id, transaction_id)`,
      [routeOf(reader), reader, population.subjectIds.slice(start, scale), transactions],
    );
  } else {
    if (start === 0) await seedRetiredFrontiers(database.admin, contentRoute);
    await seedActivityFrontiers(database.admin, contentRoute, population.boardIds.slice(start, scale), false);
  }
  if (axis === 'unrelated-content')
    await database.admin.query('ANALYZE content.thread, content.post, content.revision, content.subject_thread');
  else if (axis === 'selected-history') await database.admin.query('ANALYZE content.conversation_activity_episode');
  else if (axis === 'account-authority') await database.admin.query('ANALYZE access.resource_grant');
  else if (axis === 'other-follows') await database.admin.query('ANALYZE library.follow');
  else if (axis === 'watch-history') await database.admin.query('ANALYZE content.thread_watch');
  else await database.admin.query('ANALYZE content.conversation_activity_board_frontier');
}

function planNodes(value: unknown): Record<string, unknown>[] {
  const nodes: Record<string, unknown>[] = [];
  const visit = (item: unknown): void => {
    if (Array.isArray(item)) {
      for (const child of item) visit(child);
    } else if (typeof item === 'object' && item !== null) {
      const record = item as Record<string, unknown>;
      if (typeof record['Node Type'] === 'string') nodes.push(record);
      for (const child of Object.values(record)) visit(child);
    }
  };
  visit(value);
  return nodes;
}

function plansFor(capture: Capture, statements: readonly number[]) {
  const plans = capture.retainedForegroundPlans.filter(
    (plan) => plan.owner !== undefined && statements.includes(plan.owner),
  );
  expect(new Set(plans.map((plan) => plan.owner))).toEqual(new Set(statements));
  return plans.map(({ document }) => planNodes(document));
}

function assertIndexedSnapshots(capture: Capture): void {
  for (const [relation, key] of [
    ['conversation_activity_episode', 'thread_id'],
    ['conversation_activity_board_frontier', 'board_id'],
  ] as const) {
    const snapshotStatements = capture.statements.flatMap((sql, statement) =>
      sql.includes('content.' + relation) ? [statement] : [],
    );
    expect(snapshotStatements.length).toBeGreaterThanOrEqual(4);
    const plans = plansFor(capture, snapshotStatements);
    expect(plans.length).toBeGreaterThanOrEqual(4);
    for (const nodes of plans) {
      const indexed = nodes.some((node) => {
        const condition = String(node['Index Cond'] ?? '');
        return (
          String(node['Relation Name'] ?? '').includes(relation) &&
          /Index/.test(String(node['Node Type'])) &&
          /route/i.test(condition) &&
          condition.includes(key)
        );
      });
      expect(indexed, 'each selected and confirmed snapshot uses a full indexed ' + key + ' key').toBe(true);
    }
  }

  const followChecks = capture.statements.flatMap((sql, statement) =>
    /FROM\s+library\.follow\b/i.test(sql) && /target_id\s*=\s*ANY/i.test(sql) ? [statement] : [],
  );
  expect(followChecks.length).toBeGreaterThan(0);
  const followPlans = plansFor(capture, followChecks);
  expect(followPlans.length).toBeGreaterThan(0);
  for (const nodes of followPlans) {
    expect(
      nodes.some((node) => {
        const condition = String(node['Index Cond'] ?? '');
        return (
          /Index/.test(String(node['Node Type'])) &&
          /route/i.test(condition) &&
          /account_id/i.test(condition) &&
          /target_id/i.test(condition)
        );
      }),
      'current viewer support uses indexed target keys',
    ).toBe(true);
  }

  const watchKeys = capture.statements.flatMap((sql, index) => (sql === watches.sql ? [index] : []));
  expect(watchKeys).toHaveLength(2);
  for (const nodes of plansFor(capture, watchKeys)) {
    if (process.env.REZICS_DISCUSSION_TIMING === '1') {
      console.info(
        'conversation-watch-plan',
        JSON.stringify(
          nodes
            .filter((node) => node['Relation Name'] === 'thread_watch')
            .map((node) => ({
              index: node['Index Name'],
              kind: node['Node Type'],
              loops: node['Actual Loops'],
              rows: node['Actual Rows'],
              removed: node['Rows Removed by Filter'] ?? 0,
              route: /route/.test(String(node['Index Cond'])),
              thread: /thread_id/.test(String(node['Index Cond'])),
              viewer: /watcher_account_id/.test(String(node['Index Cond'])),
            })),
        ),
      );
    }
    expect(
      nodes.some((node) => {
        const condition = String(node['Index Cond'] ?? '');
        return (
          node['Relation Name'] === 'thread_watch' &&
          node['Index Name'] === 'thread_watch_identity_key' &&
          node['Actual Loops'] === pageSize &&
          /Index/.test(String(node['Node Type'])) &&
          /route/.test(condition) &&
          /thread_id/.test(condition) &&
          /watcher_account_id/.test(condition)
        );
      }),
      'both private watch observations use the full identity index',
    ).toBe(true);
  }

  const subjectPageStatements = capture.statements.flatMap((sql, statement) =>
    /(?:FROM|JOIN)\s+content\.subject_thread\b/i.test(sql) ? [statement] : [],
  );
  expect(subjectPageStatements.length).toBeGreaterThan(0);
  const subjectPlans = plansFor(capture, subjectPageStatements);
  expect(subjectPlans.length).toBeGreaterThan(0);
  expect(
    subjectPlans.every((nodes) =>
      nodes.some((node) => {
        const condition = String(node['Index Cond'] ?? '');
        return (
          String(node['Relation Name'] ?? '').includes('subject_thread') &&
          /Index/.test(String(node['Node Type'])) &&
          /subject_id/i.test(condition) &&
          /place_id/i.test(condition)
        );
      }),
    ),
    'each complete Subject candidate page uses its selected subject and place index',
  ).toBe(true);
}

// These are ceilings for this three-request fixture, including first use,
// not per-route budgets. The growth assertions below are tighter on each axis.
function assertRawCosts(capture: Capture) {
  const { cost } = capture;
  const catalog = catalogStatementBound(capture);
  expect(cost.catalogStatements).toBe(catalog.catalogStatements);
  expect(catalog.catalogStatements).toBeLessThanOrEqual(catalog.allowedStatements);
  expect(capture.statements.length).toBeLessThanOrEqual(4096);
  expect(cost.rows).toBeLessThanOrEqual(65536);
  expect(cost.blocks).toBeLessThanOrEqual(65536);
  expect(cost.requestBytes).toBeLessThanOrEqual(4 * 1024 * 1024);
  expect(cost.responseBytes).toBeLessThanOrEqual(1024 * 1024);
  expect(capture.statementErrors.every((error) => error === null)).toBe(true);
}

// Compare the full multiset of application statements, independent of
// asynchronous execution order. Bill native schema probes and control traffic
// separately, including every byte of prepared-statement setup.
function statementShape(capture: Capture) {
  const catalog = new Set(capture.foregroundOccurrences.filter((row) => row.catalogOnly).map((row) => row.index));
  const texts = capture.statements.filter((text, index) => !catalog.has(index) && !isControlStatement(text));
  expect(texts.length).toBe(capture.cost.statements);
  return createHash('sha256').update(JSON.stringify(texts.sort())).digest('hex');
}

function selectedPlan(sql: string) {
  return /\bcontent\.(?:conversation_activity_episode|conversation_activity_board_frontier|subject_thread|thread_watch)\b|\blibrary\.follow\b/i.test(
    sql,
  );
}

function applicationShape({ measurement, capture }: Sample) {
  const {
    poolQueries,
    poolRequestBytes,
    poolResponseBytes,
    jsonStringifies,
    jsonSerializedUtf8,
    jsonParses,
    jsonParsedUtf8,
    ...application
  } = measurement;
  expect(poolQueries).toBe(capture.statements.length);
  expect(poolRequestBytes).toBe(capture.cost.requestBytes);
  expect(poolResponseBytes).toBe(capture.cost.responseBytes);
  expect(jsonStringifies).toBeLessThanOrEqual(16384);
  expect(jsonParses).toBeLessThanOrEqual(1024);
  expect(jsonSerializedUtf8).toBeLessThanOrEqual(16 * 1024 * 1024);
  expect(jsonParsedUtf8).toBeLessThanOrEqual(512 * 1024);
  return {
    ...application,
    statements: statementShape(capture),
    selectedBytes: capture.statements
      .flatMap((sql, index) =>
        selectedPlan(sql) ? [`${capture.requestBytes[index]}/${capture.responseBytes[index]}`] : [],
      )
      .sort(),
    nativeQueries: poolQueries - capture.cost.catalogStatements,
  };
}

function assertBoundedGrowth(axis: Axis, samples: readonly Sample[]): void {
  expect(samples.map(({ scale }) => scale)).toEqual([...scales]);
  const first = samples[0]!;
  const shape = applicationShape(first);
  // Protocol bytes include variable-precision native timestamps, connection
  // preparation and JWT parsing on cache expiry. Retain their complete totals
  // and apply the native constant-byte checks as well as absolute ceilings.
  const bounds = { requestBytes: 'constant', responseBytes: 'constant' } as const;
  expect(growthByteViolations(samples, bounds), axis + ' database bytes').toEqual([]);
  const json = samples.map(({ scale, cost, measurement }) => ({
    scale,
    cost: { ...cost, requestBytes: measurement.jsonSerializedUtf8, responseBytes: measurement.jsonParsedUtf8 },
  }));
  expect(growthByteViolations(json, bounds), axis + ' application JSON bytes').toEqual([]);
  for (const sample of samples.slice(1)) {
    expect(sample.cost.statements, `${axis}: SQL statement count`).toBe(first.cost.statements);
    expect(sample.cost.controlStatements, `${axis}: transaction/control work`).toBe(first.cost.controlStatements);
    expect(applicationShape(sample), axis + ' application payloads, keys and SQL').toEqual(shape);
    expect(sample.cost.rows, `${axis}: examined rows`).toBeLessThanOrEqual(first.cost.rows + 24);
    const roles = sample.cost.relations['access.resource_role_grant']!;
    expect(roles.rows).toBeCloseTo(first.cost.relations['access.resource_role_grant']!.rows, 6);
    expect(roles.sequentialScans).toBe(0);
    expect(sample.cost.blocks, `${axis}: examined blocks`).toBeLessThanOrEqual(first.cost.blocks + 36);
    expect(sample.cost.backgroundStatements ?? 0, `${axis}: background runner statements`).toBe(
      first.cost.backgroundStatements ?? 0,
    );
    expect(sample.cost.backgroundRows ?? 0, `${axis}: background runner rows`).toBe(first.cost.backgroundRows ?? 0);
    expect(sample.cost.backgroundBlocks ?? 0, `${axis}: background runner blocks`).toBe(
      first.cost.backgroundBlocks ?? 0,
    );
    for (const name of [
      'content.conversation_activity_episode',
      'content.conversation_activity_board_frontier',
      'content.thread',
      'content.subject_thread',
      'content.thread_watch',
      'library.follow',
    ]) {
      expect(sample.cost.relations[name]?.rows, axis + ' rows for ' + name).toBe(first.cost.relations[name]?.rows);
    }
  }
}

async function readPages() {
  return {
    home: await readFeed('home'),
    following: await readFeed('following'),
    firstPage: await readSubject(pageSize),
  };
}

async function measureVisit(visit: number) {
  let sampled = false;
  const result = await captureDatabase(database, readPages, {
    includeBackends: true,
    retainForegroundPlan: (sql) => {
      if (sampled || visit !== 1 || !/FROM\s+access\.resource_role_grant/i.test(sql)) return false;
      sampled = true;
      return true;
    },
  });
  if (visit === 1 && process.env.REZICS_DISCUSSION_TIMING === '1') {
    const roles = result.capture.retainedForegroundPlans
      .flatMap(({ document }) => planNodes(document))
      .filter((node) => node['Relation Name'] === 'resource_role_grant');
    console.info(
      'conversation-role-plan',
      JSON.stringify(
        roles.map((node) => ({
          index: node['Index Name'],
          kind: node['Node Type'],
          keyed: /resource_id/.test(String(node['Index Cond'])),
          lowerBound: /lower/.test(String(node['Index Cond'])),
          loops: node['Actual Loops'],
          rows: node['Actual Rows'],
        })),
      ),
    );
  }
  const { cost } = result.capture;
  assertRawCosts(result.capture);
  if (process.env.REZICS_DISCUSSION_TIMING === '1')
    console.info(
      'conversation-first',
      JSON.stringify({
        visit,
        sql: result.capture.statements.length,
        application: cost.statements,
        control: cost.controlStatements,
        catalog: cost.catalogStatements,
        rows: cost.rows,
        blocks: cost.blocks,
        roleRows: cost.relations['access.resource_role_grant']?.rows,
        roleScans: cost.relations['access.resource_role_grant']?.sequentialScans,
        poolRequest: cost.requestBytes,
        poolResponse: cost.responseBytes,
        httpResponse: Object.values(result.value).reduce((sum, page) => sum + Buffer.byteLength(page.text), 0),
      }),
    );
  return result;
}

test.serial(
  'complete Home, Following and Subject conversation pages stay bounded across six independent histories',
  async () => {
    const cold = await measureVisit(0);
    const { home, following, firstPage } = cold.value;
    expect(home.value.feedItems).toHaveLength(homeWidth);
    expect(following.value.feedItems).toHaveLength(pageSize);
    const homeThread = home.value.feedItems.find((item: any) => item.key?.id === selected.at(-1)!.id);
    expect(homeThread).toBeDefined();
    assertCurrentActivity(activityFor(homeThread), 2);

    const preview = await readSubject(5);
    expect(preview.value.threads).toHaveLength(5);
    expect(preview.value.next).toEqual(expect.any(String));
    expect(firstPage.value.threads).toHaveLength(pageSize);
    expect(firstPage.value.next).toEqual(expect.any(String));
    const featured = firstPage.value.threads.find((entry: any) => entry.id === selected.at(-1)!.id);
    expect(featured?.card.comments).toMatchObject({
      state: 'current',
      cohort: 'public',
      count: { kind: 'exact', value: 2 },
      lastActivityAt: activityAt,
    });

    const sparseCursor = firstPage.value.next;
    staleThreadIds = await addSparseSubjectRows();
    const sparse = await readSubject(pageSize, sparseCursor);
    expect(sparse.value.threads).toHaveLength(15);
    expect(sparse.value.next).toEqual(expect.any(String));
    const final = await readSubject(pageSize, sparse.value.next);
    expect(final.value.threads).toHaveLength(5);
    expect(final.value.next).toBeNull();

    // Immutable revisions stay in this file's disposable database. Start each
    // relation at a realistic floor, then vary one population at a time.
    const population = makePopulation();
    await seedAdjacentRows(population);
    for (const axis of axes) await grow(axis, population, 0, scales[0]);
    // Charge the six fixed-population controls too. Their active grants
    // and permission work must stay stable from the first indexed read.
    let fixedRoles: number | undefined;
    for (let visit = 1; visit <= 6; visit++) {
      const current = await measureVisit(visit);
      expect(statementShape(current.capture)).toBe(statementShape(cold.capture));
      const roles = current.capture.cost.relations['access.resource_role_grant']!;
      fixedRoles ??= roles.rows;
      expect(roles.rows).toBeCloseTo(fixedRoles, 6);
      expect(roles.sequentialScans).toBe(0);
      for (const key of ['home', 'following', 'firstPage'] as const) {
        expect(Buffer.byteLength(current.value[key].text)).toBe(Buffer.byteLength(cold.value[key].text));
      }
    }
    for (const axis of axes) {
      const samples: Sample[] = [];
      let previous: number = scales[0];
      for (const scale of scales) {
        if (previous !== scale) await grow(axis, population, previous, scale);
        previous = scale;
        const pages = async (stringify: typeof JSON.stringify) => {
          const { home: homePage, following: followingPage, firstPage: subjectPage } = await readPages();
          expect(homePage.value.feedItems).toHaveLength(homeWidth);
          expect(followingPage.value.feedItems).toHaveLength(pageSize);
          expect(subjectPage.value.threads).toHaveLength(pageSize);
          const expectedKeys = selected
            .slice(-pageSize)
            .reverse()
            .map(({ id }) => id);
          const homeThreadKeys = homePage.value.feedItems
            .filter((item: any) => item.source === 'following' && item.key?.owner === 'content')
            .map((item: any) => item.key.id);
          const followingKeys = followingPage.value.feedItems.map((item: any) => item.key.id);
          expect(homeThreadKeys).toEqual(expectedKeys.slice(0, homeWidth));
          expect(followingKeys).toEqual(expectedKeys);
          assertCurrentActivity(activityFor(followingPage.value.feedItems[0]), 2);
          expect(subjectPage.value.threads.map((entry: any) => entry.id)).toEqual(expectedKeys);
          const currentHome = homePage.value.feedItems.find((item: any) => item.key?.id === selected.at(-1)!.id);
          const currentSubject = subjectPage.value.threads.find((entry: any) => entry.id === selected.at(-1)!.id);
          assertCurrentActivity(activityFor(currentHome), 2);
          expect(currentSubject?.card.comments).toMatchObject({
            state: 'current',
            cohort: 'public',
            count: { kind: 'exact', value: 2 },
            lastActivityAt: activityAt,
          });
          const homeRequestBytes = Buffer.byteLength(
            `GET https://content.test${feedPath('home')}\nauthorization: Bearer ${world.base.other.bearer}\n`,
            'utf8',
          );
          const followingRequestBytes = Buffer.byteLength(
            `GET https://content.test${feedPath('following')}\nauthorization: Bearer ${world.base.other.bearer}\n`,
            'utf8',
          );
          const subjectPath =
            `/v1/subjects/${subjectId}/threads?` +
            new URLSearchParams({ place: realmId, kind: 'discussion', limit: String(pageSize) }).toString();
          const subjectRequestBytes = Buffer.byteLength(
            `GET https://content.test${subjectPath}\nauthorization: Bearer ${world.base.author.bearer}\n`,
            'utf8',
          );
          const followingResponseBytes = Buffer.byteLength(followingPage.text, 'utf8');
          const homeResponseBytes = Buffer.byteLength(homePage.text, 'utf8');
          const subjectResponseBytes = Buffer.byteLength(subjectPage.text, 'utf8');
          const activityValues = {
            following: followingPage.value.feedItems.map((item: any) => item.summary?.conversationActivity),
            home: homePage.value.feedItems.map((item: any) => item.summary?.conversationActivity),
            subject: subjectPage.value.threads.map((entry: any) => entry.card?.comments),
          };
          const homeKeys = homePage.value.feedItems.map((item: any) => `${item.source}:${item.key?.id ?? item.id}`);
          const subjectKeys = subjectPage.value.threads.map((entry: any) => entry.id);
          const representedHomes = [
            ...new Set([
              ...[...homePage.value.feedItems, ...followingPage.value.feedItems]
                .filter((item: any) => item.key?.owner === 'content' && Number.isInteger(item.key.route))
                .map((item: any) => partitionOf(item.key.route)),
              ...subjectPage.value.threads
                .map((entry: any) => routeOf(entry.id))
                .filter((route: number | null): route is number => route !== null)
                .map(partitionOf),
            ]),
          ].sort((left, right) => left - right);
          expect(new Set(homeKeys).size).toBe(homeKeys.length);
          expect(new Set(subjectKeys).size).toBe(subjectKeys.length);
          expect(representedHomes).toEqual(representedHomePartitions);
          return {
            homePage,
            followingPage,
            subjectPage,
            measurement: {
              homeRequestBytes,
              followingRequestBytes,
              subjectRequestBytes,
              admittedBytes:
                followingRequestBytes +
                followingResponseBytes +
                homeRequestBytes +
                subjectRequestBytes +
                homeResponseBytes +
                subjectResponseBytes,
              retainedUtf8Bytes: utf8Json({ ids: selectedThreadIds, activityValues }, stringify),
              materializedUtf8Bytes: utf8Json(
                {
                  home: homePage.value.feedItems,
                  following: followingPage.value.feedItems,
                  subject: subjectPage.value.threads,
                },
                stringify,
              ),
              serializedUtf8Bytes: followingResponseBytes + homeResponseBytes + subjectResponseBytes,
              snapshotReads: 0,
              poolQueries: 0,
              poolRequestBytes: 0,
              poolResponseBytes: 0,
              backendCount: 0,
              runnerQueries: 0,
              runnerRows: 0,
              runnerBlocks: 0,
              jsonStringifies: 0,
              jsonSerializedUtf8: 0,
              jsonParses: 0,
              jsonParsedUtf8: 0,
              followingKeys: stringify(followingKeys) ?? '',
              homeKeys: stringify(homeKeys) ?? '',
              subjectKeys: stringify(subjectKeys) ?? '',
              representedHomes: stringify(representedHomes) ?? '',
            } satisfies PageMeasurement,
          };
        };
        // Bill every native plan. Keep raw trees only for the selected index
        // assertions so large pages stay within the capture memory budget.
        const measured = await captureDatabase(database, () => pages(JSON.stringify), {
          includeBackends: true,
          retainForegroundPlan: selectedPlan,
        });
        // Meter an equivalent application pass without PostgreSQL's diagnostic
        // JSON notices. Neither pass changes the selected pages or authority.
        const json = await withJsonMeter(pages);
        expect(json.value.measurement).toEqual(measured.value.measurement);
        const cost = costOf(measured.capture);
        const snapshotReads = measured.capture.statements.filter((sql) =>
          /content\.conversation_activity_board_frontier/i.test(sql),
        ).length;
        const measurement: PageMeasurement = {
          ...measured.value.measurement,
          snapshotReads,
          poolQueries: measured.capture.statements.length,
          poolRequestBytes: cost.requestBytes ?? 0,
          poolResponseBytes: cost.responseBytes ?? 0,
          backendCount: new Set(measured.capture.statementBackends?.filter((pid) => pid !== undefined)).size,
          runnerQueries: measured.capture.backgroundStatements?.length ?? 0,
          runnerRows: cost.backgroundRows ?? 0,
          runnerBlocks: cost.backgroundBlocks ?? 0,
          jsonStringifies: json.meter.stringifies,
          jsonSerializedUtf8: json.meter.serializedUtf8,
          jsonParses: json.meter.parses,
          jsonParsedUtf8: json.meter.parsedUtf8,
        };
        expect(snapshotReads).toBeGreaterThanOrEqual(4);
        expect(measured.value.homePage.value.feedItems).toHaveLength(homeWidth);
        expect(measured.value.followingPage.value.feedItems).toHaveLength(pageSize);
        expect(measured.value.subjectPage.value.threads).toHaveLength(pageSize);
        if (process.env.REZICS_DISCUSSION_TIMING === '1')
          console.info(
            'conversation-growth',
            JSON.stringify({
              axis,
              scale,
              completedFrontiers,
              adjacentRows,
              application: cost.statements,
              control: cost.controlStatements,
              catalog: cost.catalogStatements,
              rows: cost.rows,
              blocks: cost.blocks,
              roleRows: cost.relations['access.resource_role_grant']?.rows,
              roleScans: cost.relations['access.resource_role_grant']?.sequentialScans,
              sql: measurement.poolQueries,
              snapshots: measurement.snapshotReads,
              poolRequest: measurement.poolRequestBytes,
              poolResponse: measurement.poolResponseBytes,
              http: measurement.admittedBytes,
              jsonBytes: measurement.jsonSerializedUtf8,
              jsonParsed: measurement.jsonParsedUtf8,
              jsonStringifies: measurement.jsonStringifies,
              jsonParses: measurement.jsonParses,
            }),
          );
        assertRawCosts(measured.capture);
        samples.push({ scale, capture: measured.capture, cost, measurement });
      }
      assertBoundedGrowth(axis, samples);
      assertIndexedSnapshots(samples.at(-1)!.capture);
    }
  },
  300_000,
);

test.serial(
  'Subject watch checks retain viewer isolation, ordering and current Following visibility',
  async () => {
    const ordered = selected
      .slice(-pageSize)
      .reverse()
      .map(({ id }) => id);
    await exerciseSubjectWatches(
      world,
      subjectId,
      ordered,
      async () => {
        const oldest = selected[0]!;
        const reply = await world.reply(oldest, base.author, await commandTime());
        await project(reply.envelopes);
        return oldest.id;
      },
      async () => (await readFeed('following')).value.feedItems.map(({ key }: { key: { id: string } }) => key.id),
    );
  },
  180_000,
);
