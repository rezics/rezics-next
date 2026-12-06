import { afterAll, beforeAll, expect, test } from 'bun:test';
import { documentText, fromMarkdown, fromPlainText, type DocumentSnapshot } from '@rezics/document';
import { createKernel } from '../../src/http/kernel.ts';
import type { ReviewVoteCitation } from '../../src/content/model.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/standard-question.ts';
import { composeContentFeed } from '../../src/composition/content.ts';
import { openApiDocument } from '../../src/http/openapi.ts';
import { SESSION_HEADER } from '../../src/http/request.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { TEST_REQUEST_DEADLINE_MS } from '../support/test-kernel.ts';

const routeKey = new Uint8Array(32).fill(7);
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(8)]]) };
const boardRoute = 0x4321;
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

async function board(
  conceptId: string,
  visibility = 'published',
  realmId: string | null = null,
  purpose = 'discussion',
) {
  const id = newId(boardRoute);
  await db.admin.query(
    `INSERT INTO content.board
     (route,board_id,realm_id,subject_id,title,visibility,security_revision,recorded_transaction_id,purpose)
     VALUES ($1,$2,$3,$4,'Subject thread board',$5,1,$2,$6)`,
    [boardRoute, id, realmId, conceptId, visibility, purpose],
  );
  return id;
}

