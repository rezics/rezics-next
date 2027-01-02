import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import {
  COMMUNITY_PAGE_LIMIT,
  composedCommunityRegion,
  readSubjectCommunity,
  withComposedCommunity,
  withSubjectCommunity,
} from '../src/features/pages/subject-community';
import { loadViewPages } from '../src/features/pages/subject-frame-model';
import { loadSubjectPage, pageContext } from '../src/features/pages/subject';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import {
  communityAuthor,
  communitySubject,
  communityThread,
  communityThreadPage,
} from '../src/kernel/fake/subject-community';
import { GLOBAL } from '../src/features/pages/subject-ratings';
import { communityRegionLinks } from '../src/features/pages/subject-community-navigation';
import { subjectVisitReturn } from '../src/features/pages/subject-visit-return';

const review = communityThread('review');
const discussion = communityThread('discussion');
const page = (threads: unknown[], next: unknown = null, kind: 'discussion' | 'review' = 'review', place = GLOBAL) =>
  communityThreadPage(kind, communitySubject, threads, next as string | null, place);

// Each bad row invalidates even the valid row before it.
const malformed = [
  null,
  { threads: {}, next: null },
  page([], 42),
  page(Array(21).fill(review)),
  ...[
    null,
    { ...review, title: {} },
    { ...review, authorId: null },
    { ...review, createdAt: 'invalid' },
    { ...review, kind: 'discussion' },
    { ...review, subjectIds: [discussion.id] },
    { ...review, firstPost: null },
    ...[
      { threadId: discussion.id },
      { boardId: discussion.boardId },
      { availability: 'withheld' },
      { body: null },
      { body: {} },
      { voteCitation: { questionId: 'bad-id', units: 4097, revision: 0 } },
    ].map((post) => ({ ...review, firstPost: { ...review.firstPost, ...post } })),
    { ...review, reactions: { upvote: 0 } },
  ].map((row) => page([review, row], 'native-next')),
];

test('standalone Book Overview requests three reviews and its ordinary discussion window', async () => {
  const requests: Array<{ kind: string | null; limit: string | null }> = [];
  const fallback = createStoryRecordedKernelFetch();
  const client = createKernelClient('https://kernel.invalid', {
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (!url.pathname.endsWith('/threads')) return fallback(request);
      const kind = url.searchParams.get('kind');
      requests.push({ kind, limit: url.searchParams.get('limit') });
      return Response.json(kind === 'review' ? page(Array(3).fill(review)) : page([discussion], null, 'discussion'));
    }) as typeof fetch,
  });
  for (const view of [undefined, 'overview'] as const) {
    const loaded = await loadSubjectPage(client, communitySubject.id, view);
    const result = await withSubjectCommunity(client, loaded, view);
    if (result.kind !== 'page') throw new Error('Expected the Book page');
    const region = result.page.community?.regions.review;
    expect(region?.state).toBe('ready');
    if (region?.state !== 'ready') throw new Error('Expected the native review window');
    expect(region.threads).toHaveLength(3);
    expect(requests.splice(0)).toEqual([
      { kind: 'review', limit: '3' },
      { kind: 'discussion', limit: '5' },
    ]);
  }
});

