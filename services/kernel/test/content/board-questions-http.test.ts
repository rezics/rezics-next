import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { applyBoardCandidate } from '../../src/content/board-projection.ts';
import { createKernel, type Kernel } from '../../src/http/kernel.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { TEST_REQUEST_DEADLINE_MS } from '../support/test-kernel.ts';
import { postPublicationFixture, type PublicationPost } from './support/post-publication-fixture.ts';

const answerOf = ({ id, revisionId }: PublicationPost) => ({ postId: id, revisionId });
type QuestionStatus = 'no-public-replies' | 'unaccepted' | 'answered' | 'incomplete';
type BoardRoute = 'with-replies' | 'threads';
type BoardItem = { id: string } | { thread: { id: string } };
type BoardRead = {
  questions?: { threadId: string; status: QuestionStatus; answer?: ReturnType<typeof answerOf> }[];
  threads: BoardItem[];
  pinnedThreads: BoardItem[];
  next: string | null;
};

function ids(items: BoardItem[]) {
  return items.map((item) => ('thread' in item ? item.thread.id : item.id));
}

async function request<T>(kernel: Kernel, path: string, status: number, bearer?: string, body?: object): Promise<T> {
  const headers = new Headers();
  if (bearer) headers.set('authorization', `Bearer ${bearer}`);
  if (body) {
    headers.set('content-type', 'application/json');
    headers.set('idempotency-key', JSON.stringify(crypto.randomUUID()));
  }
  const response = await kernel.handle(
    new Request(`https://content.test${path}`, {
      method: body ? 'PUT' : 'GET',
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
  );
  const text = await response.text();
  expect(response.status, `${path} ${text}`).toBe(status);
  return (text ? JSON.parse(text) : undefined) as T;
}

test('the configured publication place lists and searches public question states through reply and selection changes', async () => {
  const fixture = await postPublicationFixture();
  try {
    const placeId = fixture.realm.realmId;
    const boardId = await readPublicationPolicy(fixture.pool, { placeId, kind: 'discussion' }, Date.now() + 10000);
    if (!boardId) throw new Error('Missing Realm policy');
    let beforeFinalBoard: (() => Promise<void>) | undefined;
    const active = createKernel({
      pool: fixture.pool,
      access: fixture.system.access,
      routeKey: fixture.system.routeKey,
      tokens: fixture.system.tokenKeys,
      receiptKeys: testReceiptKeys(),
      requestDeadlineMs: TEST_REQUEST_DEADLINE_MS,
      content: {
        async pageDisclosureBarrier({ boardId: currentBoard, threadId }) {
          if (currentBoard !== boardId || threadId !== undefined) return;
          const pending = beforeFinalBoard;
          beforeFinalBoard = undefined;
          await pending?.();
        },
      },
      writeRate: createWriteRateLimiter({ secret: crypto.randomUUID() + crypto.randomUUID() }),
      ratePeer: () => '127.0.0.1',
    });
    const author = fixture.author.bearer;
    await request(active, '/v1/publication-places/' + placeId + '/answer-policy', 204, author, {
      mode: 'discussions',
      expectedRevision: 0,
    });
    const questionText = 'Can I find the navigationfolio manuscript?';
    const alternative = await fixture.thread('published', fromPlainText(questionText));
    const retainedReply = await fixture.reply(alternative.id);
    // Install the retained-head state produced by a completed author erasure.
    const marked = await fixture.pool.query(
      `UPDATE content.post SET author_erased=true
       WHERE route=$1 AND thread_id=$2 AND post_id=$3 AND head_revision_id=$4
         AND visibility='published' AND availability='available' AND NOT author_erased`,
      [routeOf(retainedReply.id), alternative.id, retainedReply.id, retainedReply.revisionId],
    );
    expect(marked.rowCount).toBe(1);
    const retained = await request<{ post: PublicationPost }>(active, `/v1/posts/${retainedReply.id}`, 200);
    expect(retained.post.revisionId).toBe(retainedReply.revisionId);
    const question = await fixture.thread('published', fromPlainText(questionText));
    const reply = await fixture.reply(question.id);
    const privateOnly = await fixture.thread('published', fromPlainText(questionText));
    const draft = await fixture.reply(privateOnly.id, 'draft');
    expect(draft.visibility).toBe('draft');
    await request(active, `/v1/posts/${draft.id}`, 404);
    const { post: protectedReply } = await fixture.command(`/v1/threads/${privateOnly.id}/posts`, {
      body: fromPlainText('Only readers with explicit access can see this reply.'),
      licence: 'MIT',
      visibility: 'protected',
    });
    await request(active, `/v1/posts/${protectedReply.id}`, 200, author);
    await request(active, `/v1/posts/${protectedReply.id}`, 404);
    const unrelated = await fixture.thread('published', fromPlainText('Where is the music archive?'));
    await fixture.reply(unrelated.id);

    const endpoints = ['with-replies', 'threads'] as const;
    const path = (endpoint: BoardRoute, query: Record<string, string> = {}, id = placeId) =>
      `/v1/publication-places/${id}/threads?${new URLSearchParams({ kind: 'discussion', sort: 'newest', ...(endpoint === 'with-replies' ? { includePublicReplies: '1' } : {}), ...query })}`;
    const read = (endpoint: BoardRoute, query?: Record<string, string>, bearer?: string) =>
      request<BoardRead>(active, path(endpoint, query), 200, bearer);
    const statusOnBoth = async (threadId: string, status: QuestionStatus, answer?: ReturnType<typeof answerOf>) => {
      for (const endpoint of endpoints) {
        const page = await read(endpoint);
        expect(ids(page.threads)).toContain(threadId);
        expect(page.questions).toContainEqual({ threadId, status, ...(answer ? { answer } : {}) });
      }
    };
    const selectionPath = `/v1/threads/${question.id}/accepted-answer`;
    const selection = () => request<{ selectionId: string | null }>(active, selectionPath, 200, author);
    const setAnswer = async (answer: ReturnType<typeof answerOf> | null) => {
      const { selectionId } = await selection();
      await request(active, selectionPath, 204, author, { expectedSelectionId: selectionId, answer });
    };

    // A protected reply counts only for an admitted visitor.
    await statusOnBoth(privateOnly.id, 'no-public-replies');
    for (const endpoint of endpoints) {
      expect((await read(endpoint, { questionStatus: 'unaccepted' }, author)).questions).toContainEqual({
        threadId: privateOnly.id,
        status: 'unaccepted',
      });
      const filtered = await read(endpoint, { questionStatus: 'no-public-replies' });
      expect(ids(filtered.threads)).toEqual([privateOnly.id]);
      expect(filtered.questions).toEqual([{ threadId: privateOnly.id, status: 'no-public-replies' }]);
    }
    await statusOnBoth(question.id, 'unaccepted');
    await statusOnBoth(alternative.id, 'unaccepted');

    // A newer row matches only the text and another matches only the status. Neither spends the result limit.
    const search = { query: 'navigationfolio', questionStatus: 'unaccepted', limit: '1' };
    const first = await read('threads', search);
    expect(ids(first.threads)).toEqual([question.id]);
    expect(first.questions).toEqual([{ threadId: question.id, status: 'unaccepted' }]);
    if (!first.next) throw new Error('The filtered search omitted its continuation');
    const second = await read('threads', { ...search, cursor: first.next });
    expect(ids(second.threads)).toEqual([alternative.id]);
    // Retained public content is still a reply. Activity carries no author identity.
    expect(second.threads).toMatchObject([
      { id: alternative.id, activity: { replyStatus: 'unaccepted', latestReply: { postId: retainedReply.id } } },
    ]);
    expect(second.questions).toEqual([{ threadId: alternative.id, status: 'unaccepted' }]);
    expect(second.next).toBeNull();
    await request(active, path('threads', { ...search, questionStatus: 'answered', cursor: first.next }), 400);
    await request(active, path('threads', { ...search, query: 'music', cursor: first.next }), 400);

    await setAnswer(answerOf(reply));
    await statusOnBoth(question.id, 'answered', answerOf(reply));
    await setAnswer(null);
    await statusOnBoth(question.id, 'unaccepted');

    // The selected revision stays resolved after editing while the exact old version is still public.
    await setAnswer(answerOf(reply));
    const changed = await fixture.revise(reply, { body: fromPlainText('A newer public reply remains available.') });
    expect(changed.status, JSON.stringify(changed.value)).toBe(200);
    const head = changed.value.post as PublicationPost;
    expect(head.revisionId).not.toBe(reply.revisionId);
    await statusOnBoth(question.id, 'answered', answerOf(reply));
    await fixture.command(
      `/v1/posts/${reply.id}:restrictRevision`,
      { revisionId: reply.revisionId, mode: 'public', reason: 'Withdraw the old answer revision' },
      200,
    );
    await request(active, `/v1/posts/${reply.id}/revisions/${reply.revisionId}`, 404);
    const currentReply = await request<{ post: PublicationPost }>(active, `/v1/posts/${reply.id}`, 200);
    expect(currentReply.post.revisionId).toBe(head.revisionId);
    await statusOnBoth(question.id, 'unaccepted');

    // A second Realm has no policy yet.
    const { realm: ordinary } = await fixture.command('/v1/realms', {
      title: 'Ordinary discussion',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT,
    });
    const { thread: ordinaryThread } = await fixture.command('/v1/threads', {
      placeId: ordinary.realmId,
      kind: 'discussion',
      title: 'Ordinary discussion',
      body: fromPlainText('This Board uses ordinary discussions.'),
      licence: 'MIT',
      subjectIds: [],
      visibility: 'published',
    });
    for (const endpoint of endpoints) {
      const page = await request<BoardRead>(active, path(endpoint, {}, ordinary.realmId), 200);
      expect(page).not.toHaveProperty('questions');
      expect(ids(page.threads)).toContain(ordinaryThread.id);
      await request(active, path(endpoint, { questionStatus: 'unaccepted' }, ordinary.realmId), 400);
    }

    // A rejected reply prefix larger than one proof window cannot hide a later match.
    const long = await fixture.thread('published', fromPlainText('Concealedprefix discussion'));
    for (let i = 0; i < 25; i++) await fixture.reply(long.id, 'draft');
    await fixture.reply(long.id);
    await statusOnBoth(long.id, 'incomplete');
    const suffix = { query: 'Concealedprefix', questionStatus: 'unaccepted' };
    const partial = await read('threads', suffix);
    expect(partial.threads).toEqual([]);
    if (!partial.next) throw new Error('Expected to resume the same discussion');
    expect(ids((await read('threads', { ...suffix, cursor: partial.next })).threads)).toEqual([long.id]);
    await request(active, path('threads', { ...suffix, cursor: partial.next }), 400, author);

    // A sparse page must advance its raw frontier before a match can appear on the continuation.
    await setAnswer(answerOf(head));
    const sparseIds = Array.from({ length: 43 }, () => newId(routeOf(question.id)!));
    for (const id of sparseIds) {
      await applyBoardCandidate(fixture.pool, {
        id,
        boardId,
        createdAt: '2199-01-01T00:00:00.000Z',
        epoch: 1,
        position: 1n,
      });
    }
    const sparse = await read('with-replies', { questionStatus: 'answered' });
    expect(sparse.threads).toEqual([]);
    expect(sparse.questions).toEqual([]);
    if (!sparse.next) throw new Error('The sparse thread page omitted its continuation');
    const continued = await read('with-replies', { questionStatus: 'answered', cursor: sparse.next });
    expect(ids(continued.threads)).toEqual([question.id]);
    expect(continued.questions).toEqual([{ threadId: question.id, status: 'answered', answer: answerOf(head) }]);
    expect(continued.next).toBeNull();
    await request(active, path('with-replies', { questionStatus: 'unaccepted', cursor: sparse.next }), 400);

    const removed = await fixture.pool.query(
      'DELETE FROM content.publication_policy_thread WHERE route=$1 AND board_id=$2 AND thread_id=ANY($3::uuid[])',
      [routeOf(boardId), boardId, sparseIds],
    );
    expect(removed.rowCount).toBe(sparseIds.length);

    // Restrict the still-selected revision after the search observes an answered match.
    const nextHead = await fixture.revise(head, {
      body: fromPlainText('A public reply survives the late restriction.'),
    });
    expect(nextHead.status, JSON.stringify(nextHead.value)).toBe(200);
    const answeredSearch = { ...search, limit: '20', questionStatus: 'answered' };
    const answered = await read('threads', answeredSearch);
    expect(ids(answered.threads)).toEqual([question.id]);
    expect(answered.questions).toEqual([{ threadId: question.id, status: 'answered', answer: answerOf(head) }]);
    beforeFinalBoard = async () => {
      await fixture.command(
        `/v1/posts/${reply.id}:restrictRevision`,
        { revisionId: head.revisionId, mode: 'public', reason: 'Withdraw during the public thread search' },
        200,
      );
    };
    expect(await request<{ code: string }>(active, path('threads', answeredSearch), 503)).toMatchObject({
      code: 'dependency_unavailable',
    });
    expect(beforeFinalBoard).toBeUndefined();
    expect((await read('threads', answeredSearch)).questions).toEqual([]);
    expect((await read('threads', { ...search, limit: '20' })).questions).toContainEqual({
      threadId: question.id,
      status: 'unaccepted',
    });
  } finally {
    await fixture.close();
  }
}, 240_000);
