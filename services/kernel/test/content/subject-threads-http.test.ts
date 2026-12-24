import { afterAll, beforeAll, expect, test } from 'bun:test';
import { documentText, fromMarkdown, fromPlainText, type DocumentSnapshot } from '@rezics/document';
import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { createKernel } from '../../src/http/kernel.ts';
import type { ReviewVoteCitation } from '../../src/content/model.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/standard-question.ts';
import { composeContentFeed } from '../../src/composition/content.ts';
import { SESSION_HEADER } from '../../src/http/request.ts';
import { newId } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { TEST_REQUEST_DEADLINE_MS } from '../support/test-kernel.ts';

const routeKey = new Uint8Array(32).fill(7);
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(8)]]) };
const threadRoute = 0x1234;
const subjectRoute = 0x6789;
const authorId = newId(0x9abc);
let db: Awaited<ReturnType<typeof openGrowthDatabase>>;
let app: ReturnType<typeof createKernel>;

beforeAll(async () => {
  db = await openGrowthDatabase();
  app = createKernel({
    pool: db.pool,
    routeKey,
    tokens,
    receiptKeys: testReceiptKeys(),
    requestDeadlineMs: TEST_REQUEST_DEADLINE_MS,
  });
  composeContentFeed();
  app.compile();
  db.pool.options.max = 1;
});

afterAll(async () => {
  await db?.close();
});

async function subject(visibility = 'visible') {
  const id = newId(subjectRoute);
  await db.admin.query(
    `INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id,visibility,security_revision)
     VALUES ($1,$2,'schema:Book',$2,$3,1)`,
    [subjectRoute, id, visibility],
  );
  return id;
}

async function globalPolicy(kind: 'discussion' | 'review' = 'discussion') {
  const id = await readPublicationPolicy(db.pool, { placeId: GLOBAL_CONTEXT, kind }, Date.now() + 10000);
  if (!id) throw new Error(`Missing Global publication policy for ${kind}`);
  return id;
}

async function thread(
  subjectId: string,
  policyId: string,
  options: {
    activityAt: string;
    publishedAt?: string;
    kind?: 'discussion' | 'review';
    visibility?: string;
    openingVisibility?: string;
    placeId?: string;
    title?: string;
    document?: DocumentSnapshot;
    citations?: readonly ReviewVoteCitation[];
  },
) {
  const id = newId(threadRoute);
  const postId = newId(threadRoute);
  const revisionId = newId(threadRoute);
  const threadAuthorId = options.kind === 'review' ? newId(threadRoute) : authorId;
  const document = options.document ?? fromPlainText(`Thread ${id}`);
  const body = Buffer.from(JSON.stringify(document));
  await db.admin.query('BEGIN');
  try {
    await db.admin.query(
      `INSERT INTO content.thread
       (route,thread_id,author_account_id,board_id,title,visibility,security_revision,recorded_transaction_id,first_post_id,created_at,kind,review_subject_id, publication_place_id, published_at)
       VALUES ($1,$2,$3,$4,$10,$5,1,$2,$6,$7,$8,$9,$11,$12)`,
      [
        threadRoute,
        id,
        threadAuthorId,
        policyId,
        options.visibility ?? 'published',
        postId,
        options.publishedAt ?? options.activityAt,
        options.kind ?? 'discussion',
        options.kind === 'review' ? subjectId : null,
        options.title ?? 'Thread title',
        GLOBAL_CONTEXT,
        options.publishedAt ?? null,
      ],
    );
    await db.admin.query(
      `INSERT INTO content.post
       (route,thread_id,post_id,author_account_id,head_revision_id,visibility,security_revision,recorded_transaction_id)
       VALUES ($1,$2,$3,$4,$5,$6,1,$3)`,
      [threadRoute, id, postId, threadAuthorId, revisionId, options.openingVisibility ?? 'published'],
    );
    await db.admin.query(
      `INSERT INTO content.revision
       (route,thread_id,post_id,revision_id,body,body_sha256,search_text,licence,subject_ids,board_id,availability,recorded_transaction_id,vote_citation)
       VALUES ($1,$2,$3,$4,$5,sha256($5),$6,'MIT',$7,$8,'available',$4,$9)`,
      [
        threadRoute,
        id,
        postId,
        revisionId,
        body,
        documentText(document),
        [subjectId],
        policyId,
        options.citations === undefined ? null : JSON.stringify(options.citations),
      ],
    );
    await db.admin.query(
      `INSERT INTO content.subject_thread
       (route,subject_id,thread_route,thread_id,place_id,kind,last_activity_at,source_epoch,source_position,published_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,1,1,$8)`,
      [
        subjectRoute,
        subjectId,
        threadRoute,
        id,
        options.placeId ?? GLOBAL_CONTEXT,
        options.kind ?? 'discussion',
        options.activityAt,
        options.publishedAt ?? null,
      ],
    );
    await db.admin.query('COMMIT');
  } catch (error) {
    await db.admin.query('ROLLBACK');
    throw error;
  }
  return id;
}