test('native community windows fail malformed sources locally and retain honest continuations and one author batch', async () => {
  const requests: URL[] = [];
  let response: unknown;
  const fallback = createStoryRecordedKernelFetch();
  const client = createKernelClient('https://kernel.invalid', {
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      requests.push(url);
      if (url.pathname.endsWith('/threads'))
        return Response.json(
          url.searchParams.get('kind') === 'review' ? response : page([discussion], null, 'discussion'),
        );
      return fallback(request);
    }) as typeof fetch,
  });
  const loaded = await loadSubjectPage(client, communitySubject.id);
  if (loaded.kind !== 'page') throw new Error('Expected subject page');
  const plan = planReads(platformRegistry, loaded.page.document as CompositionDocument, pageContext(loaded.page));
  for (response of malformed) {
    requests.length = 0;
    const standalone = await readSubjectCommunity(client, communitySubject.id, ['review', 'review', 'discussion']);
    expect(standalone.regions.review?.state).toBe('unavailable');
    expect(standalone.regions.discussion?.state).toBe('ready');
    expect(requests).toHaveLength(3);
    expect(requests.filter((url) => url.pathname.endsWith('/threads'))).toHaveLength(2);
    expect(requests[0]!.searchParams.get('limit')).toBe('5');
    const reads = { ...loaded.page.reads };
    for (const [key, descriptor] of Object.entries(plan.reads))
      if (descriptor.kind === 'subjectThreads')
        reads[key] = {
          status: 200,
          body:
            descriptor.threadKind === 'review' ? response : page([discussion], null, 'discussion', descriptor.place),
        };
    requests.length = 0;
    const composed = await withComposedCommunity(client, {
      ...loaded,
      page: { ...loaded.page, reads, requestedRealm: communitySubject.id },
    });
    if (composed.kind !== 'page') throw new Error('Expected subject page');
    expect(composed.page.community!.regions.review?.state).toBe('unavailable');
    expect(composed.page.community!.regions.discussion).toMatchObject({
      state: 'ready',
      threads: [{ id: discussion.id }],
    });
    expect(composed.page.community!.regions.discussion?.contributionScope).toBeUndefined();
    expect(requests.map((url) => url.pathname)).toEqual(['/v1/accounts']);
    expect(requests[0]!.searchParams.get('ids')).toBe(communityAuthor.id);
  }
  const expected = Object.values(plan.reads).find((read) => read.kind === 'subjectThreads')!;
  for (const threads of [[], [{ ...review, title: null }]])
    for (const next of [null, 'opaque-native-next'])
      expect(
        composedCommunityRegion(
          { status: 200, body: page(threads, next, expected.threadKind, expected.place) },
          expected,
        ),
      ).toMatchObject({
        state: 'ready',
        next,
        threads: threads.map(({ id, title }) => ({ id, title })),
      });
  expect(composedCommunityRegion({ status: 403, body: { code: 'platform_closed' } }, expected)).toEqual({
    state: 'closed',
    request: expected,
  });
  expect(composedCommunityRegion(undefined, expected).state).toBe('unavailable');
  const duplicates = composedCommunityRegion(
    { status: 200, body: page([review, review], null, expected.threadKind, expected.place) },
    expected,
  );
  expect(duplicates).toMatchObject({
    state: 'ready',
    threads: [
      { id: review.id, position: 0 },
      { id: review.id, position: 1 },
    ],
  });
  if (duplicates.state === 'ready') expect(duplicates.threads[0]!.rowKey).not.toBe(duplicates.threads[1]!.rowKey);
  expect(composedCommunityRegion({ status: 200, body: page([]) }).state).toBe('unavailable');

  const exactPage = page([], null, expected.threadKind, expected.place);
  const wrongSubject = {
    ...exactPage,
    context: { ...exactPage.context, subject: { ...exactPage.context.subject, id: discussion.id } },
  };
  const wrongKind = {
    ...exactPage,
    context: {
      ...exactPage.context,
      kind: expected.threadKind === 'review' ? 'discussion' : 'review',
    },
  };
  const { context: _context, ...missingContext } = exactPage;
  const { reactionsAsOf: _freshness, ...missingFreshness } = exactPage;
  expect(composedCommunityRegion({ status: 200, body: wrongSubject }, expected).state).toBe('unavailable');
  expect(composedCommunityRegion({ status: 200, body: wrongKind }, expected).state).toBe('unavailable');
  expect(composedCommunityRegion({ status: 200, body: missingContext }, expected).state).toBe('unavailable');
  expect(composedCommunityRegion({ status: 200, body: missingFreshness }, expected).state).toBe('unavailable');
  expect(
    composedCommunityRegion(
      { status: 200, body: { ...exactPage, reactionsAsOf: { epoch: 0, position: '0' } } },
      expected,
    ).state,
  ).toBe('unavailable');

  const realmId = '01a1a000-0000-7000-8000-000000000099';
  const realmExpected = { ...expected, place: realmId };
  const realmPage = page([], null, realmExpected.threadKind, realmId);
  expect(composedCommunityRegion({ status: 200, body: realmPage }, realmExpected)).toMatchObject({
    state: 'ready',
    context: { place: { kind: 'realm', id: realmId, title: 'Selected Realm' } },
  });
  expect(
    composedCommunityRegion(
      {
        status: 200,
        body: { ...realmPage, context: { ...realmPage.context, place: { kind: 'global', id: GLOBAL } } },
      },
      realmExpected,
    ).state,
  ).toBe('unavailable');

  // A matching envelope cannot admit a Global review into a Realm.
  expect(composedCommunityRegion({ status: 200, body: { ...realmPage, threads: [review] } }, realmExpected).state).toBe(
    'unavailable',
  );

  const reviewKey = Object.entries(plan.reads).find(
    ([, descriptor]) => descriptor.kind === 'subjectThreads' && descriptor.threadKind === 'review',
  )![0];
  const privateRow = {
    ...review,
    viewerReaction: 'love',
    firstPost: { ...review.firstPost, viewerReaction: 'sad' },
  };
  const reads = { ...loaded.page.reads, [reviewKey]: { status: 200, body: page([privateRow]) } };
  const publicPage = await withComposedCommunity(client, {
    kind: 'page',
    page: { ...loaded.page, reads, requestedReader: null },
  });
  if (publicPage.kind !== 'page') throw new Error('Expected public Subject page');
  const publicThread =
    publicPage.page.community!.regions.review!.state === 'ready'
      ? publicPage.page.community!.regions.review!.threads[0]!
      : undefined;
  expect(publicThread?.voteCitation).toEqual(review.firstPost.voteCitation);
  expect(publicThread?.reactions).toEqual(review.reactions);
  expect(publicThread).not.toHaveProperty('viewerReaction');
  const publicRead = publicPage.page.reads[reviewKey]!.body as { threads: Record<string, unknown>[] };
  expect(publicRead.threads[0]).not.toHaveProperty('viewerReaction');
  expect(publicRead.threads[0]!.firstPost).not.toHaveProperty('viewerReaction');

  const privatePage = await withComposedCommunity(client, {
    kind: 'page',
    page: { ...loaded.page, reads, requestedReader: communityAuthor.id },
  });
  if (privatePage.kind !== 'page') throw new Error('Expected private Subject page');
  expect(privatePage.page.community!.reader).toBe(communityAuthor.id);
  expect(privatePage.page.community!.regions.review).toMatchObject({
    state: 'ready',
    threads: [{ viewerReaction: 'love', voteCitation: review.firstPost.voteCitation, reactions: review.reactions }],
  });
  expect(
    (privatePage.page.reads[reviewKey]!.body as { threads: Record<string, unknown>[] }).threads[0]!.firstPost,
  ).toHaveProperty('viewerReaction', 'sad');

  for (const count of [1, 5, COMMUNITY_PAGE_LIMIT]) {
    const rows = Array.from({ length: count }, (_, index) => {
      const threadId = '01a1a000-0000-7000-8000-' + String(index + 100).padStart(12, '0');
      const postId = '01a1a000-0000-7000-8000-' + String(index + 200).padStart(12, '0');
      return { ...review, id: threadId, firstPost: { ...review.firstPost, id: postId, threadId } };
    });
    const projected = composedCommunityRegion(
      { status: 200, body: page(rows, null, expected.threadKind, expected.place) },
      { ...expected, limit: count },
      true,
    );
    expect(projected.state).toBe('ready');
    if (projected.state === 'ready') {
      expect(projected.threads).toHaveLength(count);
      expect(projected.threads.every((thread) => thread.authorId === communityAuthor.id)).toBe(true);
      expect(projected.threads.every((thread) => thread.voteCitation?.revision === 2)).toBe(true);
      expect(projected.threads.every((thread) => thread.summary.length <= 280)).toBe(true);
      expect(projected.threads[0]!).not.toHaveProperty('body');
    }
  }

  const zeroCounts = composedCommunityRegion(
    {
      status: 200,
      body: page([{ ...review, reactions: {}, viewerReaction: null }], null, expected.threadKind, expected.place),
    },
    expected,
    true,
  );
  expect(zeroCounts).toMatchObject({ state: 'ready', threads: [{ reactions: {}, viewerReaction: null }] });
  const missingViewer = { ...review } as Record<string, unknown>;
  delete missingViewer.viewerReaction;
  const missingSlot = composedCommunityRegion(
    { status: 200, body: page([missingViewer], null, expected.threadKind, expected.place) },
    expected,
    true,
  );
  expect(missingSlot).toMatchObject({ state: 'ready', threads: [{ reactions: review.reactions }] });
  if (missingSlot.state === 'ready') expect(missingSlot.threads[0]).not.toHaveProperty('viewerReaction');
});

