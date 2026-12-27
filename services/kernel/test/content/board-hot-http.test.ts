import { afterAll, expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { createHash, randomUUID } from 'node:crypto';
import { createKernel } from '../../src/http/kernel.ts';
import { committedOpenApi } from '../support/committed-openapi.ts';
import type { NativeDiscussionPlace } from './support/native-board-host.ts';
import {
  discussionThreadsPath as listing,
  recordDiscussionPost,
  replayDiscussionEvents,
  seedDiscussionPlace,
} from './support/discussion-place-seed.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { checkGrowth, openGrowthDatabase, type Population } from '../support/growth.ts';
import { seedBulkRows } from '../support/growth-seed-batches.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';

const db = await openGrowthDatabase();
afterAll(() => db.close());

const routeKey = new Uint8Array(32).fill(11);
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(13)]]) };
const kernel = createKernel({ pool: db.pool, routeKey, tokens, receiptKeys: testReceiptKeys() });
const sourceRoute = 0x1248;
const boardRoute = 0x2468;
const growingRelations = new Set([
  'access.account',
  'access.membership_inverse',
  'access.resource_grant',
  'access.resource_role_grant',
  'community.realm_member',
  'community.realm',
  'community.realm_revision',
  'content.publication_policy',
  'content.publication_policy_thread',
  'content.thread',
  'content.post',
  'content.revision',
]);

type ListedThread = {
  id: string;
  boardId: string;
  placeId: string;
  availability: string;
  title: string | null;
  firstPost: { revisionId: string; availability: string; body: unknown };
};
type ListedPage = {
  threads?: ListedThread[];
  next?: string | null;
  rankRefreshedAt?: string | null;
  code?: string;
};
type RankSort = 'hot' | 'active';

async function get(urlPath: string): Promise<{ response: Response; body: ListedPage }> {
  const response = await kernel.handle(new Request(`http://kernel.test${urlPath}`));
  return { response, body: (await response.json()) as ListedPage };
}

function sourcePost(place: NativeDiscussionPlace, at: string, replyTo?: { id: string; post: string }) {
  return recordDiscussionPost(db.pool, place, {
    route: sourceRoute,
    author: newId(sourceRoute),
    text: replyTo ? 'Hot reply' : 'Hot thread',
    at,
    ...(replyTo ? { replyTo } : {}),
  });
}

async function storedOrder({ policyId: boardId }: NativeDiscussionPlace, sort: RankSort): Promise<string[]> {
  const rank = sort === 'hot' ? 'hot_rank' : 'active_rank';
  const sql = `SELECT thread_id::text AS thread_id
     FROM content.publication_policy_thread
     WHERE route = $1 AND board_id = $2
     ORDER BY ${rank} DESC, thread_id ASC`;
  const result = await db.admin.query<{ thread_id: string }>(sql, [boardRoute, boardId]);
  return result.rows.map((row) => row.thread_id);
}

async function rankRefreshedAt(threadId: string): Promise<string> {
  const result = await db.admin.query<{ rank_refreshed_at: string }>(
    `SELECT to_char(rank_refreshed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS rank_refreshed_at
     FROM content.publication_policy_thread
     WHERE route = $1 AND thread_id = $2`,
    [boardRoute, threadId],
  );
  return result.rows[0]!.rank_refreshed_at;
}

async function keyset(place: NativeDiscussionPlace, sort: RankSort): Promise<{ ids: string[]; firstCursor: string }> {
  const ids: string[] = [];
  let cursor: string | undefined;
  let firstCursor = '';
  for (let index = 0; index < 5; index++) {
    const query: Record<string, string> = { sort, limit: '1' };
    if (cursor) query.cursor = cursor;
    const page = await get(listing(place, query));
    expect(page.response.status).toBe(200);
    expect(page.body.threads?.length).toBeLessThanOrEqual(1);
    if (index === 0) {
      expect(typeof page.body.next).toBe('string');
      firstCursor = page.body.next!;
    }
    ids.push(...(page.body.threads ?? []).map((thread) => thread.id));
    if (page.body.next == null) return { ids, firstCursor };
    cursor = page.body.next;
  }
  expect(ids).toHaveLength(3);
  return { ids, firstCursor };
}