async function get(url: string) {
  const response = await app.handle(new Request(`http://kernel.test${url}`));
  return { response, body: await response.json() };
}

function path(subjectId: string, values: Record<string, string> = {}) {
  return `/v1/subjects/${subjectId}/threads?${new URLSearchParams(values)}`;
}

async function invalid(url: string) {
  const result = await get(url);
  expect(result.response.status).toBe(400);
  expect(result.response.headers.get('content-type')).toContain('application/problem+json');
  expect(result.body).toMatchObject({ code: 'invalid_request', effect_status: 'not_applicable' });
  expect(Object.keys(result.body).sort()).toEqual(
    ['type', 'title', 'status', 'code', 'retryable', 'effect_status', 'request_id'].sort(),
  );
  expect(result.response.headers.get(SESSION_HEADER)).toBeNull();
}

test('subject thread listing is mounted as a subject read and conceals unknown or unreadable subjects', async () => {
  expect(app.routes.filter((route) => route.path === '/v1/subjects/:id/threads')).toHaveLength(1);

  const unknown = newId(subjectRoute);
  expect((await get(path(unknown, { place: GLOBAL_CONTEXT, kind: 'discussion' }))).response.status).toBe(404);

  const hidden = await subject('hidden');
  expect((await get(path(hidden, { place: GLOBAL_CONTEXT, kind: 'discussion' }))).response.status).toBe(404);

  const readable = await subject();
  const empty = await get(path(readable, { place: GLOBAL_CONTEXT, kind: 'review' }));
  expect(empty.response.status).toBe(200);
  expect(empty.body).toMatchObject({
    threads: [],
    next: null,
    entry: { state: 'current', request: { subjectId: readable, placeId: GLOBAL_CONTEXT, kind: 'review' } },
    context: {
      subject: { id: readable, label: null, source: { partition: subjectRoute >> 4 } },
      place: { kind: 'global', id: GLOBAL_CONTEXT },
      kind: 'review',
    },
  });
  expect(empty.body).not.toHaveProperty('reviewTotal');
  const privatePage = await get(path(readable, { place: GLOBAL_CONTEXT, kind: 'review', following: '1' }));
  expect(privatePage.response.status).toBe(401);
  expect(privatePage.body).not.toHaveProperty('threads');
  const countedEmpty = await get(path(readable, { place: GLOBAL_CONTEXT, kind: 'review', reviewTotal: '1' }));
  expect(countedEmpty.response.status).toBe(200);
  expect(countedEmpty.body.reviewTotal).toEqual({ state: 'exact', value: 0 });
  const missingPlace = await get(path(readable, { place: newId(0x789a), kind: 'review' }));
  expect(missingPlace.response.status).toBe(404);
  expect(missingPlace.body).not.toHaveProperty('threads');
  for (const values of [
    { kind: 'discussion' },
    { place: GLOBAL_CONTEXT },
    { place: GLOBAL_CONTEXT, kind: 'other' },
    { place: GLOBAL_CONTEXT, kind: 'discussion', limit: '0' },
    { place: GLOBAL_CONTEXT, kind: 'discussion', q: 'title' },
    { place: GLOBAL_CONTEXT, kind: 'discussion', reviewTotal: '1' },
    { place: GLOBAL_CONTEXT, kind: 'discussion', following: '1' },
    { place: GLOBAL_CONTEXT, kind: 'discussion', stars: '4' },
    { place: GLOBAL_CONTEXT, kind: 'review', stars: '11' },
    { place: GLOBAL_CONTEXT, kind: 'review', stars: '4.5' },
    { place: GLOBAL_CONTEXT, kind: 'review', reviewTotal: '0' },
    { place: GLOBAL_CONTEXT, kind: 'review', q: '   ' },
    { place: GLOBAL_CONTEXT, kind: 'review', ratingQuestionId: 'standard' },
    { place: GLOBAL_CONTEXT, kind: 'discussion', limit: '21' },
    { place: GLOBAL_CONTEXT, kind: 'discussion', limit: '1.5' },
  ])
    await invalid(path(readable, values));
});

