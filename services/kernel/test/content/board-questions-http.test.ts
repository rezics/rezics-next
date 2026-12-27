import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { applyBoardCandidate } from '../../src/content/board-projection.ts';
import type { DiscussionActivity, ReplyStatus } from '../../src/content/discussion-activity-schema.ts';
import type { SelectionSearchPage } from '../../src/content/selection-search-schema.ts';
import { createKernel, type Kernel } from '../../src/http/kernel.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { TEST_REQUEST_DEADLINE_MS } from '../support/test-kernel.ts';
import { replayDiscussionEvents } from './support/discussion-place-seed.ts';
import { postPublicationFixture, type PublicationPost } from './support/post-publication-fixture.ts';

const answerOf = ({ id, revisionId }: PublicationPost) => ({ postId: id, revisionId });
type ObservedStatus = DiscussionActivity['replyStatus'];
type BoardRoute = 'with-replies' | 'threads';
type BoardItem = { id: string; activity: DiscussionActivity };
type BoardRead = {
  questions?: { threadId: string; status: ObservedStatus; answer?: ReturnType<typeof answerOf> }[];
  threads: BoardItem[];
  next: string | null;
};

function ids(items: BoardItem[]) {
  return items.map((item) => item.id);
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

test('Board lists and searches follow visible replies independently of answer policy and the question flag', async () => {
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
    const privateReply = (threadId: string) =>
      fixture.command(`/v1/threads/${threadId}/posts`, {
        body: fromPlainText('Only readers with explicit access can see this reply.'),
        licence: 'MIT',
        visibility: 'protected',
      });
    const { post: protectedReply } = await privateReply(privateOnly.id);
    await request(active, `/v1/posts/${protectedReply.id}`, 200, author);
    await request(active, `/v1/posts/${protectedReply.id}`, 404);
    const unrelated = await fixture.thread('published', fromPlainText('Where is the music archive?'));
    await fixture.reply(unrelated.id);

    const endpoints = ['with-replies', 'threads'] as const;
    const path = (endpoint: BoardRoute, query: Record<string, string> = {}, id = placeId) =>
      `/v1/publication-places/${id}/threads?${new URLSearchParams({ kind: 'discussion', sort: 'newest', ...(endpoint === 'with-replies' ? { includePublicReplies: '1' } : {}), ...query })}`;
    const read = (endpoint: BoardRoute, query?: Record<string, string>, bearer?: string) =>
      request<BoardRead>(active, path(endpoint, query), 200, bearer);
    const statusOnBoth = async (threadId: string, status: ObservedStatus, answer?: ReturnType<typeof answerOf>) => {
      for (const endpoint of endpoints) {
        const page = await read(endpoint);
        expect(page.threads.find((item) => item.id === threadId)?.activity.replyStatus).toBe(status);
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
    await statusOnBoth(privateOnly.id, 'no-replies');
    for (const endpoint of endpoints) {
      expect((await read(endpoint, { replyStatus: 'unaccepted' }, author)).questions).toContainEqual({
        threadId: privateOnly.id,
        status: 'unaccepted',
      });
      const filtered = await read(endpoint, { replyStatus: 'no-replies' });
      expect(ids(filtered.threads)).toEqual([privateOnly.id]);
      expect(filtered.questions).toEqual([{ threadId: privateOnly.id, status: 'no-replies' }]);
    }
    await statusOnBoth(question.id, 'unaccepted');
    await statusOnBoth(alternative.id, 'unaccepted');

    // A newer row matches only the text and another matches only the status. Neither spends the result limit.
    const search = { query: 'navigationfolio', replyStatus: 'unaccepted', limit: '1' };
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
    await request(active, path('threads', { ...search, replyStatus: 'answered', cursor: first.next }), 400);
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

    // A second Realm has answers off. Its ordinary discussion has a reply only the author can read.
    const { realm: ordinary } = await fixture.command('/v1/realms', {
      title: 'Ordinary discussion',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT,
    });
    const { subject } = await fixture.command('/v1/subjects', {
      type: 'schema:Book',
      labels: { en: 'Reading club minutes' },
    });
    const publish = (question: boolean) =>
      fixture.command('/v1/threads', {
        placeId: ordinary.realmId,
        kind: 'discussion',
        title: question ? 'Where are the minutes?' : 'Minutes',
        body: fromPlainText('The reading club minutes.'),
        licence: 'MIT',
        subjectId: subject.id,
        visibility: 'published',
        ...(question ? { question: true } : {}),
      });
    const { thread: ordinaryThread } = await publish(false);
    const { post: minutes } = await privateReply(ordinaryThread.id);
    const { thread: unanswered } = await publish(true);
    for (const endpoint of endpoints) {
      const off = (query: Record<string, string>, bearer?: string) =>
        request<BoardRead>(active, path(endpoint, query, ordinary.realmId), 200, bearer);
      const page = await off({});
      expect(page).not.toHaveProperty('questions');
      expect(page.threads.find((item) => item.id === ordinaryThread.id)?.activity).toEqual({
        replyStatus: 'no-replies',
      });
      expect(ids((await off({ replyStatus: 'no-replies', questionsOnly: 'yes' })).threads)).toEqual([unanswered.id]);
      expect((await off({ replyStatus: 'unaccepted' })).threads).toEqual([]);
      const admitted = await off({ replyStatus: 'unaccepted' }, author);
      expect(admitted).not.toHaveProperty('questions');
      expect(admitted.threads).toMatchObject([
        { id: ordinaryThread.id, activity: { replyStatus: 'unaccepted', latestReply: { postId: minutes.id } } },
      ]);
      await request(active, path(endpoint, { replyStatus: 'answered' }, ordinary.realmId), 400);
    }
    async function searchReplies(
      place: string,
      selection: { replyStatus: ReplyStatus; query?: string; sort?: string },
      phrase: string,
      anonymous = false,
    ) {
      const matches: SelectionSearchPage['matches'] = [];
      let cursor: string | undefined;
      for (let i = 0; i < 32; i++) {
        const page = await fixture.call(
          'POST',
          '/v1/publication-places/' + place + '/discussion-search',
          { selection, phrase, cursor },
          { anonymous },
        );
        expect(page.status, JSON.stringify(page.value)).toBe(200);
        matches.push(...page.value.matches);
        if (!page.value.nextCursor) return { matches, steps: i + 1 };
        cursor = page.value.nextCursor;
      }
      throw new Error('Search did not finish within the fixture bounds');
    }
    const searchMinutes = (replyStatus: ReplyStatus) =>
      searchReplies(ordinary.realmId, { replyStatus }, 'readers with explicit access');
    expect((await searchMinutes('unaccepted')).matches).toMatchObject([
      { threadId: ordinaryThread.id, postId: minutes.id, revisionId: minutes.revisionId },
    ]);
    expect((await searchMinutes('no-replies')).matches).toEqual([]);

    // The mixed list cannot prove absence. Filtering resumes behind the first 24 newer protected replies.
    const long = await fixture.thread('published', fromPlainText('Concealedprefix discussion'));
    const oldPhrase = 'Original public witness';
    const { post: earlier } = await fixture.command('/v1/threads/' + long.id + '/posts', {
      body: fromPlainText(oldPhrase),
      licence: 'MIT',
    });
    for (let i = 0; i < 25; i++) await privateReply(long.id);
    await statusOnBoth(long.id, 'unknown');
    await request(active, path('threads', { replyStatus: 'unknown' }), 400);
    const suffix = { query: 'Concealedprefix', replyStatus: 'unaccepted' } as const;
    // A list containing just this discussion has enough budget to find the older reply in one read.
    const single = await read('threads', { query: suffix.query });
    expect(single.threads).toMatchObject([
      { id: long.id, activity: { replyStatus: 'unaccepted', latestReply: { postId: earlier.id } } },
    ]);
    expect(single.questions).toEqual([{ threadId: long.id, status: 'unaccepted' }]);
    const partial = await read('threads', suffix);
    expect(partial.threads).toEqual([]);
    if (!partial.next) throw new Error('Expected to resume the same discussion');
    const resumed = await read('threads', { ...suffix, cursor: partial.next });
    expect(resumed.threads[0]?.activity).toEqual(single.threads[0]!.activity);
    expect(resumed.questions).toEqual(single.questions);
    await request(active, path('threads', { ...suffix, cursor: partial.next }), 400, author);

    // A sparse page must advance its raw frontier before a match can appear on the continuation.
    await setAnswer(answerOf(head));
    const sparseIds = Array.from({ length: 43 }, () => newId(routeOf(question.id)!));
    for (const id of sparseIds) {
      await applyBoardCandidate(fixture.pool, {
        id,
        boardId,
        createdAt: '2199-01-01T00:00:00.000Z',
        publishedAt: '2199-01-01T00:00:00.000Z',
        epoch: 1,
        position: 1n,
      });
    }
    const sparse = await read('with-replies', { replyStatus: 'answered' });
    expect(sparse.threads).toEqual([]);
    expect(sparse.questions).toEqual([]);
    if (!sparse.next) throw new Error('The sparse thread page omitted its continuation');
    const continued = await read('with-replies', { replyStatus: 'answered', cursor: sparse.next });
    expect(ids(continued.threads)).toEqual([question.id]);
    expect(continued.questions).toEqual([{ threadId: question.id, status: 'answered', answer: answerOf(head) }]);
    expect(continued.next).toBeNull();
    await request(active, path('with-replies', { replyStatus: 'unaccepted', cursor: sparse.next }), 400);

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
    const answeredSearch = { ...search, limit: '20', replyStatus: 'answered' };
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

    // Turning answers off still requires proof before a discussion can enter the no-replies queue.
    await request(active, '/v1/publication-places/' + placeId + '/answer-policy', 204, author, {
      mode: 'off',
      expectedRevision: 1,
    });
    const sparseSearch = await searchReplies(placeId, { ...suffix, sort: 'hot' }, oldPhrase, true);
    // First advance inside the reply filter, then inside the matching Thread.
    expect(sparseSearch.steps).toBeGreaterThanOrEqual(3);
    expect(sparseSearch.matches).toMatchObject([
      { threadId: long.id, postId: earlier.id, revisionId: earlier.revisionId },
    ]);
    const none = { ...suffix, replyStatus: 'no-replies' };
    const pending = await read('threads', none);
    expect(pending).not.toHaveProperty('questions');
    expect(pending.threads).toEqual([]);
    if (!pending.next) throw new Error('Expected a continuation to prove absence');
    const exhausted = await read('threads', { ...none, cursor: pending.next });
    expect(exhausted).toMatchObject({ threads: [], next: null });
    expect(exhausted).not.toHaveProperty('questions');
    await fixture.reply(long.id);
    await request(active, path('threads', { ...none, cursor: pending.next }), 400);

    // The older draft reaches readers last. Reply to it first so activity order also differs from publication.
    const query = 'solstice';
    const delayed = await fixture.thread('draft', fromPlainText('A solstice draft.'));
    const immediate = await fixture.thread('published', fromPlainText('First solstice report.'));
    expect(ids((await read('threads', { query }, author)).threads)).toEqual([immediate.id]);
    const released = await fixture.revise(delayed.firstPost, {
      visibility: 'published',
      body: fromPlainText('Second solstice report.'),
    });
    expect(released.status, JSON.stringify(released.value)).toBe(200);
    const phrase = 'bridge notes';
    for (const { id } of [delayed, immediate]) {
      await fixture.command(`/v1/threads/${id}/posts`, { body: fromPlainText(phrase), licence: 'MIT' });
      await replayDiscussionEvents(fixture.pool, routeOf(id)!);
    }
    for (const sort of ['newest', 'oldest'] as const) {
      const expected = sort === 'newest' ? [delayed.id, immediate.id] : [immediate.id, delayed.id];
      const pageQuery = { sort, query, limit: '1' };
      const start = await read('threads', pageQuery);
      expect(ids(start.threads)).toEqual(expected.slice(0, 1));
      if (!start.next) throw new Error('Expected the other published report on the next page');
      const end = await read('threads', { ...pageQuery, cursor: start.next });
      expect(ids(end.threads)).toEqual(expected.slice(1));
      expect(end.next).toBeNull();
      const found = await searchReplies(placeId, { sort, query, replyStatus: 'unaccepted' }, phrase);
      expect(found.matches).toMatchObject(expected.map((threadId) => ({ threadId, kind: 'reply' })));
    }
  } finally {
    await fixture.close();
  }
}, 240_000);
