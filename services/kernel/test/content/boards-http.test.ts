import { afterAll, beforeAll, expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { decodeCursor, encodeCursor } from '../../src/tokens/cursor.ts';
import { applyBoardCandidate } from '../../src/content/board-projection.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { actionCatalogue, SESSION_HEADER } from '../../src/http/request.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { standingFixture } from '../access/standing-fixture.ts';
import { checkGrowth, openGrowthDatabase } from '../support/growth.ts';
import type { NativeDiscussionPlace } from './support/native-board-host.ts';
import {
  discussionThreadsPath as path,
  recordDiscussionPost,
  replayDiscussionEvents,
  seedDiscussionPlace,
  seedDiscussionPlaces,
} from './support/discussion-place-seed.ts';

const routeKey = new Uint8Array(32).fill(7);
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(8)]]) };
let db: Awaited<ReturnType<typeof openGrowthDatabase>>;
let fixture: Awaited<ReturnType<typeof standingFixture>>;
let app: ReturnType<typeof createKernel>;
let memberApp: ReturnType<typeof createKernel>;
let bearer: string;
let otherBearer: string;
let now = Date.now();
const boardRoute = 0x4321;
const threadRoute = 0x1234;

beforeAll(async () => {
  db = await openGrowthDatabase();
  fixture = await standingFixture(['realm:read'], db.pool);
  await fixture.reset();
  bearer = (await fixture.context()).bearer;
  otherBearer = (await fixture.context(fixture.recipient)).bearer;
  const config = { pool: db.pool, routeKey, tokens, receiptKeys: testReceiptKeys(), content: { cursorNow: () => now } };
  app = createKernel(config);
  memberApp = createKernel({ ...config, access: fixture.access });
  // A single checkout detects accidental nested board/thread pool acquisitions.
  db.pool.options.max = 1;
});
afterAll(async () => {
  await fixture?.close();
  await db?.close();
});

async function discussionPlace(visibility: 'public' | 'protected' = 'public') {
  const place = await seedDiscussionPlace(db.admin, boardRoute, fixture.actor, visibility);
  for (const viewer of [fixture.actor, fixture.recipient]) {
    await fixture.grant(viewer, 'realm:read', { route: boardRoute, id: place.realmId });
    await fixture.grant(viewer, 'board:read', { route: boardRoute, id: place.policyId });
  }
  return place;
}

async function thread(
  place: NativeDiscussionPlace,
  text = 'current searchable sentinel',
  at = '2026-10-24T00:00:00.000Z',
) {
  const source = await recordDiscussionPost(db.pool, place, { route: threadRoute, author: fixture.actor, text, at });
  await applyBoardCandidate(db.pool, { id: source.id, boardId: place.policyId, createdAt: at, epoch: 1, position: 1n });
  return source;
}