test('Subject entry resolves its place and purpose without exposing or accepting private policy IDs', async () => {
  const subjectId = await subject();
  const policyId = await globalPolicy();
  const first = await thread(subjectId, policyId, { activityAt: '2026-10-27T02:00:00.000Z' });
  await thread(subjectId, policyId, { activityAt: '2026-10-27T01:59:00.000Z' });
  const query = { place: GLOBAL_CONTEXT, kind: 'discussion', limit: '1' };
  const page = await get(path(subjectId, query));
  expect(page.response.status, JSON.stringify(page.body)).toBe(200);
  expect(page.body.entry).toMatchObject({
    state: 'current',
    request: { subjectId, placeId: GLOBAL_CONTEXT, kind: 'discussion' },
    actions: { createThread: 'sign-in' },
    observations: {
      subject: { partition: subjectRoute >> 4, epoch: expect.any(Number), position: expect.any(String) },
      place: { kind: 'global', id: GLOBAL_CONTEXT },
      policy: { initial: { position: expect.any(String) }, final: { position: expect.any(String) } },
      access: { initial: [expect.objectContaining({ position: expect.any(String) })] },
    },
  });
  expect(page.body.threads[0].id).toBe(first);
  expect(JSON.stringify(page.body.entry)).not.toContain(policyId);
  expect(page.body.next).toBeString();
  for (const board of [policyId, await globalPolicy('review'), newId(0x789a), 'not-an-id']) {
    await invalid(path(subjectId, { ...query, board }));
    await invalid(path(subjectId, { ...query, cursor: page.body.next, board }));
  }
});