async function rankedPlace() {
  const place = await seedDiscussionPlace(db.admin, boardRoute, newId(boardRoute));
  const now = Date.now();
  const oldest = await sourcePost(place, new Date(now - 6 * 60 * 60_000).toISOString());
  await sourcePost(place, new Date(now - 3 * 60 * 60_000).toISOString());
  await sourcePost(place, new Date(now - 60 * 60_000).toISOString());
  await sourcePost(place, new Date(now - 30 * 60_000).toISOString(), oldest);
  await replayDiscussionEvents(db.pool, sourceRoute);
  return place;
}

test.serial(
  'publication-place threads follow hot and active rank with a keyset cursor bound to each sort',
  async () => {
    const place = await rankedPlace();
    const hot = await keyset(place, 'hot');
    const active = await keyset(place, 'active');
    expect(hot.ids).toEqual(await storedOrder(place, 'hot'));
    expect(active.ids).toEqual(await storedOrder(place, 'active'));
    expect(hot.ids).not.toEqual(active.ids);
    expect(hot.ids).toHaveLength(3);
    for (const sort of ['active', 'newest', 'oldest'] as const) {
      const rejected = await get(listing(place, { sort, limit: '1', cursor: hot.firstCursor }));
      expect(rejected.response.status).toBe(400);
      expect(rejected.body.code).toBe('invalid_cursor');
    }
    const rejectedHot = await get(listing(place, { sort: 'hot', limit: '1', cursor: active.firstCursor }));
    expect(rejectedHot.response.status).toBe(400);
    expect(rejectedHot.body.code).toBe('invalid_cursor');
  },
  30_000,
);

test.serial(
  'active and hot responses declare rankRefreshedAt, and every item passes the final disclosure check',
  async () => {
    const operation = committedOpenApi().paths['/v1/publication-places/{placeId}/threads']?.get;
    expect(operation).toMatchObject({
      operationId: 'publication_place.threads',
      'x-exposure': 'public',
      'x-action': 'thread:read',
    });
    const parameters = operation?.parameters as { name: string; schema: { enum?: string[] } }[];
    expect(parameters.map(({ name }) => name).sort()).toEqual([
      'cursor',
      'includePublicReplies',
      'kind',
      'limit',
      'placeId',
      'query',
      'questionsOnly',
      'replyStatus',
      'sort',
    ]);
    expect(parameters).toContainEqual(expect.objectContaining({ name: 'kind', in: 'query', required: true }));
    expect(parameters.find(({ name }) => name === 'replyStatus')?.schema.enum?.toSorted()).toEqual([
      'answered',
      'no-replies',
      'unaccepted',
    ]);
    expect(parameters.find(({ name }) => name === 'sort')?.schema.enum?.toSorted()).toEqual([
      'active',
      'hot',
      'newest',
      'oldest',
      'recent',
    ]);
    expect(operation?.responses?.[200]?.content?.['application/json']?.schema).toMatchObject({
      properties: { rankRefreshedAt: expect.anything() },
    });

    const place = await rankedPlace();
    const hiddenId = (await storedOrder(place, 'hot'))[0]!;
    await db.admin.query(
      `UPDATE content.thread
       SET visibility = 'taken_down', security_revision = security_revision + 1
       WHERE route = $1 AND thread_id = $2`,
      [sourceRoute, hiddenId],
    );
    const visibleHot = (await storedOrder(place, 'hot')).filter((id) => id !== hiddenId);
    const visibleActive = (await storedOrder(place, 'active')).filter((id) => id !== hiddenId);

    const hot = await get(listing(place, { sort: 'hot', limit: '10' }));
    expect(hot.response.status).toBe(200);
    expect(hot.body.threads?.map((thread) => thread.id)).toEqual(visibleHot);
    expect(hot.body.next).toBeNull();
    const hotLast = hot.body.threads!.at(-1)!;
    expect(hot.body.rankRefreshedAt).toBe(await rankRefreshedAt(hotLast.id));
    expect(Number.isFinite(Date.parse(hot.body.rankRefreshedAt!))).toBe(true);

    const active = await get(listing(place, { sort: 'active', limit: '10' }));
    expect(active.response.status).toBe(200);
    expect(active.body.threads?.map((thread) => thread.id)).toEqual(visibleActive);
    const activeLast = active.body.threads!.at(-1)!;
    expect(active.body.rankRefreshedAt).toBe(await rankRefreshedAt(activeLast.id));
    expect(Number.isFinite(Date.parse(active.body.rankRefreshedAt!))).toBe(true);

    for (const sort of ['newest', 'oldest'] as const) {
      const page = await get(listing(place, { sort, limit: '10' }));
      expect(page.response.status).toBe(200);
      expect(page.body.threads?.map((thread) => thread.id)).not.toContain(hiddenId);
      expect(page.body).toHaveProperty('rankRefreshedAt', null);
    }

    const hidden = await get(`/v1/threads/${hiddenId}`);
    expect(hidden.response.status).toBe(404);
    for (const item of hot.body.threads ?? []) {
      const direct = await get(`/v1/threads/${item.id}`);
      expect(direct.response.status).toBe(200);
      const thread = (direct.body as { thread?: ListedThread }).thread;
      expect(thread?.id).toBe(item.id);
      expect(thread?.boardId).toBe(item.boardId);
      expect(item.placeId).toBe(place.realmId);
      expect(thread?.firstPost.revisionId).toBe(item.firstPost.revisionId);
      expect(item.availability).toBe('available');
      expect(item.firstPost.availability).toBe('available');
      expect(item.firstPost.body).not.toBeNull();
    }
  },
  30_000,
);