test('a filtered Subject Reviews region requires the native acknowledgement and keeps its cursor in scope', () => {
  const reviewQuery = {
    q: 'a literal title [',
    ratingQuestionId: '00000000-0000-7000-8000-000000000001',
    stars: 4 as const,
  };
  const expected = {
    kind: 'subjectThreads',
    id: communitySubject.id,
    threadKind: 'review',
    place: GLOBAL,
    limit: 6,
    reviewQuery,
  } as const;
  const body = page([], 'next-cursor');
  const reviewTotal = { state: 'exact', value: 181 };
  const read = { status: 200, body: { ...body, reviewQuery, reviewTotal } };
  const region = composedCommunityRegion(read, expected);
  expect(region).toMatchObject({ state: 'ready', request: expected, threads: [], next: 'next-cursor', reviewTotal });
  expect(
    composedCommunityRegion({ ...read, body: { ...read.body, reviewTotal: { state: 'exact', value: -1 } } }, expected),
  ).toMatchObject({ state: 'ready', reviewTotal: { state: 'incomplete' } });
  expect(composedCommunityRegion({ status: 200, body }, expected).state).toBe('unavailable');
  expect(
    composedCommunityRegion({ status: 200, body: { ...body, reviewQuery: { q: 'wrong title' } } }, expected).state,
  ).toBe('unavailable');
  expect(
    composedCommunityRegion({ status: 200, body: { ...body, reviewQuery: { ...reviewQuery, stars: 5 } } }, expected)
      .state,
  ).toBe('unavailable');
  const { reviewQuery: _filter, ...plain } = expected;
  expect(composedCommunityRegion(read, plain).state).toBe('unavailable');

  const path = `/en/subjects/${communitySubject.id}/example/reviews`;
  const href = `${path}?q=stale#subject-community-reviews`;
  const links = communityRegionLinks({ href, paged: true, node: 'reviews', region });
  const ordered = { ...expected, sort: 'oldest' as const, cursor: 'oldest-cursor' };
  expect(composedCommunityRegion(read, ordered).state).toBe('unavailable');
  const sorted = composedCommunityRegion({ ...read, body: { ...read.body, sort: 'oldest' } }, ordered);
  expect(sorted.state).toBe('ready');
  const sortedLinks = communityRegionLinks({ href, paged: true, node: 'reviews', region: sorted });
  const changed = new URL(sortedLinks.ordered('newest'), 'https://rezics.invalid');
  expect(Object.fromEntries(changed.searchParams)).toEqual({ ...reviewQuery, stars: '4', sort: 'newest' });
  if (region.state !== 'ready' || !region.next || sorted.state !== 'ready' || !sorted.next)
    throw new Error('Expected a continuation');
  const sortedNext = sortedLinks.page(sorted.next);
  expect(subjectVisitReturn(sortedNext, 'en')).toBe(sortedNext);
  const first = new URL(sortedLinks.page(), 'https://rezics.invalid');
  expect(Object.fromEntries(first.searchParams)).toEqual({ ...reviewQuery, stars: '4', sort: 'oldest' });
  expect(first.hash).toBe('#subject-community-reviews');
  const nextHref = links.page(region.next);
  const next = new URL(nextHref, 'https://rezics.invalid');
  expect(Object.fromEntries(next.searchParams)).toEqual({
    ...reviewQuery,
    stars: '4',
    node: 'reviews',
    cursor: 'next-cursor',
  });
  const restart = new URL(links.restart, 'https://rezics.invalid');
  expect(Object.fromEntries(restart.searchParams)).toEqual({ ...reviewQuery, stars: '4' });
  expect(subjectVisitReturn(nextHref, 'en')).toBe(nextHref);
  expect(subjectVisitReturn(nextHref.replace('/reviews?', '/discussion?'), 'en')).toBeUndefined();
});