test('subject thread pages sort by activity, bind signed cursors, and skip hidden or out-of-place candidates', async () => {
  const subjectId = await subject();
  const discussionPolicy = await globalPolicy();
  const otherPlace = newId(0x789a);
  const topHidden = await thread(subjectId, discussionPolicy, {
    activityAt: '2026-10-27T00:04:00.000Z',
    visibility: 'taken_down',
  });
  const openingHidden = await thread(subjectId, discussionPolicy, {
    openingVisibility: 'taken_down',
    activityAt: '2026-10-27T00:03:00.000Z',
  });
  const outOfPlace = await thread(subjectId, discussionPolicy, {
    activityAt: '2026-10-27T00:02:30.000Z',
    placeId: otherPlace,
  });
  const review = await thread(subjectId, await globalPolicy('review'), {
    activityAt: '2026-10-26T23:59:00.000Z',
    kind: 'review',
  });
  const newest = await thread(subjectId, discussionPolicy, { activityAt: '2026-10-27T00:01:00.000Z' });
  const nextNewest = await thread(subjectId, discussionPolicy, { activityAt: '2026-10-27T00:00:00.000Z' });

  const first = await get(path(subjectId, { place: GLOBAL_CONTEXT, kind: 'discussion', limit: '1' }));
  expect(first.response.status).toBe(200);
  expect(first.body.context).toMatchObject({
    subject: { id: subjectId },
    place: { kind: 'global', id: GLOBAL_CONTEXT },
    kind: 'discussion',
  });
  expect(first.body.threads.map((value: { id: string }) => value.id)).toEqual([newest]);
  const card = first.body.threads[0].card;
  expect(card).toMatchObject({
    state: 'current',
    presentation: { state: 'current', language: null, spoiler: false },
    media: { state: 'none', images: [] },
    parentContext: { kind: 'opening' },
    currentness: { source: 'current', place: 'current' },
  });
  expect(card.authors.thread.state).toMatch(/^(current|unavailable|withheld)$/);
  expect(card.actions.references).toBeArray();
  expect(card.reply.state).toMatch(/^(available|sign_in_required|denied|withheld|unavailable)$/);
  expect(card.watch.state).toMatch(/^(current|sign_in_required|unavailable|withheld)$/);
  expect(card.comments.state).toMatch(/^(current|unavailable|withheld)$/);
  if (card.comments.state === 'current') {
    expect(card.comments.count.kind).toMatch(/^(exact|lower-bound)$/);
    expect(card.comments.source.position).toMatch(/^\d+$/);
  }
  expect(first.body.next).toEqual(expect.any(String));
  expect(first.response.headers.get(SESSION_HEADER)).toEqual(expect.any(String));

  const second = await get(
    path(subjectId, { place: GLOBAL_CONTEXT, kind: 'discussion', limit: '1', cursor: first.body.next }),
  );
  expect(second.response.status).toBe(200);
  expect(second.body.context).toEqual(first.body.context);
  expect(second.body.threads.map((value: { id: string }) => value.id)).toEqual([nextNewest]);
  expect(second.body.threads.map((value: { id: string }) => value.id)).not.toContain(topHidden);
  expect(second.body.threads.map((value: { id: string }) => value.id)).not.toContain(openingHidden);
  expect(second.body.threads.map((value: { id: string }) => value.id)).not.toContain(outOfPlace);
  expect(second.body.threads.map((value: { id: string }) => value.id)).not.toContain(review);

  await invalid(path(subjectId, { place: GLOBAL_CONTEXT, kind: 'review', cursor: first.body.next }));
  await invalid(path(subjectId, { place: otherPlace, kind: 'discussion', cursor: first.body.next }));
  await invalid(
    path(subjectId, { place: GLOBAL_CONTEXT, kind: 'discussion', cursor: `${first.body.next.slice(0, -1)}x` }),
  );
});

test('thread disclosure changes take effect before the next page is returned', async () => {
  const subjectId = await subject();
  const policyId = await globalPolicy();
  const firstId = await thread(subjectId, policyId, { activityAt: '2026-10-27T01:00:00.000Z' });
  const secondId = await thread(subjectId, policyId, { activityAt: '2026-10-27T00:59:00.000Z' });

  const first = await get(path(subjectId, { place: GLOBAL_CONTEXT, kind: 'discussion', limit: '1' }));
  expect(first.body.threads.map((value: { id: string }) => value.id)).toEqual([firstId]);
  await db.admin.query(
    `UPDATE content.thread SET visibility='taken_down',security_revision=security_revision+1 WHERE route=$1 AND thread_id=$2`,
    [threadRoute, secondId],
  );
  const next = await get(
    path(subjectId, { place: GLOBAL_CONTEXT, kind: 'discussion', limit: '1', cursor: first.body.next }),
  );
  expect(next.response.status).toBe(200);
  expect(next.body.threads).toEqual([]);
  expect(next.body.next).toBeNull();
  expect(next.body.threads.map((value: { id: string }) => value.id)).not.toContain(secondId);
});

