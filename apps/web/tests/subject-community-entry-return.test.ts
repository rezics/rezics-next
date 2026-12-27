import { BOOK_REVIEW_QUESTION_ID } from '@rezics/composition';
import { afterAll, expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  useLocation,
} from '@tanstack/react-router';
import { GLOBAL } from '../src/features/pages/subject-ratings';
import {
  communityRegionReturnTo,
  placedReviewsHref,
  subjectPublicationReturn,
} from '../src/features/pages/subject-community-navigation';
import type {
  CommunityEntry,
  CommunityRegion,
  CommunityThread,
  SubjectCommunity,
} from '../src/features/pages/subject-community';
import { m } from '../src/paraglide/messages.js';
import {
  createSearchLibraryActionHost,
  isolatedSearchLibraryActionPort,
  SearchLibraryActionProvider,
} from '../src/search/library-action-port';

mock.module('cloudflare:workers', () => ({ env: {} }));
const [
  { PageData },
  { ReviewList, ThreadList },
  { BookReviewsContext, SubjectCommunityContext },
  { subjectPageMessages },
] = await Promise.all([
  import('../src/features/pages/data'),
  import('../src/features/pages/overview'),
  import('../src/features/pages/subject-community-view'),
  import('../src/features/pages/route-support'),
]);
afterAll(() => mock.restore());

const subjectId = '01a17a3b-0884-721b-91ef-d7ffd7bb58e4';
const realmId = '01a17a3b-0884-721b-91ef-d7ffd7bb58e5';
const boardId = '01a17a3b-0884-721b-91ef-d7ffd7bb58e6';
const threadId = '01a17a3b-0884-721b-91ef-d7ffd7bb58e7';
const cursor = 'opaque:/+?=&版%';

function discussionRegion(paged: boolean): Extract<CommunityRegion, { state: 'ready' }> {
  return {
    state: 'ready',
    threads: [
      {
        id: threadId,
        title: 'Mounted discussion',
        authorId: 'author-one',
        boardId,
        createdAt: '2026-11-05T00:00:00.000Z',
        summary: '',
        licence: 'CC BY',
      } satisfies CommunityThread,
    ],
    next: null,
    context: {
      subjectId,
      subjectLabel: 'Subject',
      place: { kind: 'realm', id: realmId, title: 'Realm', headRevisionId: boardId, visibility: 'public' },
    },
    reactionsAsOf: null,
    request: {
      kind: 'subjectThreads',
      id: subjectId,
      place: realmId,
      threadKind: 'discussion',
      limit: 20,
      ...(paged ? { cursor } : {}),
    },
  };
}

function destination(html: string, path: string) {
  for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
    const url = new URL(href!.replaceAll('&amp;', '&'), 'https://site.test');
    if (url.pathname === path) return url;
  }
}

const followHost = createSearchLibraryActionHost({
  ...isolatedSearchLibraryActionPort,
  FollowTarget: ({ targetId }) => createElement('button', { 'data-follow-target': targetId }, 'Follow'),
});

async function mountedSection(region: CommunityRegion, entry: string, paged: boolean, book = false): Promise<string> {
  const node = book ? 'reviews' : 'threads';
  const community: SubjectCommunity = {
    regions: book ? { review: region } : { discussion: region },
    nodes: { [node]: region },
    authors: {},
    now: '2026-11-05T00:00:00.000Z',
  };
  function RoutedList() {
    const currentHref = useLocation().publicHref;
    return createElement(
      SubjectCommunityContext.Provider,
      { value: community },
      createElement(
        PageData,
        {
          locale: 'en',
          subject: subjectId,
          subjectLabel: 'Subject',
          realm: realmId,
          currentHref,
          document: { root: { props: {} }, content: [] } as never,
          reads: {},
          messages: subjectPageMessages(),
        },
        book
          ? createElement(BookReviewsContext.Provider, { value: true }, createElement(ReviewList, { id: node, paged }))
          : createElement(ThreadList, { id: node, paged }),
      ),
    );
  }
  const root = createRootRoute();
  const reader = createRoute({ getParentRoute: () => root, path: '/$', component: RoutedList });
  const router = createRouter({
    routeTree: root.addChildren([reader]),
    history: createMemoryHistory({ initialEntries: [entry] }),
  });
  await router.load();
  return renderToStaticMarkup(
    createElement(SearchLibraryActionProvider, {
      host: followHost,
      children: createElement(RouterProvider, { router }),
    }),
  );
}

