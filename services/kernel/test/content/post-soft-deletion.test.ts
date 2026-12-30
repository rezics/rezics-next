import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { deletionBody as body, deletionPosts } from './support/post-deletion.ts';
import { decodeJwt, SignJWT } from 'jose';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { clearErasedPostRevisions } from '../../src/content/erased-post-cleanup.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { openGrowthDatabase, checkGrowth, seed, type Population } from '../support/growth.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createAuthorItemEffect } from '../../src/content/author-item-index.ts';
import { openContentHttpAuth } from './support/http-auth.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';

const route = 0x6b21;
let now = new Date();
const day = 86400000;
const routeKey = new Uint8Array(32).fill(7);
const author = newId(route);
const other = newId(0x7311);
const moderator = newId(0x7311);
const actions = [
  'post:delete',
  'post:read',
  'thread:read',
  'board:read',
  'moderation:takedown',
  'account:read',
  'subject:read',
];
let fixture: ReturnType<typeof deletionPosts>;
let db: Awaited<ReturnType<typeof openGrowthDatabase>>;
let app: ReturnType<typeof createKernel>;
let auth: Awaited<ReturnType<typeof openContentHttpAuth>>;
let bearers: Map<string, string>;

beforeAll(async () => {
  db = await openGrowthDatabase();
  fixture = deletionPosts(db.admin, route, author, moderator);
  auth = await openContentHttpAuth(db.admin, { web: actions }, 'https://author-delete.auth.test');
  bearers = await auth.accounts([author, other, moderator]);
  app = createKernel({
    pool: db.pool,
    clock: () => now,
    routeKey,
    writeRate: createWriteRateLimiter({
      secret: 'author-delete-test-only-rate-secret-at-least-32-bytes',
      overrides: JSON.stringify({ 'new-account': { write: { maximum: 100000, seconds: 60 } } }),
    }),
    access: auth.access,
  });
});
afterAll(async () => {
  await closeDatabaseResources(
    () => auth?.close(),
    () => db?.close(),
  );
});