test.serial(
  'the hot page stays within its bound as boards and threads grow',
  async () => {
    const place = await seedDiscussionPlace(db.admin, boardRoute, newId(boardRoute));
    const probe = await sourcePost(place, new Date(Date.now() - 60 * 60_000).toISOString());
    await replayDiscussionEvents(db.pool, sourceRoute);
    const body = Buffer.from(JSON.stringify(fromPlainText('A fixed hot page body')));
    const bodyHash = createHash('sha256').update(body).digest();
    const at = '2000-01-01T00:00:00.000Z';
    const authorId = newId(0x9abc);
    const population: Population = {
      name: `board-hot-http-${randomUUID()}`,
      hotPartition: partitionOf(sourceRoute),
      hotShare: 1,
      rows: ({ ordinal, route }) => {
        const otherBoardId = newId(boardRoute);
        const accountId = newId(boardRoute);

        const realmId = newId(boardRoute);
        const realmRevisionId = newId(boardRoute);
        const threadId = newId(route);
        const postId = newId(route);
        const revisionId = newId(route);
        const reservationId = newId(boardRoute);
        const transactionId = randomUUID();
        return {
          'access.account': [
            { route: boardRoute, account_id: accountId, kind: 'actor', state: 'active', transaction_id: transactionId },
          ],
          'access.membership_inverse': [
            {
              route: boardRoute,
              account_id: accountId,
              kind: 'realm',
              group_id: realmId,
              reservation_id: reservationId,
              transaction_id: transactionId,
            },
          ],
          'access.resource_grant': [
            {
              route: boardRoute,
              resource_id: otherBoardId,
              subject_id: accountId,
              subject_role: '',
              action: 'board:read',
              valid: '(,)',
              transaction_id: transactionId,
            },
          ],
          'access.resource_role_grant': [
            {
              route: boardRoute,
              resource_id: realmId,
              subject_kind: 'identity',
              subject_id: accountId,
              subject_role: '',
              grant_role: 'community.realm.member',
              valid: '(,)',
              transaction_id: transactionId,
            },
          ],
          'community.realm': [
            {
              route: boardRoute,
              realm_id: realmId,
              state: 'active',
              visibility: 'public',
              context_id: GLOBAL_CONTEXT,
              head_revision_id: realmRevisionId,
              created_at: at,
              creator: accountId,
            },
          ],
          'community.realm_revision': [
            {
              route: boardRoute,
              realm_id: realmId,
              revision_id: realmRevisionId,
              predecessor: null,
              title: 'Other hot growth Realm',
              summary: '',
              visibility: 'public',
              context_id: GLOBAL_CONTEXT,
              created_at: at,
              author: accountId,
            },
          ],
          'community.realm_member': [
            {
              route: boardRoute,
              realm_id: realmId,
              account_id: accountId,
              role: 'member',
              valid: '(,)',
              reservation_id: reservationId,
              transaction_id: transactionId,
            },
          ],

          'content.publication_policy': [
            {
              route: boardRoute,
              board_id: otherBoardId,
              realm_id: realmId,
              title: 'Other hot board',
              visibility: 'published',
              security_revision: 1,
              recorded_transaction_id: transactionId,
              created_at: at,
            },
          ],
          'content.thread': [
            {
              route,
              thread_id: threadId,
              author_account_id: authorId,
              board_id: otherBoardId,
              publication_place_id: realmId,
              title: 'Hot growth thread',
              visibility: 'published',
              security_revision: 1,
              recorded_transaction_id: transactionId,
              created_at: at,
              first_post_id: postId,
              availability: 'available',
            },
          ],
          'content.post': [
            {
              route,
              thread_id: threadId,
              post_id: postId,
              reply_to_post_id: null,
              author_account_id: authorId,
              head_revision_id: revisionId,
              visibility: 'published',
              security_revision: 1,
              recorded_transaction_id: transactionId,
              created_at: at,
              availability: 'available',
            },
          ],
          'content.revision': [
            {
              route,
              thread_id: threadId,
              post_id: postId,
              revision_id: revisionId,
              body,
              body_sha256: bodyHash,
              search_text: 'A fixed hot page body',
              licence: 'MIT',
              subject_ids: [],
              board_id: otherBoardId,
              availability: 'available',
              recorded_transaction_id: transactionId,
              recorded_at: at,
              media_ids: [],
            },
          ],
          'content.publication_policy_thread': [
            {
              route: boardRoute,
              board_id: otherBoardId,
              thread_id: threadId,
              created_at: at,
              last_activity_at: at,
              score: 0,
              active_rank: 0,
              hot_rank: 0,
              rank_refreshed_at: at,
              source_epoch: 1,
              source_position: ordinal + 1,
              source_revision_id: revisionId,
            },
          ],
        };
      },
    };
    const scales = [8, 32, 128] as const;
    // Grow grants, memberships, Realms, boards, and threads on other resources at 500 × scale; keep the requested board and page fixed.
    const report = await checkGrowth(db, {
      name: 'Hot board page',
      rule: 'series',
      // Content Cost: three board seeks before/after the page, one hot-rank range,
      // and two disclosures of the fixed thread. Each disclosure makes 18
      // read-chain seeks plus four thread/board association seeks; anonymous
      // Access has no subject-key descents into the growing grant relations.
      indexProbes: 3 + 1 + 2 * (18 + 4) + 3,
      scales,
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
      repetitions: 1,
      grow: async (growthDb, scale, previous) => {
        // Keep each Realm and its revision together across the 500-row seed batch boundary.
        for (let from = 500 * previous; from < 500 * scale; from += 32) {
          await seedBulkRows(
            growthDb.admin,
            from,
            Math.min(from + 32, 500 * scale),
            (ordinal) => ({ ordinal, route: sourceRoute, partition: partitionOf(sourceRoute), hot: true }),
            (placement) => population.rows!(placement),
          );
        }
      },
      operation: async () => {
        const page = await get(listing(place, { sort: 'hot', limit: '1' }));
        expect(page.response.status).toBe(200);
        expect(page.body.threads?.map((thread) => thread.id)).toEqual([probe.id]);
        expect(Number.isFinite(Date.parse(page.body.rankRefreshedAt!))).toBe(true);
        return page.body;
      },
    });
    expect(report.samples.map(({ scale }) => scale)).toEqual([...scales]);
    for (const { cost } of report.samples) {
      expect(cost.rows).toBeGreaterThan(0);
      expect(cost.statements).toBeGreaterThan(0);
      const boardThread = Object.entries(cost.relations ?? {}).filter(([name]) =>
        name.endsWith('publication_policy_thread'),
      );
      expect(boardThread).toHaveLength(1);
      expect(boardThread[0]?.[1].sequentialScans).toBe(0);
      for (const [name, relation] of Object.entries(cost.relations ?? {}))
        if (growingRelations.has(name)) expect(relation.sequentialScans).toBe(0);
    }
  },
  300_000,
);