test('withdrawing one thread conceals its revisions without hiding other threads in the same place', async () => {
  const subjectId = await subject();
  const policyId = await globalPolicy();
  const direct = await thread(subjectId, policyId, {
    activityAt: '2026-10-27T01:00:00.000Z',
  });
  const withdrawn = await thread(subjectId, policyId, { activityAt: '2026-10-27T00:59:00.000Z' });
  const list = path(subjectId, { place: GLOBAL_CONTEXT, kind: 'discussion' });
  const revisionUrl = async (threadId: string) => {
    const result = await db.admin.query<{ post_id: string; revision_id: string }>(
      'SELECT post_id, revision_id FROM content.revision WHERE route=$1 AND thread_id=$2',
      [threadRoute, threadId],
    );
    const revision = result.rows[0]!;
    return `/v1/posts/${revision.post_id}/revisions/${revision.revision_id}`;
  };
  const directRevision = await revisionUrl(direct);
  const withdrawnRevision = await revisionUrl(withdrawn);
  const initial = await get(list);
  expect(initial.response.status, JSON.stringify(initial.body)).toBe(200);
  expect(initial.body.threads).toMatchObject([
    { id: direct, placeId: GLOBAL_CONTEXT },
    { id: withdrawn, placeId: GLOBAL_CONTEXT },
  ]);
  expect((await get(withdrawnRevision)).response.status).toBe(200);

  await db.admin.query(
    "UPDATE content.thread SET visibility='taken_down',security_revision=security_revision+1 WHERE route=$1 AND thread_id=$2",
    [threadRoute, withdrawn],
  );

  const current = await get(list);
  expect(current.response.status).toBe(200);
  expect(current.body.threads).toMatchObject([{ id: direct, placeId: GLOBAL_CONTEXT }]);
  const point = await get(`/v1/threads/${direct}`);
  expect(point.response.status).toBe(200);
  expect(point.body.thread).toMatchObject({ id: direct, placeId: GLOBAL_CONTEXT });
  expect((await get(directRevision)).response.status).toBe(200);
  const history = await get(directRevision.slice(0, directRevision.lastIndexOf('/')));
  expect(history.response.status, JSON.stringify(history.body)).toBe(200);
  expect(history.body.page).toMatchObject({
    conversation: { id: direct, placeId: GLOBAL_CONTEXT },
    place: { kind: 'global', id: GLOBAL_CONTEXT },
  });
  expect((await get(`/v1/threads/${withdrawn}`)).response.status).toBe(404);
  expect((await get(withdrawnRevision)).response.status).toBe(404);
});

test('publication cursors seek through tied openings and cannot cross orders', async () => {
  const subjectId = await subject();
  const policy = await globalPolicy('review');
  const publish = (publishedAt: string, activityAt = publishedAt) =>
    thread(subjectId, policy, { kind: 'review', activityAt, publishedAt });
  const bumped = await publish('2026-10-26T12:00:00.123455Z', '2026-10-27T12:00:00Z');
  const tied = [await publish('2026-10-26T12:00:00.123456Z'), await publish('2026-10-26T12:00:00.123456Z')].sort();
  const query = { place: GLOBAL_CONTEXT, kind: 'review', limit: '1', sort: 'newest' };
  const first = await get(path(subjectId, { ...query, reviewTotal: '1' }));
  expect(first.body).toMatchObject({
    sort: 'newest',
    threads: [{ id: tied[1] }],
    reviewTotal: { state: 'exact', value: 3 },
  });
  const second = await get(path(subjectId, { ...query, cursor: first.body.next }));
  expect(second.body.threads).toMatchObject([{ id: tied[0] }]);
  const last = await get(path(subjectId, { ...query, cursor: second.body.next }));
  expect(last.body).toMatchObject({ threads: [{ id: bumped }], next: null });
  const oldest = { ...query, sort: 'oldest' };
  await invalid(path(subjectId, { ...oldest, cursor: first.body.next }));
  expect((await get(path(subjectId, oldest))).body.threads).toMatchObject([{ id: bumped }]);
});

test('anonymous six-review previews use the production deadline and retain their continuation', async () => {
  const subjectId = await subject();
  const policyId = await globalPolicy('review');
  const ids: string[] = [];
  for (let index = 0; index < 7; index++)
    ids.push(await thread(subjectId, policyId, { kind: 'review', activityAt: `2026-10-27T01:00:0${6 - index}.000Z` }));
  const production = createKernel({ pool: db.pool, routeKey, tokens, receiptKeys: testReceiptKeys() });
  composeContentFeed();
  production.compile();
  const read = async (cursor?: string) => {
    const response = await production.handle(
      new Request(
        `http://kernel.test${path(subjectId, {
          place: GLOBAL_CONTEXT,
          kind: 'review',
          limit: '6',
          reviewTotal: '1',
          ...(cursor ? { cursor } : {}),
        })}`,
      ),
    );
    const body = await response.json();
    expect(response.status, JSON.stringify(body)).toBe(200);
    return body;
  };
  const first = await read();
  expect(first.threads.map((entry: { id: string }) => entry.id)).toEqual(ids.slice(0, 6));
  expect(first.threads.every((entry: { card: { state: string } }) => entry.card.state === 'current')).toBe(true);
  expect(first.context).toMatchObject({ subject: { id: subjectId }, place: { id: GLOBAL_CONTEXT }, kind: 'review' });
  expect(first.next).toEqual(expect.any(String));
  expect(first.reviewTotal).toEqual({ state: 'exact', value: 7 });
  const final = await read(first.next);
  expect(final.threads.map((entry: { id: string }) => entry.id)).toEqual(ids.slice(6));
  expect(final.next).toBeNull();
  expect(final.reviewTotal).toEqual({ state: 'incomplete' });
});