async function request(
  path: string,
  method = 'GET',
  account: string | null = null,
  key = randomUUID(),
  value?: unknown,
) {
  // Bearer credentials use wall time; only the kernel's domain clock advances.
  const issuedAt = Math.floor(Date.now() / 1000);
  const bearer = account
    ? await new SignJWT({
        ...decodeJwt<Record<string, unknown>>(bearers.get(account)!),
        iat: issuedAt,
        exp: issuedAt + 300,
      })
        .setProtectedHeader({ alg: 'ES256', kid: auth.kid, typ: 'at+jwt' })
        .sign(auth.key)
    : null;
  return app.handle(
    new Request(`http://kernel.test/v1${path}`, {
      method,
      headers: {
        ...(account ? { authorization: `Bearer ${bearer}` } : {}),
        ...(method !== 'GET' ? { 'Idempotency-Key': JSON.stringify(key) } : {}),
        ...(value === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(value === undefined ? {} : { body: JSON.stringify(value) }),
    }),
  );
}

async function revisions(post: string) {
  return (
    await db.admin.query('SELECT * FROM content.revision WHERE route=$1 AND post_id=$2 ORDER BY revision_id', [
      route,
      post,
    ])
  ).rows;
}

test('an author deletes a post, it disappears from every read at once, and restoring it within 30 days brings back the same revisions', async () => {
  now = new Date();
  const f = await fixture(author, 3);
  const before = await revisions(f.post);
  expect((await request(`/posts/${f.post}`, 'DELETE', author)).status).toBe(204);
  const removed = await (await request(`/posts/${f.post}`)).json();
  expect(removed.post).toMatchObject({ removed: true, body: null });
  expect((await (await request(`/posts/${f.post}/revisions`)).json()).revisions).toEqual([]);
  expect((await request(`/posts/${f.post}/revisions/${f.revision}`)).status).toBe(404);
  expect((await request(`/posts/${f.post}:restore`, 'POST', other)).status).toBe(404);
  expect((await request(`/posts/${newId(route)}:restore`, 'POST', author)).status).toBe(404);
  const cleanup = await clearErasedPostRevisions(db.pool, { postId: f.post }, Date.now() + 10000);
  expect(cleanup.clearedRevisions).toBe(0);
  expect(await revisions(f.post)).toEqual(before);
  now = new Date(now.getTime() + 29 * day);
  const key = randomUUID();
  const restored = await request(`/posts/${f.post}:restore`, 'POST', author, key);
  expect(restored.status).toBe(204);
  expect((await request(`/posts/${f.post}:restore`, 'POST', author, key)).status).toBe(204);
  expect(await revisions(f.post)).toEqual(before);
  expect((await (await request(`/posts/${f.post}`)).json()).post.removed).toBeUndefined();
  expect((await request(`/posts/${f.post}/revisions/${f.revision}`)).status).toBe(200);
  expect(
    (
      await db.admin.query('SELECT security_revision::text FROM content.post WHERE route=$1 AND post_id=$2', [
        route,
        f.post,
      ])
    ).rows[0].security_revision,
  ).toBe('3');
  expect(
    (
      await db.admin.query(
        "SELECT data FROM core.outbox WHERE partition_no=$1 AND type='com.rezics.content.post.restored.v1' AND subject=$2",
        [partitionOf(route), f.post],
      )
    ).rows,
  ).toEqual([{ data: { postId: f.post, securityRevision: '3' } }]);
});

test('clear and expiry end self-service while preserving every revision and the same public slot', async () => {
  for (const mode of ['clear', 'expiry']) {
    now = new Date();
    const f = await fixture(author, 205);
    const before = await revisions(f.post);
    expect((await request(`/posts/${f.post}`, 'DELETE', author)).status).toBe(204);
    const publicSlot = await (await request(`/posts/${f.post}`)).json();
    if (mode === 'expiry') now = new Date(now.getTime() + 31 * day);
    else {
      const cleared = await db.admin.query(
        "UPDATE core.trash_item SET cleared_at=statement_timestamp() WHERE route=$1 AND owner_id=$2 AND kind='post' AND resource_id=$3",
        [route, author, f.post],
      );
      expect(cleared.rowCount).toBe(1);
    }
    expect((await request(`/posts/${f.post}:restore`, 'POST', author)).status).toBe(404);
    expect((await (await request(`/posts/${f.post}`, 'GET', author)).json()).post.restorableUntil).toBeUndefined();
    expect(await (await request(`/posts/${f.post}`)).json()).toEqual(publicSlot);
    for (const accountErasure of [true, false]) {
      const replay = await clearErasedPostRevisions(db.pool, { postId: f.post, accountErasure }, Date.now() + 10_000);
      expect(replay.clearedRevisions).toBe(0);
    }
    expect(await revisions(f.post)).toEqual(before);
  }
});

test('restoring a review whose slot now holds another live review answers 409', async () => {
  now = new Date();
  const subject = newId(route);
  const f = await fixture(author, 1, undefined, { kind: 'review', id: subject });
  expect((await request(`/posts/${f.post}`, 'DELETE', author)).status).toBe(204);
  const replacement = newId(route);
  await db.admin.query(
    `INSERT INTO content.thread(route,thread_id,author_account_id,board_id,title,visibility,security_revision,recorded_transaction_id,kind,review_subject_id,review_live,publication_place_id,published_at)
     VALUES ($1,$2,$3,$4,'Replacement','published',1,$2,'review',$5,true,$6,transaction_timestamp())`,
    [route, replacement, author, f.board, subject, GLOBAL_CONTEXT],
  );
  expect((await request(`/posts/${f.post}:restore`, 'POST', author)).status).toBe(409);
  expect((await (await request(`/posts/${f.post}`)).json()).post.removed).toBe(true);
});

test('the old permanent endpoint is unavailable to the author even with an active Trash item', async () => {
  now = new Date();
  const f = await fixture(author, 3);
  const before = await revisions(f.post);
  expect((await request(`/posts/${f.post}`, 'DELETE', author)).status).toBe(204);
  expect((await request(`/posts/${f.post}:erase`, 'POST', author, randomUUID(), { reason: 'Bypass' })).status).toBe(
    404,
  );
  expect(await revisions(f.post)).toEqual(before);
  expect((await request(`/posts/${f.post}:restore`, 'POST', author)).status).toBe(204);
});

test('post delete and restore stay bounded', async () => {
  now = new Date();
  const neighbour = await fixture();
  const population: Population = {
    name: 'soft-delete-neighbours',
    hotPartition: partitionOf(route),
    hotShare: 1,
    rows: () => {
      const post = newId(route),
        revision = newId(route);
      return {
        'content.post': [
          {
            route,
            post_id: post,
            thread_id: neighbour.thread,
            author_account_id: author,
            head_revision_id: revision,
            visibility: 'published',
            security_revision: 1,
            recorded_transaction_id: revision,
          },
        ],
        'content.revision': [
          {
            route,
            post_id: post,
            thread_id: neighbour.thread,
            revision_id: revision,
            body,
            body_sha256: createHash('sha256').update(body).digest(),
            search_text: 'Neighbour',
            licence: 'CC-BY-4.0',
            subject_ids: [],
            board_id: neighbour.board,
            availability: 'available',
            recorded_transaction_id: revision,
          },
        ],
      };
    },
  };
  let probe: Awaited<ReturnType<typeof fixture>>;
  let warm: Awaited<ReturnType<typeof fixture>>;
  const report = await checkGrowth(db, {
    name: 'post delete and restore stay bounded',
    scales: [64, 256, 1024],
    repetitions: 1,
    bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
    async grow(_db, scale, previous) {
      await seed(db, population, { from: previous, to: scale });
      probe = await fixture(author, 3, neighbour);
      warm = await fixture(author, 3, neighbour);
    },
    async warmup() {
      expect((await request(`/posts/${warm.post}`, 'DELETE', author)).status).toBe(204);
      expect((await request(`/posts/${warm.post}:restore`, 'POST', author)).status).toBe(204);
    },
    async operation() {
      expect((await request(`/posts/${probe.post}`, 'DELETE', author)).status).toBe(204);
      expect((await request(`/posts/${probe.post}:restore`, 'POST', author)).status).toBe(204);
    },
  });
  expect(report.samples.map((s) => s.scale)).toEqual([64, 256, 1024]);
});

test('restored reply events re-admit author items and delayed erasure cannot remove them', async () => {
  now = new Date();
  const parent = await fixture();
  const reply = await fixture(author, 2, parent);
  expect((await request(`/posts/${reply.post}`, 'DELETE', author)).status).toBe(204);
  expect((await request(`/posts/${reply.post}:restore`, 'POST', author)).status).toBe(204);
  const events = (
    await db.admin.query(
      `SELECT id::text,type,data,position::text,epoch FROM core.outbox
    WHERE partition_no=$1 AND subject=$2 ORDER BY position`,
      [partitionOf(route), reply.post],
    )
  ).rows;
  const effect = createAuthorItemEffect(db.pool);
  const convert = (row: (typeof events)[number]) => ({
    specversion: '1.0' as const,
    id: row.id,
    source: `urn:rezics:log:${partitionOf(route)}.${row.epoch}`,
    type: row.type,
    subject: reply.post,
    time: now.toISOString(),
    datacontenttype: 'application/json' as const,
    sequence: row.position.padStart(19, '0'),
    data: row.data,
  });
  await effect.run(convert(events[1]!));
  await effect.run(convert(events[0]!));
  await effect.run(convert(events[1]!));
  const listed = await (await request(`/accounts/${author}/posts`, 'GET', author)).json();
  expect(listed.posts.map((p: { id: string }) => p.id)).toContain(reply.post);
  expect(listed.posts.map((p: { id: string }) => p.id)).not.toContain(parent.post);
});

test('soft delete retains its authorized receipt replay while restore requires current authority', async () => {
  now = new Date();
  await db.admin.query(
    `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
    VALUES ($1,$2,$2,'account:read','(,)',$2)`,
    [routeOf(author), author],
  );
  const f = await fixture();
  const key = randomUUID();
  const first = await request(`/posts/${f.post}`, 'DELETE', author, key);
  expect(first.status).toBe(204);
  await db.admin.query(
    "DELETE FROM access.resource_role_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND grant_role='content.post.owner'",
    [route, f.post, author],
  );
  const replay = await request(`/posts/${f.post}`, 'DELETE', author, key);
  expect(replay.status).toBe(204);
  expect(first.headers.get('rezics-session-token')).not.toBeNull();
  expect(replay.headers.get('rezics-session-token')).toBe(first.headers.get('rezics-session-token'));
  expect((await request(`/posts/${f.post}`, 'DELETE', author)).status).toBe(403);
  expect((await request(`/posts/${f.post}:restore`, 'POST', author)).status).toBe(404);
  expect((await revisions(f.post))[0].body).toEqual(body);
});

test('restoring an opening post re-admits place, subject, author and reaction reads', async () => {
  now = new Date();
  const subject = newId(route);
  const f = await fixture(author, 3, undefined, { kind: 'discussion', id: subject });
  await db.admin.query(
    "INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id) VALUES ($1,$2,'schema:Book',$2)",
    [route, subject],
  );
  await db.admin.query(
    `INSERT INTO content.publication_policy_thread(route,board_id,thread_id,created_at,published_at,source_epoch,source_position)
    VALUES ($1,$2,$3,now(),now(),1,1)`,
    [routeOf(f.board), f.board, f.thread],
  );
  await db.admin.query(
    `INSERT INTO content.subject_thread(route,subject_id,thread_route,thread_id,place_id,kind,last_activity_at,source_epoch,source_position)
    VALUES ($1,$2,$1,$3,$4,'discussion',now(),1,1)`,
    [route, subject, f.thread, GLOBAL_CONTEXT],
  );
  await db.admin.query(
    `INSERT INTO content.author_item(route,author_account_id,item_kind,item_id,thread_id,thread_kind,created_at,source_epoch,source_position)
    VALUES ($1,$2,'thread',$3,$3,'discussion',now(),1,1)`,
    [routeOf(author), author, f.thread],
  );
  await db.admin.query(
    `INSERT INTO content.reaction_total(route,target_id,kind,count,source_epoch,source_position)
    VALUES ($1,$2,'like',3,1,1)`,
    [route, f.post],
  );
  const paths = [
    `/publication-places/${GLOBAL_CONTEXT}/threads?kind=discussion`,
    `/subjects/${subject}/threads?place=${GLOBAL_CONTEXT}&kind=discussion`,
    `/accounts/${author}/threads`,
  ];
  const listed = async (path: string) => (await (await request(path, 'GET', author)).json()).threads;
  for (const path of paths) expect((await listed(path)).map((t: { id: string }) => t.id)).toContain(f.thread);
  const posts = async () => (await (await request(`/threads/${f.thread}/posts`)).json()).posts;
  expect((await posts())[0].reactions).toEqual({ like: 3 });
  expect((await request(`/posts/${f.post}`, 'DELETE', author)).status).toBe(204);
  for (const path of paths) {
    const threads = await listed(path);
    if (path.startsWith('/accounts/')) expect(threads.map((t: { id: string }) => t.id)).not.toContain(f.thread);
    else {
      expect(threads).toHaveLength(1);
      expect(threads[0].title).toBeNull();
      expect(threads[0].firstPost).toMatchObject({ removed: true, body: null });
    }
  }
  expect((await posts())[0]).toMatchObject({ id: f.post, removed: true, body: null });
  expect((await posts())[0].reactions).toBeUndefined();
  // An unrelated native grant never substitutes for the exact author's identity.
  await db.admin.query(
    `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
    VALUES ($1,$2,$3,'post:delete','(,)',$2)`,
    [route, f.post, other],
  );
  expect((await request(`/posts/${f.post}:restore`, 'POST', other)).status).toBe(404);
  expect((await request(`/posts/${f.post}:restore`, 'POST', author)).status).toBe(204);
  for (const path of paths) expect((await listed(path)).map((t: { id: string }) => t.id)).toContain(f.thread);
  expect((await posts())[0].reactions).toEqual({ like: 3 });
});

test('restoring a review with an empty slot makes that same review live again', async () => {
  now = new Date();
  const f = await fixture(author, 2, undefined, { kind: 'review', id: newId(route) });
  const before = await revisions(f.post);
  expect((await request(`/posts/${f.post}`, 'DELETE', author)).status).toBe(204);
  expect((await request(`/posts/${f.post}:restore`, 'POST', author)).status).toBe(204);
  expect(
    (await db.admin.query('SELECT review_live FROM content.thread WHERE route=$1 AND thread_id=$2', [route, f.thread]))
      .rows[0].review_live,
  ).toBe(true);
  expect(await revisions(f.post)).toEqual(before);
});