async function thread(
  subjectId: string,
  boardId: string,
  options: {
    activityAt: string;
    kind?: 'discussion' | 'review';
    visibility?: string;
    openingVisibility?: string;
    inheritedAudience?: boolean;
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
       (route,thread_id,author_account_id,board_id,title,visibility,security_revision,recorded_transaction_id,first_post_id,created_at,kind,review_subject_id, publication_place_id, publication_audience_id)
       VALUES ($1,$2,$3,$4,$10,$5,1,$2,$6,$7,$8,$9,
         COALESCE((SELECT audience.realm_id FROM content.board audience WHERE audience.board_id = $4), '00000000-0000-8000-8000-000000000000'::uuid), $11)`,
      [
        threadRoute,
        id,
        threadAuthorId,
        boardId,
        options.visibility ?? 'published',
        postId,
        options.activityAt,
        options.kind ?? 'discussion',
        options.kind === 'review' ? subjectId : null,
        options.title ?? 'Thread title',
        options.inheritedAudience === false ? null : boardId,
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
        boardId,
        options.citations === undefined ? null : JSON.stringify(options.citations),
      ],
    );
    await db.admin.query(
      `INSERT INTO content.subject_thread
       (route,subject_id,thread_route,thread_id,place_id,kind,last_activity_at,source_epoch,source_position)
       VALUES ($1,$2,$3,$4,$5,$6,$7,1,1)`,
      [
        subjectRoute,
        subjectId,
        threadRoute,
        id,
        options.placeId ?? GLOBAL_CONTEXT,
        options.kind ?? 'discussion',
        options.activityAt,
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
  const operation = openApiDocument(app).paths['/v1/subjects/{id}/threads']?.get;
  expect(operation?.operationId).toBe('subject_threads.list');
  expect(operation?.['x-action']).toBe('subject:read');
  for (const name of ['board', 'q', 'ratingQuestionId', 'stars', 'reviewTotal'])
    expect(operation?.parameters).toContainEqual(expect.objectContaining({ name, in: 'query' }));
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
    entry: { state: 'not_selected', request: { subjectId: readable, placeId: GLOBAL_CONTEXT, kind: 'review' } },
    context: {
      subject: { id: readable, label: null, source: { partition: subjectRoute >> 4 } },
      place: { kind: 'global', id: GLOBAL_CONTEXT },
      kind: 'review',
    },
  });
  expect(empty.body).not.toHaveProperty('reviewTotal');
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
    { place: GLOBAL_CONTEXT, kind: 'discussion', stars: '4' },
    { place: GLOBAL_CONTEXT, kind: 'review', stars: '6' },
    { place: GLOBAL_CONTEXT, kind: 'review', stars: '4.5' },
    { place: GLOBAL_CONTEXT, kind: 'review', reviewTotal: '0' },
    { place: GLOBAL_CONTEXT, kind: 'review', q: '   ' },
    { place: GLOBAL_CONTEXT, kind: 'review', ratingQuestionId: 'standard' },
    { place: GLOBAL_CONTEXT, kind: 'discussion', limit: '21' },
    { place: GLOBAL_CONTEXT, kind: 'discussion', limit: '1.5' },
  ])
    await invalid(path(readable, values));
});

test('explicit Subject Board entry requires the exact current Subject, place and purpose', async () => {
  const subjectId = await subject();
  const boardId = await board(subjectId);
  const otherSubject = await subject();
  const unrelatedBoard = await board(otherSubject);
  const hiddenBoard = await board(subjectId, 'taken_down');
  const firstThread = await thread(subjectId, boardId, { activityAt: '2026-10-27T02:00:00.000Z' });
  await thread(subjectId, boardId, { activityAt: '2026-10-27T01:59:00.000Z' });

  const query = { place: GLOBAL_CONTEXT, kind: 'discussion', limit: '1' };
  const plain = await get(path(subjectId, query));
  const selected = await get(path(subjectId, { ...query, board: boardId }));
  expect(selected.response.status).toBe(200);
  expect(selected.body.entry).toMatchObject({
    state: 'current',
    request: { subjectId, placeId: GLOBAL_CONTEXT, kind: 'discussion', selectedBoardId: boardId },
    board: { id: boardId, realmId: null, purpose: 'discussion' },
    actions: { createThread: 'sign-in' },
    observations: {
      subject: { partition: subjectRoute >> 4, epoch: expect.any(Number), position: expect.any(String) },
      place: { kind: 'global', id: GLOBAL_CONTEXT },
      board: { initial: { position: expect.any(String) }, final: { position: expect.any(String) } },
      access: { initial: [expect.objectContaining({ position: expect.any(String) })] },
    },
  });
  expect(selected.body.threads).toEqual(plain.body.threads);
  expect(selected.body.threads[0].id).toBe(firstThread);
  expect(selected.body.context).toEqual(plain.body.context);

  for (const selectedBoard of [unrelatedBoard, hiddenBoard]) {
    const concealed = await get(path(subjectId, { ...query, board: selectedBoard }));
    expect(concealed.response.status).toBe(200);
    expect(concealed.body.entry).toMatchObject({ state: 'concealed' });
    expect(concealed.body.entry).not.toHaveProperty('board');
    expect(concealed.body.threads).toEqual(plain.body.threads);
  }
  const wrongPurpose = await get(path(subjectId, { place: GLOBAL_CONTEXT, kind: 'review', board: boardId }));
  expect(wrongPurpose.body.entry).toMatchObject({ state: 'concealed' });
  await invalid(path(subjectId, { ...query, board: 'not-a-content-id' }));
  await invalid(path(subjectId, { ...query, cursor: plain.body.next, board: boardId }));
});

test('subject thread pages sort by activity, bind signed cursors, and skip hidden or out-of-place candidates', async () => {
  const subjectId = await subject();
  const visibleBoard = await board(subjectId);
  const hiddenBoard = await board(subjectId, 'taken_down');
  const otherPlace = newId(0x789a);
  const topHidden = await thread(subjectId, visibleBoard, {
    activityAt: '2026-10-27T00:04:00.000Z',
    visibility: 'taken_down',
  });
  const containerHidden = await thread(subjectId, hiddenBoard, { activityAt: '2026-10-27T00:03:00.000Z' });
  const outOfPlace = await thread(subjectId, visibleBoard, {
    activityAt: '2026-10-27T00:02:30.000Z',
    placeId: otherPlace,
  });
  const review = await thread(subjectId, visibleBoard, {
    activityAt: '2026-10-26T23:59:00.000Z',
    kind: 'review',
  });
  const newest = await thread(subjectId, visibleBoard, { activityAt: '2026-10-27T00:01:00.000Z' });
  const nextNewest = await thread(subjectId, visibleBoard, { activityAt: '2026-10-27T00:00:00.000Z' });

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
  expect(second.body.threads.map((value: { id: string }) => value.id)).not.toContain(containerHidden);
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
  const boardId = await board(subjectId);
  const firstId = await thread(subjectId, boardId, { activityAt: '2026-10-27T01:00:00.000Z' });
  const secondId = await thread(subjectId, boardId, { activityAt: '2026-10-27T00:59:00.000Z' });

  const first = await get(path(subjectId, { place: GLOBAL_CONTEXT, kind: 'discussion', limit: '1' }));
  expect(first.body.threads.map((value: { id: string }) => value.id)).toEqual([firstId]);
  await db.admin.query(
    `UPDATE content.board SET visibility='taken_down',security_revision=security_revision+1 WHERE route=$1 AND board_id=$2`,
    [routeOf(boardId), boardId],
  );
  const next = await get(
    path(subjectId, { place: GLOBAL_CONTEXT, kind: 'discussion', limit: '1', cursor: first.body.next }),
  );
  expect(next.response.status).toBe(200);
  expect(next.body.threads).toEqual([]);
  expect(next.body.next).toBeNull();
  expect(next.body.threads.map((value: { id: string }) => value.id)).not.toContain(secondId);
});

test('publication place reads remain independent of a retained audience on the same policy', async () => {
  const subjectId = await subject();
  const policyId = await board(subjectId);
  const direct = await thread(subjectId, policyId, {
    activityAt: '2026-10-27T01:00:00.000Z',
    inheritedAudience: false,
  });
  const inherited = await thread(subjectId, policyId, { activityAt: '2026-10-27T00:59:00.000Z' });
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
  const inheritedRevision = await revisionUrl(inherited);
  const initial = await get(list);
  expect(initial.response.status, JSON.stringify(initial.body)).toBe(200);
  expect(initial.body.threads).toMatchObject([
    { id: direct, placeId: GLOBAL_CONTEXT, audienceId: null },
    { id: inherited, placeId: GLOBAL_CONTEXT, audienceId: policyId },
  ]);
  expect((await get(inheritedRevision)).response.status).toBe(200);

  await db.admin.query(
    "UPDATE content.board SET visibility='taken_down',security_revision=security_revision+1 WHERE route=$1 AND board_id=$2",
    [routeOf(policyId), policyId],
  );

  const current = await get(list);
  expect(current.response.status).toBe(200);
  expect(current.body.threads).toMatchObject([{ id: direct, placeId: GLOBAL_CONTEXT }]);
  const point = await get(`/v1/threads/${direct}`);
  expect(point.response.status).toBe(200);
  expect(point.body.thread).toMatchObject({ id: direct, placeId: GLOBAL_CONTEXT, audienceId: null });
  expect((await get(directRevision)).response.status).toBe(200);
  const history = await get(directRevision.slice(0, directRevision.lastIndexOf('/')));
  expect(history.response.status, JSON.stringify(history.body)).toBe(200);
  expect(history.body.page).toMatchObject({
    conversation: { id: direct, placeId: GLOBAL_CONTEXT, audienceId: null },
    place: { kind: 'global', id: GLOBAL_CONTEXT },
    board: null,
  });
  expect((await get(`/v1/threads/${inherited}`)).response.status).toBe(404);
  expect((await get(inheritedRevision)).response.status).toBe(404);
});

test('anonymous six-review previews use the production deadline and retain their continuation', async () => {
  const subjectId = await subject();
  const boardId = await board(subjectId, 'published', null, 'reviews');
  const ids: string[] = [];
  for (let index = 0; index < 7; index++)
    ids.push(await thread(subjectId, boardId, { kind: 'review', activityAt: `2026-10-27T01:00:0${6 - index}.000Z` }));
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
  const selectedBoard = await board(subjectId, 'published', null, 'reviews');
  const otherBoard = await board(subjectId, 'published', null, 'reviews');
  const privateBoard = await board(subjectId, 'taken_down', null, 'reviews');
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
  const add = (boardId: string, second: number, fields: Partial<Parameters<typeof thread>[2]>) =>
    thread(subjectId, boardId, { kind, activityAt: `2026-10-27T02:00:0${second}.000Z`, title, ...fields });
  const bodyOnly = await add(selectedBoard, 8, {
    title: 'Another title',
    document: fromMarkdown('A **unique passage** >!concealed passage!< about an inlet.'),
    citations: [criterion],
  });
  const concealedBoard = await add(privateBoard, 7, { citations: [criterion] });
  const concealedOpening = await add(selectedBoard, 6, { openingVisibility: 'taken_down', citations: [criterion] });
  await add(selectedBoard, 5, { citations: [standard] });
  const match = await add(otherBoard, 4, { citations: [standard, criterion] });

  const query = {
    place: GLOBAL_CONTEXT,
    kind,
    limit: '1',
    board: selectedBoard,
    q: '  CAFÉ [  ',
    ratingQuestionId,
    reviewTotal: '1',
  };
  const first = await get(path(subjectId, query));
  expect(first.response.status).toBe(200);
  expect(first.body).toMatchObject({ threads: [], next: expect.any(String), entry: { board: { id: selectedBoard } } });
  expect(first.body.reviewTotal).toEqual({ state: 'exact', value: 1 });

  const cursor = first.body.next as string;
  const next = await get(path(subjectId, { ...query, cursor, q: 'café [' }));
  expect(next.response.status).toBe(200);
  expect(next.body.next).toBeNull();
  expect(next.body.threads.map((row: { id: string }) => row.id)).toEqual([match]);

  for (const changed of [{ q: 'another' }, { ratingQuestionId: STANDARD_QUESTION_ID }]) {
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
  for (const hidden of ['concealed passage', 'passage about an inlet', concealedBoard, concealedOpening]) {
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
  const publicBoard = await board(subjectId, 'published', null, 'reviews');
  const hiddenBoard = await board(subjectId, 'taken_down', null, 'reviews');
  const custom = newId(0x2201);
  await db.admin.query(
    `INSERT INTO rating.question (id, revision, label, grain, minimum_units, maximum_units, step_units)
     VALUES ($1, 1, 'Pacing', 'work', 0, 20, 1)`,
    [custom],
  );
  const standard = (units: number) => ({ questionId: STANDARD_QUESTION_ID, units, revision: 7 });
  const customOnly = { questionId: custom, units: 16, revision: 3 };
  const add = (second: number, citations?: ReviewVoteCitation[], boardId = publicBoard) =>
    thread(subjectId, boardId, {
      kind: 'review',
      activityAt: `2026-10-27T02:30:0${second}.000Z`,
      title: 'Lantern',
      ...(citations ? { citations } : {}),
    });

  await add(8, [standard(16)], hiddenBoard);
  const five = await add(7, [standard(17)]);
  await add(6, [customOnly]);
  await add(5);
  const four = await add(4, [customOnly, standard(16)]);
  const three = await add(3, [standard(12)]);
  const zero = await add(2, [standard(0)]);

  const query = { place: GLOBAL_CONTEXT, kind: 'review', stars: '4', limit: '1', q: 'lantern', reviewTotal: '1' };
  const first = await get(path(subjectId, query));
  expect(first.response.status).toBe(200);
  expect(first.body).toMatchObject({
    threads: [],
    reviewQuery: { stars: 4, q: 'lantern' },
    reviewTotal: { state: 'exact', value: 1 },
    next: expect.any(String),
  });
  const cursor = first.body.next as string;
  const next = await get(path(subjectId, { ...query, cursor }));
  expect(next.response.status).toBe(200);
  expect(next.body.threads.map((row: { id: string }) => row.id)).toEqual([four]);
  const mismatched = await get(path(subjectId, { ...query, cursor, stars: '5' }));
  expect(mismatched.response.status).toBe(400);
  expect(mismatched.body.code).toBe('invalid_cursor');
  for (const [stars, expected] of [
    ['1', zero],
    ['3', three],
    ['5', five],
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
