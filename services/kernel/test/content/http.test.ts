import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { normalizeDocument } from '@rezics/document';
import { createHash, randomUUID } from 'node:crypto';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { standingFixture } from '../access/standing-fixture.ts';
import type { KernelClient } from '@rezics/client';
import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { isProblemSchema } from '../../src/http/openapi.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { committedOpenApi } from '../support/committed-openapi.ts';
import { seedDiscussionPlaces } from './support/discussion-place-seed.ts';
import { actionCatalogue, SESSION_HEADER } from '../../src/http/request.ts';
import type { AccountActor } from '../../src/request/access.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { checkGrowth, openGrowthDatabase } from '../support/growth.ts';

const routeKey = new Uint8Array(32).fill(7);
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(8)]]) };
function assertContentClientRoutes(client: KernelClient) {
  const thread = client.threads({ id: 'thread-id' });
  const post = client.posts({ id: 'post-id' });
  const routes = {
    thread: { get: thread.get, posts: thread.posts, reaction: thread.reaction },
    post: { get: post.get, revisions: post.revisions, reaction: post.reaction },
  } satisfies {
    thread: { get: unknown; posts: unknown; reaction: unknown };
    post: { get: unknown; revisions: unknown; reaction: unknown };
  };
  void routes;
}
void assertContentClientRoutes;

const routes = [
  ['POST', '/v1/threads', 'thread:create', 201],
  ['GET', '/v1/threads/:id', 'thread:read', 200],
  ['POST', '/v1/threads/:id/posts', 'post:create', 201],
  ['GET', '/v1/threads/:id/posts', 'post:read', 200],
  ['GET', '/v1/posts/:id', 'post:read', 200],
  ['POST', '/v1/posts/:id/revisions', 'post:revise', 200],
  ['GET', '/v1/posts/:id/revisions', 'post:read', 200],
  ['GET', '/v1/posts/:id/revisions/:revisionId', 'post:read', 200],
  ['GET', '/v1/threads/:id/reading-page', 'thread:read', 200],
  ['GET', '/v1/publication-places/:placeId/threads', 'thread:read', 200],
] as const;

const snapshot = (text: string) =>
  normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'text',
    doc: {
      type: 'doc',
      content: [{ type: 'paragraph', attrs: { id: 'http-paragraph' }, content: [{ type: 'text', text }] }],
    },
  });