test('review text and cited criteria retain the bounded Subject frontier and current disclosure', async () => {
  const subjectId = await subject();
  const reviewPolicy = await globalPolicy('review');
  const ratingQuestionId = newId(0x2201);
  await db.admin.query(
    `INSERT INTO rating.question (id, revision, label, grain, minimum_units, maximum_units, step_units)
     VALUES ($1, 1, 'Translation quality', 'work', 0, 20, 1)`,
    [ratingQuestionId],
  );

  const kind = 'review';
  const title = 'Café [afterword]';
  const standard = { questionId: STANDARD_QUESTION_ID, revision: 1, units: 10 };
  const criterion = { questionId: ratingQuestionId, revision: 1, units: 10 };
  const add = (policyId: string, second: number, fields: Partial<Parameters<typeof thread>[2]>) =>
    thread(subjectId, policyId, { kind, activityAt: `2026-10-27T02:00:0${second}.000Z`, title, ...fields });
  const bodyOnly = await add(reviewPolicy, 8, {
    title: 'Another title',
    document: fromMarkdown('A **unique passage** >!concealed passage!< about an inlet.'),
    citations: [criterion],
  });
  const concealedThread = await add(reviewPolicy, 7, { visibility: 'taken_down', citations: [criterion] });
  const concealedOpening = await add(reviewPolicy, 6, { openingVisibility: 'taken_down', citations: [criterion] });
  await add(reviewPolicy, 5, { citations: [standard] });
  const match = await add(reviewPolicy, 4, { citations: [standard, criterion] });

  const query = {
    place: GLOBAL_CONTEXT,
    kind,
    limit: '1',
    q: '  CAFÉ [  ',
    ratingQuestionId,
    reviewTotal: '1',
  };
  const first = await get(path(subjectId, query));
  expect(first.response.status).toBe(200);
  expect(first.body).toMatchObject({ threads: [], next: expect.any(String), entry: { state: 'current' } });
  expect(first.body.reviewTotal).toEqual({ state: 'exact', value: 1 });

  const cursor = first.body.next as string;
  const next = await get(path(subjectId, { ...query, cursor, q: 'café [' }));
  expect(next.response.status).toBe(200);
  expect(next.body.next).toBeNull();
  expect(next.body.threads.map((row: { id: string }) => row.id)).toEqual([match]);

  for (const changed of [{ q: 'another' }, { reviewTagId: subjectId }, { ratingQuestionId: STANDARD_QUESTION_ID }]) {
    const mismatch = await get(path(subjectId, { ...query, ...changed, cursor }));
    expect(mismatch.response.status).toBe(400);
    expect(mismatch.body.code).toBe('invalid_cursor');
  }
  const body = await get(
    path(subjectId, { place: GLOBAL_CONTEXT, kind, q: 'UNIQUE PASSAGE', ratingQuestionId, reviewTotal: '1' }),
  );
  expect(body.response.status).toBe(200);
  expect(body.body.threads.map((row: { id: string }) => row.id)).toEqual([bodyOnly]);
  expect(body.body.reviewTotal).toEqual({ state: 'exact', value: 1 });
  for (const hidden of ['concealed passage', 'passage about an inlet', concealedThread, concealedOpening]) {
    const result = await get(path(subjectId, { place: GLOBAL_CONTEXT, kind, q: hidden, reviewTotal: '1' }));
    expect(result.response.status).toBe(200);
    expect(result.body).toMatchObject({ threads: [], next: null, reviewTotal: { state: 'exact', value: 0 } });
  }

  await db.admin.query('UPDATE rating.question SET revision = revision + 1 WHERE id = $1', [ratingQuestionId]);
  const oldCriterion = await get(path(subjectId, { ...query, cursor }));
  expect(oldCriterion.response.status).toBe(400);
  expect(oldCriterion.body.code).toBe('invalid_cursor');
});