test('the Web Reviews page keeps filters off its Overview framing request', async () => {
  const reviewQuery = { q: '1984' };
  const continuation = { node: 'reviews', cursor: 'native-window' };
  const document: CompositionDocument = {
    root: { props: {} },
    content: [{ type: 'ReviewList', props: { id: continuation.node, paged: true } }],
  };
  const subject = communitySubject.id;
  const posted: unknown[] = [];
  const client = createKernelClient('https://kernel.invalid', {
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const envelope = (await request.json()) as { target: { view?: string }; continuation?: unknown };
      posted.push(envelope);
      const requested = envelope.target.view === 'reviews';
      return Response.json({
        subject,
        template: { scope: 'base', key: null },
        profile: 'test',
        document,
        reads: { r0: { status: 200, body: { ...page([]), ...(requested ? { reviewQuery } : {}) } } },
        ...(requested ? { continuation } : {}),
      });
    }) as typeof fetch,
  });
  const loaded = await loadViewPages(client, subject, 'reviews', 'en', continuation.cursor, {
    node: continuation.node,
    reviewQuery,
  });
  expect(loaded.kind).toBe('page');
  if (loaded.kind !== 'page') throw new Error('Expected the exact Reviews page');
  expect(posted).toEqual([
    expect.objectContaining({ target: { subject, view: 'reviews', reviewQuery }, continuation }),
    expect.objectContaining({ target: { subject } }),
  ]);
  const descriptor = planReads(platformRegistry, document, pageContext(loaded.page)).reads.r0;
  expect(descriptor).toMatchObject({ kind: 'subjectThreads', reviewQuery, cursor: continuation.cursor });
  expect(loaded.overview.reviewQuery).toBeUndefined();
});