async function state(kind: 'thread' | 'post', id: string, visibility: string) {
  await db.admin.query(
    `UPDATE content.${kind} SET visibility=$3,security_revision=security_revision+1 WHERE route=$1 AND ${kind}_id=$2`,
    [routeOf(id), id, visibility],
  );
}
async function get(path: string, token?: string) {
  const response = await (token ? memberApp : app).handle(
    new Request(`http://kernel.test${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }),
  );
  return { response, body: await response.json() };
}
async function invalid(url: string, token?: string) {
  const result = await get(url, token);
  expect(result.response.status).toBe(400);
  expect(result.response.headers.get('content-type')).toContain('application/problem+json');
  const code = new URL(url, 'http://kernel.test').searchParams.has('cursor') ? 'invalid_cursor' : 'invalid_request';
  expect(result.body).toMatchObject({ code, effect_status: 'not_applicable' });
  expect(Object.keys(result.body).sort()).toEqual(
    ['type', 'title', 'status', 'code', 'retryable', 'effect_status', 'request_id'].sort(),
  );
  expect(result.response.headers.get(SESSION_HEADER)).toBeNull();
}

function emptyPage(place: NativeDiscussionPlace) {
  return { placeId: place.realmId, pinnedThreads: [], threads: [], next: null, rankRefreshedAt: null };
}

test('a public Realm exposes its empty discussion page to an anonymous reader', async () => {
  expect(actionCatalogue(app).get('thread:read')?.anonymous).toBe(true);
  const place = await discussionPlace();
  const detail = await get(`/v1/realms/${place.realmId}`);
  expect(detail.response.status).toBe(200);
  expect(detail.body.realm).toMatchObject({ realmId: place.realmId, title: 'Discussion Realm', visibility: 'public' });
  expect(detail.body.realm).not.toHaveProperty('boardScheme');
  expect((await get(path(place))).body).toEqual(emptyPage(place));
  for (const values of [{ limit: '0' }, { limit: '101' }, { limit: '1.5' }, { sort: 'popular' }])
    await invalid(path(place, values));
});

// Given: three threads tied on the primary sort key.
// When: read a one-item page, insert a newer thread, then continue the old cursor.
// Then: advance without repeating rows; the oldest sort reverses both ordering keys.
test('keyset ties reverse both keys and newer insertion cannot repeat an existing entry', async () => {
  const place = await discussionPlace();
  const records = await Promise.all([thread(place), thread(place), thread(place)]);
  const ascending = records.map((r) => r.id).sort();
  const first = await get(path(place, { limit: '1' }));
  expect(first.response.status).toBe(200);
  expect(first.body.threads.map((r: { id: string }) => r.id)).toEqual([ascending[2]]);
  expect(first.response.headers.get(SESSION_HEADER)).toEqual(expect.any(String));
  await thread(place, 'new insertion', '2026-10-25T00:00:00.000Z');
  const second = await get(path(place, { limit: '1', cursor: first.body.next }));
  expect(second.body.threads.map((r: { id: string }) => r.id)).toEqual([ascending[1]]);
  const oldest = await get(path(place, { limit: '3', sort: 'oldest' }));
  expect(oldest.body.threads.map((r: { id: string }) => r.id)).toEqual(ascending);
});

// Given: a query-bound continuation from a published Board.
// When: reuse it with other query, Board, viewer, clock or sort inputs.
// Then: reject changed bindings without returning a different window.
test('signed discussion cursors bind the place, normalized query, sort, viewer, epoch and expiry clock', async () => {
  const place = await discussionPlace();
  await thread(place);
  await thread(place);
  const first = await get(path(place, { limit: '1', query: '  searchable  ' }));
  expect(first.response.status).toBe(200);
  const cursor = first.body.next;
  expect(cursor).toEqual(expect.any(String));
  expect((await get(path(place, { limit: '1', query: 'searchable', cursor }))).response.status).toBe(200);
  await invalid(path(await discussionPlace(), { cursor, query: 'searchable' }));
  await invalid(path(place, { cursor, query: 'different' }));
  await invalid(path(place, { cursor, query: 'searchable', sort: 'oldest' }));
  await invalid(path(place, { cursor: `${cursor.slice(0, -4)}xxxx`, query: 'searchable' }));
  await invalid(path(place, { cursor, query: 'searchable' }), bearer);
  const members = await db.admin.query(
    'SELECT thread_id,first_post_id FROM content.thread WHERE route=$1 AND board_id=$2',
    [threadRoute, place.policyId],
  );
  for (const row of members.rows) {
    for (const viewer of [fixture.actor, fixture.recipient]) {
      await fixture.grant(viewer, 'thread:read', { route: threadRoute, id: row.thread_id });
      await fixture.grant(viewer, 'post:read', { route: threadRoute, id: row.first_post_id });
    }
  }
  const member = await get(path(place, { limit: '1' }), bearer);
  expect(member.response.status).toBe(200);
  await invalid(path(place, { cursor: member.body.next }), otherBearer);
  now += 31 * 60 * 1000;
  try {
    await invalid(path(place, { cursor: member.body.next }), bearer);
    expect((await get(path(place), bearer)).response.status).toBe(200);
  } finally {
    now -= 31 * 60 * 1000;
  }
  const binding = {
    operation: 'board.threads.list',
    parameters: {
      boardId: place.policyId,
      query: 'searchable',
      sort: 'newest',
      viewer: null,
      representation: 'pinned-cohort-v2',
      pinRevision: '0',
    },
  };
  const decoded = decodeCursor(tokens, binding, cursor, now);
  expect(decoded.ok).toBe(true);
  if (!decoded.ok) throw new Error('Expected the actual Board continuation');
  // Native lineage reconciliation owns partition activation. A valid signature
  // with a different epoch exercises the same cursor fence without activating it.
  const stale = encodeCursor(tokens, binding, { epoch: decoded.epoch + 1, after: decoded.after }, now);
  await invalid(path(place, { cursor: stale, query: 'searchable' }));
});

// Given: a thread projection that can be paused.
// When: read projected candidates after changing native post, thread or Realm disclosure.
// Then: omit currently concealed rows rather than trusting the projection.
test('every returned candidate passes current thread root and Realm disclosure while projection is paused', async () => {
  const place = await discussionPlace();
  const f = await thread(place);
  expect((await get(path(place))).body.threads).toHaveLength(1);
  for (const [kind, target] of [
    ['thread', f.id],
    ['post', f.post],
  ] as const) {
    for (const visibility of ['protected', 'taken_down']) {
      await state(kind, target, visibility);
      expect((await get(path(place))).body).toEqual(emptyPage(place));
    }
    await state(kind, target, 'published');
  }
  await db.admin.query(
    `UPDATE community.realm SET state='removed',removed_at=transaction_timestamp(),removed_by=$3,
       remover_role='owner',removal_reason='Discussion fixture',lifecycle_version=lifecycle_version+1
     WHERE route=$1 AND realm_id=$2`,
    [boardRoute, place.realmId, fixture.actor],
  );
  for (const url of [`/v1/realms/${place.realmId}`, path(place)]) expect((await get(url)).response.status).toBe(404);
});

test('current protected positive needs actual grants and scope; named denial overrides author identity', async () => {
  const place = await discussionPlace();
  const f = await thread(place);
  await state('thread', f.id, 'protected');
  await state('post', f.post, 'protected');
  expect((await get(path(place), bearer)).body.threads).toEqual([]);
  await fixture.grant(fixture.actor, 'thread:read', { route: threadRoute, id: f.id });
  await fixture.grant(fixture.actor, 'post:read', { route: threadRoute, id: f.post });
  expect((await get(path(place), bearer)).body.threads.map((r: { id: string }) => r.id)).toEqual([f.id]);
  expect((await get(path(place), otherBearer)).body.threads).toEqual([]);
  await db.admin.query(
    `INSERT INTO access.resource_denial(route,resource_id,subject_id,action,reason,valid,transaction_id)
     VALUES ($1,$2,$3,'post:read','resource','(,)',$2)`,
    [threadRoute, f.post, fixture.actor],
  );
  expect((await get(path(place), bearer)).body.threads).toEqual([]);
});

test('protected and unknown Realm discussions conceal content and session evidence identically', async () => {
  const place = await discussionPlace('protected');
  const missingId = newId(boardRoute);
  for (const [hiddenPath, missingPath] of [
    [`/v1/realms/${place.realmId}`, `/v1/realms/${missingId}`],
    [path(place), path({ realmId: missingId })],
  ] as const) {
    const hidden = await get(hiddenPath);
    const missing = await get(missingPath);
    expect(hidden.response.status).toBe(404);
    expect(missing.response.status).toBe(404);
    expect({ ...hidden.body, request_id: null }).toEqual({ ...missing.body, request_id: null });
    expect(hidden.body.effect_status).toBe('not_applicable');
    expect(hidden.response.headers.get(SESSION_HEADER)).toBeNull();
  }
});

// Given: a full raw Board window containing only hidden candidates.
// When: continue using the server-signed cursor.
// Then: advance from the last scanned key to exhaustion despite empty public results.
test('entire hidden candidate page makes bounded progress from the last scanned key until exhaustion', async () => {
  const place = await discussionPlace();
  for (let i = 0; i < 201; i++) {
    await applyBoardCandidate(db.pool, {
      id: newId(threadRoute),
      boardId: place.policyId,
      createdAt: '2026-10-24T00:00:00.000Z',
      epoch: 1,
      position: 1n,
    });
  }
  const seen = new Set<string>();
  let cursor: string | null = null;
  let pages = 0;
  do {
    const page = await get(path(place, { limit: '1', ...(cursor ? { cursor } : {}) }));
    expect(page.response.status).toBe(200);
    expect(page.body.threads).toEqual([]);
    cursor = page.body.next;
    if (cursor) {
      expect(seen.has(cursor)).toBe(false);
      seen.add(cursor);
    }
    pages++;
    expect(pages).toBeLessThanOrEqual(202);
  } while (cursor);
  expect(pages).toBeGreaterThan(1);
});

test('query matches only current authorized revision text and never erased text after real projection replay', async () => {
  const place = await discussionPlace();
  const f = await thread(place, 'erasuresentinel');
  expect((await get(path(place, { query: 'erasuresentinel' }))).body.threads).toHaveLength(1);
  const revision = newId(threadRoute);
  const bytes = Buffer.from(JSON.stringify(fromPlainText('replacementtoken')));
  await db.admin.query(
    `INSERT INTO content.revision(route,thread_id,post_id,revision_id,body,body_sha256,search_text,licence,subject_ids,board_id,availability,recorded_transaction_id)
     VALUES ($1,$2,$3,$4,$5,sha256($5),'replacementtoken','MIT','{}',$6,'available',$4)`,
    [threadRoute, f.id, f.post, revision, bytes, place.policyId],
  );
  await db.admin.query('UPDATE content.post SET head_revision_id=$3 WHERE route=$1 AND post_id=$2', [
    threadRoute,
    f.post,
    revision,
  ]);
  expect((await get(path(place, { query: 'erasuresentinel' }))).body.threads).toEqual([]);
  const current = await get(path(place, { query: 'replacementtoken' }));
  expect(current.body.threads[0].firstPost.revisionId).toBe(revision);
  await db.admin.query(
    "UPDATE content.post SET availability='erased',security_revision=security_revision+1 WHERE route=$1 AND thread_id=$2 AND post_id=$3",
    [threadRoute, f.id, f.post],
  );
  await db.admin.query(
    "UPDATE content.revision SET body=NULL,body_sha256=NULL,search_text=NULL,availability='erased' WHERE route=$1 AND thread_id=$2",
    [threadRoute, f.id],
  );
  await replayDiscussionEvents(db.pool, threadRoute, f.id);
  for (const query of ['erasuresentinel', 'replacementtoken']) {
    const result = await get(path(place, { query }));
    expect(result.response.status).toBe(200);
    expect(result.body).toEqual(emptyPage(place));
    expect(JSON.stringify(result.body)).not.toContain(query);
  }
});

test('checkGrowth proves the declared three-scale machine-independent bound', async () => {
  const place = await discussionPlace();
  const f = await thread(place, 'growthtoken', '2026-10-25T00:00:00.000Z');
  // Fixed candidate population makes Q independent of the unrelated seed scales.
  for (let index = 0; index < 200; index++) {
    await applyBoardCandidate(db.pool, {
      id: newId(threadRoute),
      boardId: place.policyId,
      createdAt: '2026-10-23T00:00:00.000Z',
      epoch: 1,
      position: 1n,
    });
  }
  const report = await checkGrowth(db, {
    name: 'board HTTP current query and disclosure with same-partition distractors',
    scales: [256, 1024, 4096],
    bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
    byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
    async grow(database, scale, previous) {
      const count = scale - previous;
      const boardIds = Array.from({ length: count }, () => newId(boardRoute));
      const threadIds = Array.from({ length: count }, () => newId(threadRoute));
      const postIds = Array.from({ length: count }, () => newId(threadRoute));
      const revisionIds = Array.from({ length: count }, () => newId(threadRoute));
      const candidateIds = Array.from({ length: count }, () => newId(threadRoute));
      const body = Buffer.from(JSON.stringify(fromPlainText('unrelated bytes')));
      const client = await database.admin.connect();
      try {
        await client.query('BEGIN');
        const realms = await seedDiscussionPlaces(client, boardRoute, fixture.actor, boardIds);
        await client.query(
          `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
           SELECT $1::integer, board_id, subject_id, 'board:read', '(,)'::tstzrange, subject_id
           FROM unnest($2::uuid[]) AS board_id
           CROSS JOIN unnest($3::uuid[]) AS subject_id
           ON CONFLICT DO NOTHING`,
          [boardRoute, boardIds, [fixture.actor, fixture.recipient]],
        );
        await client.query(
          `INSERT INTO content.thread(route,thread_id,author_account_id,board_id,title,visibility,security_revision,recorded_transaction_id,first_post_id,created_at,publication_place_id)
           SELECT $1::integer, thread_id, $2::uuid, board_id, 'Current title', 'published', 1, thread_id, post_id, '2026-10-24T00:00:00.000Z'::timestamptz, realm_id
           FROM unnest($3::uuid[], $4::uuid[], $5::uuid[], $6::uuid[]) AS row(board_id, thread_id, post_id, realm_id)`,
          [threadRoute, fixture.actor, boardIds, threadIds, postIds, realms],
        );
        await client.query(
          `INSERT INTO content.post(route,thread_id,post_id,author_account_id,head_revision_id,visibility,security_revision,recorded_transaction_id)
           SELECT $1::integer, thread_id, post_id, $2::uuid, revision_id, 'published', 1, post_id
           FROM unnest($3::uuid[], $4::uuid[], $5::uuid[]) AS row(thread_id, post_id, revision_id)`,
          [threadRoute, fixture.actor, threadIds, postIds, revisionIds],
        );
        await client.query(
          `INSERT INTO content.revision(route,thread_id,post_id,revision_id,body,body_sha256,search_text,licence,subject_ids,board_id,availability,recorded_transaction_id)
           SELECT $1::integer, thread_id, post_id, revision_id, $2::bytea, sha256($2::bytea), 'unrelated bytes', 'MIT', '{}'::uuid[], board_id, 'available', revision_id
           FROM unnest($3::uuid[], $4::uuid[], $5::uuid[], $6::uuid[]) AS row(board_id, thread_id, post_id, revision_id)`,
          [threadRoute, body, boardIds, threadIds, postIds, revisionIds],
        );
        await client.query(
          `INSERT INTO content.publication_policy_thread(route, board_id, thread_id, created_at, source_epoch, source_position)
           SELECT $1::integer, board_id, thread_id, '2026-10-24T00:00:00.000Z'::timestamptz, 1, 1::bigint
           FROM unnest($2::uuid[], $3::uuid[]) AS row(board_id, thread_id)
           UNION ALL
           SELECT $1::integer, $4::uuid, candidate_id, '2026-10-23T00:00:00.000Z'::timestamptz, 1, 1::bigint
           FROM unnest($5::uuid[]) AS candidate_id`,
          [boardRoute, boardIds, threadIds, place.policyId, candidateIds],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
      const grants = Array.from({ length: scale - previous }, () => ({
        route: threadRoute,
        resource_id: newId(threadRoute),
        subject_id: newId(0x6789),
        transaction_id: newId(threadRoute),
      }));
      await database.admin.query(
        `INSERT INTO access.resource_role_grant(route,resource_id,subject_id,grant_role,valid,transaction_id)
         SELECT route,resource_id,subject_id,'content.thread.standing','(,)'::tstzrange,transaction_id
         FROM jsonb_to_recordset($1::jsonb) AS row(route integer,resource_id uuid,subject_id uuid,transaction_id uuid)`,
        [JSON.stringify(grants)],
      );
      await database.admin.query(
        `INSERT INTO access.resource_denial(route,resource_id,subject_id,action,reason,valid,transaction_id)
         SELECT route,resource_id,subject_id,'thread:read','resource','(,)'::tstzrange,transaction_id
         FROM jsonb_to_recordset($1::jsonb) AS row(route integer,resource_id uuid,subject_id uuid,transaction_id uuid)`,
        [JSON.stringify(grants)],
      );
      await database.admin.query(
        'VACUUM (ANALYZE) community.realm,community.realm_revision,content.publication_policy,content.publication_policy_thread,content.thread,content.post,content.revision,access.resource_grant,access.resource_role_grant,access.resource_denial',
      );
    },
    async operation() {
      const result = await get(path(place, { limit: '1', query: 'growthtoken' }));
      expect(result.response.status).toBe(200);
      expect(result.body.threads.map((r: { id: string }) => r.id)).toEqual([f.id]);
    },
  });
  expect(report.samples.map((s) => s.scale)).toEqual([256, 1024, 4096]);
  for (const { cost } of report.samples) {
    expect(cost.rows).toBeGreaterThan(0);
    expect(cost.statements).toBeGreaterThan(0);
  }
  console.info(JSON.stringify(report));
}, 600_000);