const book = `/en/subjects/${subjectId}/book`;
const discussion = `${book}/discussion?realm=${realmId}`;
const composer = `/en/subjects/${subjectId}/publish/${realmId}/discussion`;
const conversation = `/en/threads/${threadId}/mounted-discussion`;
const options = { locale: 'en' } as const;

test('an empty Realm discussion offers follow, and only an admitted writer gets a publication link', async () => {
  const current = (action: 'allowed' | 'denied' | 'sign-in' | 'unavailable'): CommunityEntry => ({
    state: 'current',
    policy: { title: 'Realm destination', revision: '1' },
    action,
  });
  const render = (entry?: CommunityEntry) =>
    mountedSection({ ...discussionRegion(true), threads: [], ...(entry ? { entry } : {}) }, discussion, true);

  const allowed = await render(current('allowed'));
  expect(allowed).toContain(`data-follow-target="${subjectId}"`);
  expect(allowed).toContain(m.board_start_thread({}, options));
  const publication = destination(allowed, composer);
  expect(publication).toBeDefined();
  expect(Object.fromEntries(publication!.searchParams)).toEqual({
    returnTo: `${discussion}&cursor=${encodeURIComponent(cursor)}&node=threads#subject-community-threads`,
  });

  const anonymous = await render(current('sign-in'));
  expect(destination(anonymous, composer)).toBeUndefined();
  expect(destination(anonymous, '/auth/sign-in')?.searchParams.get('return_to')).toBe(
    publication!.pathname + publication!.search,
  );

  for (const entry of [undefined, current('denied'), { state: 'concealed' } as const]) {
    const html = await render(entry);
    expect(destination(html, composer)).toBeUndefined();
    expect(destination(html, '/auth/sign-in')).toBeUndefined();
    if (entry?.state === 'current') expect(html).toContain(m.thread_write_forbidden({}, options));
    if (entry?.state === 'concealed') expect(html).toContain(m.my_realms_actions_unavailable({}, options));
  }
  for (const entry of [current('unavailable'), { state: 'unavailable' } as const]) {
    const html = await render(entry);
    expect(destination(html, composer)).toBeUndefined();
    expect(html).toContain(m.subject_section_retry({}, options));
  }
});

test('the opened discussion returns to the exact overview or continued Subject window', async () => {
  const overview = `${book}?realm=${realmId}`;
  const preview = await mountedSection(discussionRegion(false), overview, false);
  expect(destination(preview, conversation)?.searchParams.get('subjectReturn')).toBe(
    `${overview}#subject-community-threads`,
  );

  const page = await mountedSection(discussionRegion(true), `${discussion}&cursor=old&node=old`, true);
  const returnTo = destination(page, conversation)?.searchParams.get('subjectReturn');
  expect(returnTo).toBe(`${discussion}&cursor=${encodeURIComponent(cursor)}&node=threads#subject-community-threads`);
  expect(subjectPublicationReturn(returnTo, [subjectId], 'en')).toBe(returnTo);
  expect(subjectPublicationReturn(returnTo, [threadId], 'en')).toBeUndefined();
  expect(subjectPublicationReturn(returnTo, [subjectId], 'ja')).toBeUndefined();
  expect(subjectPublicationReturn(`https://outside.test${returnTo}`, [subjectId], 'en')).toBeUndefined();
  expect(
    subjectPublicationReturn(`${book}?board=invalid#subject-community-threads`, [subjectId], 'en'),
  ).toBeUndefined();
});

test('a Global region drops previous Realm and pagination coordinates and refuses an invalid anchor', () => {
  const region = discussionRegion(false);
  const input = {
    currentHref: `${discussion}&cursor=old&node=old`,
    locale: 'en',
    id: 'threads',
    subjectId,
    kind: 'discussion' as const,
    paged: false,
    region: {
      ...region,
      context: { ...region.context, place: { kind: 'global' as const, id: GLOBAL } },
      request: { ...region.request!, place: GLOBAL },
    },
  };
  expect(communityRegionReturnTo(input)).toBe(`${book}/discussion#subject-community-threads`);
  expect(communityRegionReturnTo({ ...input, id: '../private' })).toBeUndefined();
});