test('star bands read only disclosed standard citations and bind continuation', async () => {
  const subjectId = await subject();
  const reviewPolicy = await globalPolicy('review');
  const custom = newId(0x2201);
  await db.admin.query(
    `INSERT INTO rating.question (id, revision, label, grain, minimum_units, maximum_units, step_units)
     VALUES ($1, 1, 'Pacing', 'work', 0, 20, 1)`,
    [custom],
  );
  const standard = (units: number) => ({ questionId: STANDARD_QUESTION_ID, units, revision: 7 });
  const customOnly = { questionId: custom, units: 16, revision: 3 };
  const add = (second: number, citations?: ReviewVoteCitation[], visibility = 'published') =>
    thread(subjectId, reviewPolicy, {
      visibility,
      kind: 'review',
      activityAt: `2026-10-27T02:30:0${second}.000Z`,
      title: 'Lantern',
      ...(citations ? { citations } : {}),
    });

  await add(8, [standard(16)], 'taken_down');
  const nine = await add(7, [standard(17)]);
  await add(6, [customOnly]);
  await add(5);
  const eight = await add(4, [customOnly, standard(16)]);
  const six = await add(3, [standard(12)]);
  const zero = await add(2, [standard(0)]);
  const ten = await add(1, [standard(20)]);

  const query = { place: GLOBAL_CONTEXT, kind: 'review', stars: '8', limit: '1', q: 'lantern', reviewTotal: '1' };
  const first = await get(path(subjectId, query));
  expect(first.response.status).toBe(200);
  expect(first.body).toMatchObject({
    threads: [],
    reviewQuery: { stars: 8, q: 'lantern' },
    reviewTotal: { state: 'exact', value: 1 },
    next: expect.any(String),
  });
  const cursor = first.body.next as string;
  const next = await get(path(subjectId, { ...query, cursor }));
  expect(next.response.status).toBe(200);
  expect(next.body.threads.map((row: { id: string }) => row.id)).toEqual([eight]);
  const mismatched = await get(path(subjectId, { ...query, cursor, stars: '5' }));
  expect(mismatched.response.status).toBe(400);
  expect(mismatched.body.code).toBe('invalid_cursor');
  for (const [stars, expected] of [
    ['10', ten],
    ['1', zero],
    ['6', six],
    ['9', nine],
  ] as const) {
    const result = await get(path(subjectId, { ...query, limit: '20', stars }));
    expect(result.response.status).toBe(200);
    expect(result.body.threads.map((row: { id: string }) => row.id)).toEqual([expected]);
  }
  const conflict = await get(path(subjectId, { ...query, ratingQuestionId: custom }));
  expect(conflict.response.status).toBe(400);
  expect(conflict.body.code).toBe('invalid_request');
});

test('review total exhaustion never exposes raw candidate counts', async () => {
  const subjectId = await subject();
  await db.admin.query(
    `INSERT INTO content.subject_thread
     (route,subject_id,thread_route,thread_id,place_id,kind,last_activity_at,source_epoch,source_position)
     SELECT $1,$2,$3,id,$4,'review','2026-10-27T01:00:00Z',1,1 FROM unnest($5::uuid[]) id`,
    [subjectRoute, subjectId, threadRoute, GLOBAL_CONTEXT, Array.from({ length: 201 }, () => newId(threadRoute))],
  );
  const first = await get(path(subjectId, { place: GLOBAL_CONTEXT, kind: 'review', limit: '1', reviewTotal: '1' }));
  expect(first.response.status).toBe(200);
  expect(first.body).toMatchObject({ threads: [], reviewTotal: { state: 'incomplete' }, next: expect.any(String) });
  expect(first.body.reviewTotal).not.toHaveProperty('value');
});