describe('content HTTP with native database adapters', () => {
  let db: Awaited<ReturnType<typeof openGrowthDatabase>>;
  let app: ReturnType<typeof createKernel>;
  let anonymousApp: ReturnType<typeof createKernel>;
  let fixture: Awaited<ReturnType<typeof standingFixture>>;
  let actor: AccountActor;
  let bearer: string;
  let boardId: string;
  const subjectIds = [newId(0x6789)];
  const input = (text = 'HTTP canonical content') => ({
    title: 'HTTP thread',
    body: snapshot(text),
    licence: 'CC-BY-SA-4.0',
    subjectIds,
    placeId: GLOBAL_CONTEXT,
    visibility: 'published',
  });

  beforeAll(async () => {
    db = await openGrowthDatabase();
    fixture = await standingFixture([], db.pool);
    await fixture.reset();
    ({ actor, bearer } = await fixture.context());
    app = createKernel({
      pool: db.pool,
      routeKey,
      tokens,
      access: fixture.access,
      writeRate: createWriteRateLimiter({ secret: 'content-http-test-only-secret-at-least-32-bytes' }),
    });
    anonymousApp = createKernel({ pool: db.pool, routeKey, tokens });
    const policy = await readPublicationPolicy(
      db.pool,
      { placeId: GLOBAL_CONTEXT, kind: 'discussion' },
      Date.now() + 10_000,
    );
    if (!policy) throw new Error('Missing Global discussion policy');
    boardId = policy;
    await fixture.grant(actor.accountId, 'thread:create', { route: 0, id: GLOBAL_CONTEXT });
    await fixture.grant(actor.accountId, 'board:read', { route: 0, id: boardId });
  });
  afterAll(async () => {
    await fixture?.close();
    await db?.close();
  });

  async function call(method: string, path: string, body?: unknown, key: string = randomUUID(), authenticated = true) {
    const response = await (authenticated ? app : anonymousApp).handle(
      new Request(`http://kernel.test${path}`, {
        method,
        headers: {
          ...(authenticated ? { authorization: `Bearer ${bearer}` } : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(key) }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    return { response, body: await response.json() };
  }

  async function create(text?: string, key?: string) {
    const result = await call('POST', '/v1/threads', input(text), key);
    expect(result.response.status).toBe(201);
    expect(result.response.headers.get('location')).toBe(`/v1/threads/${result.body.thread.id}`);
    expect(result.response.headers.get(SESSION_HEADER)).toBeTruthy();
    return result.body.thread;
  }

  async function effects() {
    // Inspection is outside measured operations, in the check runner's isolated file database.
    return Promise.all(
      ['content.thread', 'content.post', 'content.revision', 'core.receipt', 'core.outbox'].map(
        async (table) =>
          (await db.admin.query(`SELECT to_jsonb(row) AS value FROM ${table} AS row ORDER BY to_jsonb(row)::text`))
            .rows,
      ),
    );
  }

  test('thread, post, reading and publication routes mount once and publish their actions and problem responses', () => {
    const document = committedOpenApi();
    const actions = actionCatalogue(anonymousApp);
    for (const [method, path, action, success] of routes) {
      expect(anonymousApp.routes.filter((route) => route.method === method && route.path === path)).toHaveLength(1);
      const operation = document.paths[path.replace(/:([^/]+)/g, '{$1}')]?.[method.toLowerCase()];
      expect(operation?.['x-action']).toBe(action);
      expect(operation?.operationId).toMatch(/^[a-z][a-z_]*\.[a-z][a-z_]*$/);
      expect(operation?.responses?.[success]?.content?.['application/json']?.schema).toBeDefined();
      expect(actions.get(action)?.anonymous).toBe(method === 'GET');
      for (const status of method === 'POST' ? [400, 401, 403, 404, 413, 422, 500, 503] : [400, 401, 404, 500, 503]) {
        const schema = operation?.responses?.[status]?.content?.['application/problem+json']?.schema;
        expect(isProblemSchema(schema, document.components.schemas)).toBe(true);
      }
      if (method === 'POST') {
        expect(operation?.operationId).toBe(action.replace(':', '.'));
        expect(operation?.['x-rate-limit']).toEqual({ family: 'write', units: 1 });
        expect(operation?.requestBody?.content?.['application/json']?.schema).toMatchObject({
          additionalProperties: false,
        });
        expect(operation?.security).toEqual([{ bearerAuth: [] }]);
      } else {
        expect(operation?.security).toContainEqual({});
      }
    }
    expect(actions.has('subject:create')).toBe(true);
    expect(actions.has('subject:read')).toBe(true);
    expect(document.paths['/v1/threads/{id}/reading-page']?.get).toMatchObject({
      operationId: 'thread.reading_page',
      'x-resource-types': ['content.thread'],
      'x-exposure': 'public',
    });
    for (const path of Object.keys(document.paths)) {
      if (/^\/v1\/(?:threads|posts)\/\{[^}]+\}(?:\/|$)/.test(path)) {
        expect(path).toMatch(/^\/v1\/(?:threads|posts)\/\{id\}(?:\/|$)/);
      }
    }
  });

  test('canonical oversized body returns 413 without effects', async () => {
    const before = await effects();
    const result = await call('POST', '/v1/threads', input('x'.repeat(2 * 1024 * 1024)));
    expect(result.response.status).toBe(413);
    expect(result.response.headers.get('content-type')).toBe('application/problem+json');
    expect(result.body).toMatchObject({
      code: 'content_too_large',
      title: 'Content Too Large',
      retryable: false,
      effect_status: 'not_applied',
    });
    expect(result.response.headers.get('location')).toBeNull();
    expect(result.response.headers.get(SESSION_HEADER)).toBeNull();
    expect(await effects()).toEqual(before);
  });

  test('native thread post reply and revisions retain exact stored metadata and body-only defaults', async () => {
    const thread = await create();
    expect(thread).toMatchObject({ placeId: GLOBAL_CONTEXT, boardId });
    expect((await call('GET', `/v1/threads/${thread.id}`, undefined, undefined, false)).body.thread).toEqual({
      ...thread,
      reactions: {},
    });
    const postInput = { body: snapshot('Post bytes'), licence: 'MIT', subjectIds: [], boardId };
    const postResult = await call('POST', `/v1/threads/${thread.id}/posts`, postInput);
    expect(postResult.response.status).toBe(201);
    const post = postResult.body.post;
    expect(post).toMatchObject({ ...postInput, authorId: actor.accountId, threadId: thread.id, parentId: null });
    const reply = await call('POST', `/v1/threads/${thread.id}/posts`, { ...postInput, parentId: post.id });
    expect(reply.response.status).toBe(201);
    expect(reply.body.post.parentId).toBe(post.id);
    const revised = await call('POST', `/v1/posts/${post.id}/revisions`, { body: snapshot('New bytes') });
    expect(revised.response.status).toBe(200);
    expect(revised.body.post).toMatchObject({ licence: 'MIT', subjectIds: [], boardId, body: snapshot('New bytes') });
    expect(revised.body.post.revisionId).not.toBe(post.revisionId);
    const current = await call('GET', `/v1/posts/${post.id}`);
    const exact = await call('GET', `/v1/posts/${post.id}/revisions/${post.revisionId}`);
    expect(exact.response.status).toBe(200);
    expect(exact.body.post).toEqual({ ...post, revisedAt: current.body.post.revisedAt });
    const history = await call('GET', `/v1/posts/${post.id}/revisions?limit=1`);
    expect(history.response.status).toBe(200);
    expect(history.body.revisions).toHaveLength(1);
    expect(history.body.next).toEqual(expect.any(String));
    const page = await call('GET', `/v1/threads/${thread.id}/posts?limit=1`);
    expect(page.response.status).toBe(200);
    expect(page.body.posts).toHaveLength(1);
    expect(page.body.next).toEqual(expect.any(String));
    expect((await call('GET', `/v1/threads/${thread.id}/posts?limit=101`)).response.status).toBe(400);
    const stored = await db.admin.query(
      'SELECT body, licence, subject_ids, board_id FROM content.revision WHERE route = $1 AND thread_id = $2 AND post_id = $3 AND revision_id = $4',
      [post.route, thread.id, post.id, post.revisionId],
    );
    expect(stored.rows).toHaveLength(1);
    expect(JSON.parse(stored.rows[0].body.toString())).toEqual(post.body);
    expect(stored.rows[0]).toMatchObject({ licence: 'MIT', subject_ids: [], board_id: boardId });
  });

  test('replay hydrates the receipt revision through current disclosure after edit and erasure', async () => {
    const key = randomUUID();
    const thread = await create('Replay original sentinel', key);
    const path = `/v1/posts/${thread.firstPost.id}/revisions`;
    const revised = await call('POST', path, { body: snapshot('Replay current sentinel') });
    expect(revised.response.status).toBe(200);
    const current = await call('GET', `/v1/posts/${thread.firstPost.id}`);
    const beforeReplay = await effects();
    expect((await call('POST', '/v1/threads', input('Replay original sentinel'), key)).body.thread.firstPost).toEqual({
      ...thread.firstPost,
      revisedAt: current.body.post.revisedAt,
    });
    expect(await effects()).toEqual(beforeReplay);
    await db.admin.query(
      "UPDATE content.post SET availability = 'erased', security_revision = security_revision + 1 WHERE route = $1 AND thread_id = $2 AND post_id = $3",
      [thread.route, thread.id, thread.firstPost.id],
    );
    await db.admin.query(
      "UPDATE content.revision SET body = NULL, body_sha256 = NULL, search_text = NULL, availability = 'erased' WHERE route = $1 AND thread_id = $2 AND post_id = $3",
      [thread.route, thread.id, thread.firstPost.id],
    );
    const erasedEffects = await effects();
    const replay = await call('POST', '/v1/threads', input('Replay original sentinel'), key);
    expect(replay.response.status).toBe(201);
    expect(replay.body.thread.firstPost).toMatchObject({
      id: thread.firstPost.id,
      revisionId: thread.firstPost.revisionId,
      availability: 'erased',
      body: null,
    });
    expect(JSON.stringify(replay.body)).not.toContain('Replay original sentinel');
    expect(await effects()).toEqual(erasedEffects);
  });

  test('spoof fields reject atomically and concealed resources match missing404 without session or location', async () => {
    const before = await effects();
    const spoof = await call('POST', '/v1/threads', { ...input(), authorId: actor.accountId });
    expect(spoof.response.status).toBe(400);
    expect(spoof.body.code).toBe('invalid_request');
    expect(await effects()).toEqual(before);
    const thread = await create();
    await db.admin.query(
      "UPDATE content.thread SET visibility = 'taken_down', security_revision = security_revision + 1 WHERE route = $1 AND thread_id = $2",
      [thread.route, thread.id],
    );
    const hidden = await call('GET', `/v1/threads/${thread.id}`, undefined, undefined, false);
    const missing = await call('GET', `/v1/threads/${newId(thread.route)}`, undefined, undefined, false);
    expect(hidden.response.status).toBe(404);
    expect(missing.response.status).toBe(404);
    expect({ ...hidden.body, request_id: null }).toEqual({ ...missing.body, request_id: null });
    for (const result of [hidden, missing]) {
      expect(result.response.headers.get(SESSION_HEADER)).toBeNull();
      expect(result.response.headers.get('location')).toBeNull();
    }
  });

  test('checkGrowth proves the declared three-scale machine-independent bound', async () => {
    const thread = await create('Fixed measured bytes');
    // The measured read includes production Access, including its anonymous eligibility checks.
    const bytes = Buffer.from(JSON.stringify(snapshot('Unrelated seeded bytes')));
    const digest = createHash('sha256').update(bytes).digest();
    const report = await checkGrowth(db, {
      name: 'content HTTP bounded page with production Access and hot-partition distractors',
      scales: [32, 256, 2048],
      bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
      async grow(database, scale, previous) {
        // One seed method; setup and ANALYZE are deliberately outside capture.
        const count = (scale - previous) * 16;
        const distractorBoardRoute = routeOf(boardId)!;
        const distractors = Array.from({ length: count }, () => newId(thread.route));
        const revisionIds = Array.from({ length: count }, () => newId(thread.route));
        const threadIds = Array.from({ length: count }, () => newId(thread.route));
        const boardIds = Array.from({ length: count }, () => newId(distractorBoardRoute));
        const transactionIds = Array.from({ length: count }, () => randomUUID());
        const client = await database.admin.connect();
        try {
          await client.query('BEGIN');
          const places = await seedDiscussionPlaces(client, distractorBoardRoute, actor.accountId, boardIds);
          await client.query(
            `INSERT INTO content.thread
               (route, thread_id, author_account_id, board_id, title, visibility, security_revision, recorded_transaction_id, publication_place_id)
             SELECT $1::integer, thread_id, $2::uuid, board_id, 'Distractor thread', 'published', 1, transaction_id, place_id
             FROM unnest($3::uuid[], $4::uuid[], $5::uuid[], $6::uuid[]) AS row(thread_id, board_id, transaction_id, place_id)`,
            [thread.route, actor.accountId, threadIds, boardIds, transactionIds, places],
          );
          await client.query(
            `INSERT INTO content.post
               (route, thread_id, post_id, author_account_id, head_revision_id, visibility, security_revision, recorded_transaction_id)
             SELECT $1::integer, $2::uuid, post_id, $3::uuid, revision_id, 'published', 1, transaction_id
             FROM unnest($4::uuid[], $5::uuid[], $6::uuid[]) AS row(post_id, revision_id, transaction_id)`,
            [thread.route, thread.id, actor.accountId, distractors, revisionIds, transactionIds],
          );
          await client.query(
            `INSERT INTO content.revision
               (route, thread_id, post_id, revision_id, body, body_sha256, search_text, licence, subject_ids, board_id, availability, recorded_transaction_id)
             SELECT $1::integer, $2::uuid, post_id, revision_id, $3::bytea, $4::bytea, 'Unrelated seeded bytes', 'MIT', '{}'::uuid[], $5::uuid, 'available', transaction_id
             FROM unnest($6::uuid[], $7::uuid[], $8::uuid[]) AS row(post_id, revision_id, transaction_id)`,
            [thread.route, thread.id, bytes, digest, boardId, distractors, revisionIds, transactionIds],
          );
          // Populate every Access relation probed by anonymous final disclosure as
          // well as content relations, without changing the measured target's grants.
          await client.query(
            `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
             SELECT $1,id,$2,'post:read','(,)'::tstzrange,$3 FROM unnest($4::uuid[]) AS id`,
            [thread.route, actor.accountId, randomUUID(), distractors],
          );
          await client.query(
            `INSERT INTO access.resource_role_grant(route,resource_id,subject_id,grant_role,valid,transaction_id)
             SELECT $1,id,$2,'content.post.owner','(,)'::tstzrange,$3 FROM unnest($4::uuid[]) AS id`,
            [thread.route, actor.accountId, randomUUID(), distractors],
          );
          await client.query(
            `INSERT INTO access.resource_denial(route,resource_id,subject_id,action,reason,valid,transaction_id)
             SELECT $1,id,$2,'post:read','resource','(,)'::tstzrange,$3 FROM unnest($4::uuid[]) AS id`,
            [thread.route, fixture.recipient, randomUUID(), distractors],
          );
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
        await database.admin.query(
          'VACUUM (ANALYZE) community.realm, community.realm_revision, content.publication_policy, content.thread, content.post, content.revision, access.resource_grant, access.resource_role_grant, access.resource_denial',
        );
      },
      async operation() {
        // This app and its actual Access use the observed db.pool; P=2 and H remain fixed.
        const response = await anonymousApp.handle(
          new Request(`http://kernel.test/v1/threads/${thread.id}/posts?limit=2`),
        );
        expect(response.status).toBe(200);
        expect((await response.json()).posts).toHaveLength(2);
      },
    });
    expect(report.samples.map(({ scale }) => scale)).toEqual([32, 256, 2048]);
    for (const { cost } of report.samples) {
      expect(cost.statements).toBeGreaterThan(0);
      expect(cost.rows).toBeGreaterThan(0);
    }
    console.info(JSON.stringify(report));
  }, 180_000);
});