test('changing the review place resets the window and writing returns without selecting an editorial Realm', () => {
  const address = `${book}/reviews`;
  const currentHref = placedReviewsHref(`${address}?realm=${boardId}&cursor=old&q=old#reviews`, realmId);
  expect(currentHref).toBe(`${address}?reviewPlace=${realmId}`);
  expect(placedReviewsHref(currentHref, GLOBAL)).toBe(address);
  const input = {
    currentHref,
    locale: 'en',
    id: 'reviews',
    subjectId,
    kind: 'review' as const,
    paged: true,
    region: {
      state: 'unavailable' as const,
      request: {
        kind: 'subjectThreads' as const,
        threadKind: 'review' as const,
        id: subjectId,
        place: realmId,
        limit: 6,
        cursor,
        reviewQuery: { q: 'bus' },
      },
    },
  };
  const returned = communityRegionReturnTo(input);
  expect(subjectPublicationReturn(returned, [subjectId], 'en')).toBe(
    `${currentHref}&cursor=${encodeURIComponent(cursor)}&node=reviews&q=bus#subject-community-reviews`,
  );
  for (const wrong of [
    `${currentHref}&realm=${realmId}`,
    `${address}?reviewPlace=${boardId}`,
    `${address}?reviewPlace=${GLOBAL}`,
  ]) {
    expect(communityRegionReturnTo({ ...input, currentHref: wrong })).toBeUndefined();
  }
});

test('a Book review keeps its exact Thread and filtered Subject continuation', async () => {
  const discussion = discussionRegion(true);
  const review: CommunityRegion = {
    ...discussion,
    request: {
      ...discussion.request!,
      threadKind: 'review',
      reviewQuery: { q: 'light & shade', stars: 4, ratingQuestionId: BOOK_REVIEW_QUESTION_ID },
    },
  };
  const address = `/en/subjects/${subjectId}/book/reviews`;
  const via = `/en/subjects/${subjectId}/book`;
  const section = await mountedSection(review, `${address}?realm=${realmId}&via=${encodeURIComponent(via)}`, true, true);
  const thread = destination(section, conversation);
  expect(thread).toBeDefined();
  const returnTo = thread!.searchParams.get('subjectReturn');
  expect(returnTo).toBeTruthy();
  const returned = new URL(returnTo!, 'https://site.test');
  expect(returned.pathname).toBe(address);
  expect(returned.hash).toBe('#subject-community-reviews');
  expect(Object.fromEntries(returned.searchParams)).toEqual({
    realm: realmId,
    cursor,
    node: 'reviews',
    q: 'light & shade',
    stars: '4',
    ratingQuestionId: BOOK_REVIEW_QUESTION_ID,
    via,
  });
  const urls = [...section.matchAll(/href="([^"]+)"/g)].map(([, href]) =>
    new URL(href!.replaceAll('&amp;', '&'), 'https://site.test'),
  );
  const reviews = urls.filter(({ pathname }) => pathname.startsWith(`/en/subjects/${subjectId}/`) && pathname.endsWith('/reviews'));
  for (const stars of ['4', '5']) {
    expect(reviews.some(({ searchParams }) =>
      searchParams.get('stars') === stars &&
      searchParams.get('q') === 'light & shade' &&
      searchParams.get('ratingQuestionId') === BOOK_REVIEW_QUESTION_ID &&
      searchParams.get('realm') === realmId &&
      !searchParams.has('cursor')
    )).toBe(true);
  }
  expect(reviews.every(({ searchParams }) => searchParams.get('via') === via)).toBe(true);
  expect(reviews.some(({ searchParams }) => searchParams.size === 2 && searchParams.get('realm') === realmId)).toBe(true);
});

test('independent community list mounts need no router when Overview context is missing', () => {
  expect(renderToStaticMarkup(createElement(ReviewList, { id: 'reviews' }))).toBe('');
  expect(renderToStaticMarkup(createElement(ThreadList, { id: 'threads' }))).toBe('');
});
