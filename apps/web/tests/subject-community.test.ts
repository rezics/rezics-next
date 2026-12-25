import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRootRoute, createRouter, createMemoryHistory, RouterContextProvider } from '@tanstack/react-router';
import { renderToStaticMarkup } from 'react-dom/server';
import { createKernelClient } from '@rezics/client';
import { LITERARY_REVIEW_PREVIEW_LIMIT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import {
  COMMUNITY_PREVIEW_LIMIT,
  composedCommunityRegion,
  readSubjectCommunity,
  withSubjectCommunity,
} from '../src/features/pages/subject-community';
import { SubjectCommunityRegion } from '../src/features/pages/subject-community-view';
import {
  loadSubjectPage,
  SubjectPage as SubjectPageContent,
  type SubjectPageData,
} from '../src/features/pages/subject';
import { subjectHref } from '../src/subject/subject-href';
import { subjectTabs } from '../src/features/pages/views';
import { subjectPageMessages, viewTabLabels } from '../src/features/pages/route-support';
import { GLOBAL } from '../src/features/pages/subject-ratings';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import { interfaceRealmId } from '../src/kernel/fake/realm-home-interface';
import {
  communityAuthor,
  communitySubject,
  communityThread,
  communityThreadPage,
} from '../src/kernel/fake/subject-community';
import { threadLocation } from '../src/threads/thread-href';
import { startThreadRequest } from '../src/threads/post-writes';
import { ExistingReviewNotice } from '../src/threads/write-prompts';
import type { SessionEnv } from '../src/session/client';
import type { PageAuthors } from '../src/identity/read';
import { m } from '../src/paraglide/messages.js';
import { withPageVisitHost } from './helpers/subject-render';

const SubjectPage = withPageVisitHost(SubjectPageContent);

function fixture(answer?: (request: Request) => Response | undefined) {
  const requests: Request[] = [];
  const fallback = createStoryRecordedKernelFetch();
  const client = createKernelClient('https://kernel.invalid', {
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      requests.push(request.clone());
      return answer?.(request) ?? fallback(request);
    }) as typeof fetch,
  });
  return { client, requests };
}
const threadReads = (requests: Request[]) =>
  requests.filter((request) => new URL(request.url).pathname.endsWith('/threads'));
const isCommunity = (request: Request) =>
  new URL(request.url).pathname === `/v1/subjects/${communitySubject.id}/threads`;
const base = subjectHref(communitySubject, 'en').href;

function pageHtml(page: SubjectPageData) {
  const view = page.requestedView ?? 'overview';
  const currentHref = view === 'overview' ? base : `${base}/${view}`;
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: [currentHref] }),
  });
  return renderToStaticMarkup(
    createElement(RouterContextProvider, {
      router,
      children: createElement(QueryClientProvider, {
        client: new QueryClient(),
        children: createElement(SubjectPage, {
          page,
          view,
          subjectLabel: communitySubject.label,
          currentHref,
          ...(view === 'overview' ? { tabs: subjectTabs(page), tabLabels: viewTabLabels() } : {}),
          locale: 'en',
          messages: subjectPageMessages(),
          renderJsonLd: false,
        }),
      }),
    }),
  );
}

test('Subject lists expose readable native cards and keep writes unavailable without native advice', async () => {
  const { client, requests } = fixture((request) => {
    if (!isCommunity(request)) return;
    const query = new URL(request.url).searchParams;
    const kind = query.get('kind');
    if (kind !== 'review' && kind !== 'discussion') throw new Error('Expected a community list');
    const later = query.has('cursor');
    return Response.json(
      communityThreadPage(kind, communitySubject, [communityThread(kind, later)], later ? null : 'community-next'),
    );
  });
  const loaded = await withSubjectCommunity(client, await loadSubjectPage(client, communitySubject.id));
  if (loaded.kind !== 'page') throw new Error('Expected subject page');
  const html = pageHtml(loaded.page);
  expect(html).toContain('A small book with lasting questions');
  const community = /<nav[^>]*data-slot="reading-community"[\s\S]*?<\/nav>/.exec(html)?.[0];
  expect(community).toContain(`href="${base}/discussion"`);
  expect(community).toContain('1+');
  expect(community).toContain(`href="${base}/questions"`);
  expect(community).toContain('What does the fox teach the prince?');
  expect(community).toContain(`href="${threadLocation('en', communityThread('discussion'))}"`);
  const bar = /<nav[^>]*data-slot="view-tabs"[\s\S]*?<\/nav>/.exec(html)?.[0];
  expect(bar).toContain('data-view="discussion"');
  expect(bar).not.toContain('/questions');
  expect(html).toContain('The desert journey leaves room for tenderness and responsibility.');
  expect(html).toContain('Mira Okabe');
  expect(html).toContain(`data-context-subject-id="${communitySubject.id}"`);
  expect(html).toContain(`data-context-place-id="${GLOBAL}"`);
  const review = threadLocation('en', communityThread('review'));
  expect(html).toContain(`href="${review}?subjectReturn=${encodeURIComponent(`${base}#subject-community-reviews`)}"`);
  expect(html).not.toContain(`subject=${communitySubject.id}`);
  expect(html).not.toContain('data-slot="create-thread"');
  expect(html).toContain('data-slot="community-entry" data-state="unavailable"');
  expect(html).not.toContain('data-slot="community-entry-start"');
  expect(html).not.toContain('/publish/');
  expect(subjectTabs(loaded.page).map((tab) => tab.view)).toEqual(expect.arrayContaining(['reviews', 'discussion']));
  const reads = threadReads(requests);
  expect(reads).toHaveLength(2);
  for (const request of reads) {
    const query = new URL(request.url).searchParams;
    expect(query.get('place')).toBe(GLOBAL);
    expect(query.get('limit')).toBe(
      String(query.get('kind') === 'review' ? LITERARY_REVIEW_PREVIEW_LIMIT : COMMUNITY_PREVIEW_LIMIT),
    );
    expect(request.headers.has('authorization')).toBe(false);
    expect(request.headers.has('cookie')).toBe(false);
  }
  expect(requests.filter((request) => new URL(request.url).pathname === '/v1/accounts')).toHaveLength(1);
  expect(
    requests.filter((request) => /\/v1\/(accounts|subjects)\/[^/]+$/.test(new URL(request.url).pathname)),
  ).toHaveLength(0);
  expect(JSON.stringify(loaded.page.community)).not.toMatch(
    /"firstPost"|"sha256"|"viewerReaction"|"decisionId"|"report"|"appeal"/,
  );

  requests.length = 0;
  const view = await withSubjectCommunity(
    client,
    await loadSubjectPage(client, communitySubject.id, 'reviews'),
    'reviews',
  );
  if (view.kind !== 'page') throw new Error('Expected review view');
  expect(pageHtml(view.page)).toContain(`href="${base}/reviews?cursor=community-next&amp;node=reviews"`);
  expect(new URL(threadReads(requests)[0]!.url).searchParams.get('limit')).toBe('20');
  requests.length = 0;
  const later = await withSubjectCommunity(
    client,
    await loadSubjectPage(client, communitySubject.id, 'reviews'),
    'reviews',
    'community-next',
  );
  if (later.kind !== 'page') throw new Error('Expected review continuation');
  const laterHtml = pageHtml(later.page);
  expect(laterHtml).toContain('Reading it again');
  const laterReview = threadLocation('en', communityThread('review', true));
  const returnTo = `${base}/reviews?cursor=community-next&node=reviews#subject-community-reviews`;
  expect(laterHtml).toContain(`href="${laterReview}?subjectReturn=${encodeURIComponent(returnTo)}"`);
  expect(laterHtml).not.toContain('data-slot="community-next"');
  expect(threadReads(requests)).toHaveLength(1);
  expect(new URL(threadReads(requests)[0]!.url).searchParams.get('cursor')).toBe('community-next');
});

test('Reviews omit the licence in the preview and full list while Discussions retain their attribution', async () => {
  const { client } = fixture();
  for (const [view, title, showsLicence] of [
    ['overview', 'A small book with lasting questions', false],
    ['reviews', 'A small book with lasting questions', false],
    ['discussion', 'What does the fox teach the prince?', true],
  ] as const) {
    const loaded = await withSubjectCommunity(client, await loadSubjectPage(client, communitySubject.id, view), view);
    if (loaded.kind !== 'page') throw new Error('Expected subject page');
    const html = pageHtml(loaded.page);
    expect(html).toContain(title);
    expect(html.includes('data-slot="community-licence"')).toBe(showsLicence);
  }
});

test('current hidden, unavailable and closed reads are distinct from empty, and empty pages retain their native continuation', async () => {
  for (const status of [404, 503, 403]) {
    const { client, requests } = fixture((request) =>
      isCommunity(request)
        ? Response.json(
            { code: status === 403 ? 'platform_closed' : 'not_found', privateCount: 88, detail: 'private reason' },
            { status },
          )
        : undefined,
    );
    const data = await readSubjectCommunity(client, communitySubject.id, ['review']);
    const region = data.regions.review!;
    expect(region.state).toBe(status === 403 ? 'closed' : 'unavailable');
    const html = renderToStaticMarkup(
      createElement(SubjectCommunityRegion, {
        id: 'reviews',
        kind: 'review',
        region,
        authors: data.authors,
        now: data.now,
        subject: communitySubject,
        locale: 'en',
        href: '/en/subjects/subject/reviews',
      }),
    );
    expect(html).not.toContain('No reviews');
    expect(html).not.toContain('private reason');
    expect(html).not.toContain('88');
    expect(requests).toHaveLength(1);
  }
  for (const next of ['opaque-native-cursor', 'x'.repeat(4096), null]) {
    const { client } = fixture((request) =>
      isCommunity(request) ? Response.json(communityThreadPage('discussion', communitySubject, [], next)) : undefined,
    );
    const data = await readSubjectCommunity(client, communitySubject.id, ['discussion'], true);
    const html = renderToStaticMarkup(
      createElement(SubjectCommunityRegion, {
        id: 'discussion',
        kind: 'discussion',
        region: data.regions.discussion!,
        authors: data.authors,
        now: data.now,
        subject: communitySubject,
        locale: 'en',
        href: '/en/subjects/subject/discussion',
        paged: true,
      }),
    );
    expect(html).toContain(`data-state="${next ? 'continuation' : 'empty'}"`);
    expect(html.includes('data-slot="community-next"')).toBe(next !== null);
    if (next) expect(html).not.toContain('No discussions');
  }
});

test('an open Subject discussion preview links Questions without borrowing a review or a closed read', () => {
  const render = (kind: 'discussion' | 'review', status: number, paged = false) =>
    renderToStaticMarkup(
      createElement(SubjectCommunityRegion, {
        id: kind,
        kind,
        region: composedCommunityRegion(
          { status, body: status === 200 ? communityThreadPage(kind, communitySubject, [], null) : null },
          { kind: 'subjectThreads', id: communitySubject.id, place: GLOBAL, threadKind: kind, limit: 5 },
        ),
        authors: {},
        now: '2026-10-24T01:00:00.000Z',
        subject: communitySubject,
        locale: 'en',
        href: `${base}/${kind === 'review' ? 'reviews' : 'discussion'}`,
        questionsHref: `${base}/questions`,
        paged,
      }),
    );
  expect(render('discussion', 200)).toContain(`href="${base}/questions"`);
  expect(render('discussion', 200, true)).not.toContain('/questions');
  expect(render('review', 200)).not.toContain('/questions');
  for (const status of [403, 404, 503]) expect(render('discussion', status)).not.toContain('/questions');
});

test('only public available summaries and one author batch leave the reader; cursor input remains bounded', async () => {
  const hidden = communityThread('review');
  const { client, requests } = fixture((request) =>
    isCommunity(request) && new URL(request.url).searchParams.get('kind') === 'review'
      ? Response.json({
          ...communityThreadPage(
            'review',
            communitySubject,
            [
              communityThread('review'),
              {
                ...hidden,
                id: 'hidden-review',
                availability: 'withheld',
                firstPost: {
                  ...hidden.firstPost,
                  body: fromPlainText('withheld body'),
                  decisionId: 'private-decision',
                },
              },
            ],
            'native-next',
          ),
          privateCount: 1000,
        })
      : undefined,
  );
  const data = await readSubjectCommunity(client, communitySubject.id, ['review', 'review', 'discussion']);
  expect(data.regions.review).toMatchObject({ state: 'unavailable' });
  expect(JSON.stringify(data)).not.toMatch(/withheld body|hidden-review|private-decision|privateCount/);
  const identities = requests.filter((request) => new URL(request.url).pathname === '/v1/accounts');
  expect(identities).toHaveLength(1);
  expect(new URL(identities[0]!.url).searchParams.get('ids')).toBe(communityAuthor.id);
  requests.length = 0;
  for (const cursor of ['', 'x'.repeat(4097)])
    expect(
      (await readSubjectCommunity(client, communitySubject.id, ['review'], true, cursor)).regions.review?.state,
    ).toBe('unavailable');
  expect(requests).toHaveLength(0);
  for (const next of ['', 'x'.repeat(4097)]) {
    const invalid = fixture((request) =>
      isCommunity(request) ? Response.json(communityThreadPage('review', communitySubject, [], next)) : undefined,
    );
    expect((await readSubjectCommunity(invalid.client, communitySubject.id, ['review'])).regions.review?.state).toBe(
      'unavailable',
    );
  }
  const cursor = 'x'.repeat(4096);
  const observed = fixture();
  const first = await readSubjectCommunity(observed.client, communitySubject.id, ['review'], true, cursor);
  const second = await readSubjectCommunity(observed.client, communitySubject.id, ['review'], true, cursor);
  expect(
    observed.requests.filter(isCommunity).map((request) => new URL(request.url).searchParams.get('cursor')),
  ).toEqual([cursor, cursor]);
  expect(first.sourceKey).toBeString();
  expect(first.sourceKey).not.toBe(second.sourceKey);
});

test('a private review response cannot populate ordinary rows or inherit public counts', () => {
  const request = {
    kind: 'subjectThreads',
    id: communitySubject.id,
    place: GLOBAL,
    threadKind: 'review',
    limit: 5,
  } as const;
  const page = communityThreadPage('review', communitySubject, [communityThread('review')], null);
  const following = { ...page, following: true };
  const read = (body: unknown, scope: true | 'following') =>
    composedCommunityRegion({ status: 200, body }, request, scope).state;
  expect(read(following, 'following')).toBe('ready');
  expect(read(following, true)).toBe('unavailable');
  expect(read(page, 'following')).toBe('unavailable');
  expect(read({ ...following, reviewTotal: { state: 'exact', value: 1 } }, 'following')).toBe('unavailable');
  expect(read({ ...following, reviewTags: [] }, 'following')).toBe('unavailable');
});

test('native community identity uses the public identity batch: live, unknown, and deletion stay distinct', () => {
  const thread = communityThread('discussion');
  const region = composedCommunityRegion(
    { status: 200, body: communityThreadPage('discussion', communitySubject, [thread], null) },
    { kind: 'subjectThreads', id: communitySubject.id, place: GLOBAL, threadKind: 'discussion', limit: 5 },
  );
  if (region.state !== 'ready' || !region.threads[0]?.nativeCard) throw new Error('Expected a native card');
  const leftover = region.threads[0]!.nativeCard.author;
  expect(leftover?.handle).toBe(communityAuthor.handle);
  const html = (authors: PageAuthors) =>
    renderToStaticMarkup(
      createElement(SubjectCommunityRegion, {
        id: 'discussion',
        kind: 'discussion',
        region,
        authors,
        now: '2026-10-24T01:00:00.000Z',
        subject: communitySubject,
        locale: 'en',
        href: '/en/subjects/subject/discussion',
      }),
    );
  const live = html({ [communityAuthor.id]: communityAuthor });
  expect(live).toContain('Mira Okabe');
  expect(live).toContain('/en/@mira');
  const unknown = html({});
  expect(unknown).toContain(m.thread_author_unknown());
  expect(unknown).not.toContain('/en/@mira');
  const deleted = html({
    [communityAuthor.id]: { id: communityAuthor.id, kind: 'actor', state: 'deleted' },
  });
  expect(deleted).toContain(m.thread_author_deleted());
  expect(deleted).not.toContain('/en/@mira');
  expect(deleted).not.toContain('Mira Okabe');
});

test('ordinary discussion creation keeps the chosen subject and review conflicts retain the author-owned native target', async () => {
  const review = communityThread('review');
  const discussion = { ...communityThread('discussion'), placeId: interfaceRealmId };
  const reviewKey = crypto.randomUUID();
  const { client, requests } = fixture((request) => {
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/v1/threads') return;
    return request.headers.get('idempotency-key') === JSON.stringify(reviewKey)
      ? Response.json({ code: 'conflict', existingThreadId: review.id }, { status: 409 })
      : Response.json({ thread: discussion }, { status: 201 });
  });
  const sessionEnv = {
    AUTH_ISSUER: 'https://auth.example.test',
    API_RESOURCE: 'https://api.example.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'website',
    WEBSITE_CLIENT_KEY: '{}',
    SESSIONS: {
      idFromName: (name: string) => name,
      get: () => ({
        credential: async () => ({
          status: 'active',
          accessToken: 'viewer',
          subject: communityAuthor.id,
          csrfToken: 'csrf',
        }),
      }),
    } as SessionEnv['SESSIONS'],
  };
  const request = new Request('https://rezics.test/', {
    headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
  });
  const input = {
    subjectId: communitySubject.id,
    title: 'A second review',
    body: fromPlainText('Another reading', 'blocks'),
  };
  const result = await startThreadRequest(
    { ...input, placeId: GLOBAL, kind: 'review', idempotencyKey: reviewKey },
    request,
    sessionEnv,
    client,
    () => ({ ok: false, reason: 'conflict' }),
  );
  expect(result).toMatchObject({ ok: false, existingReviewId: review.id });
  if (result.ok || !result.existingReviewId) throw new Error('Expected native review conflict');
  expect(renderToStaticMarkup(createElement(ExistingReviewNotice, { reviewId: result.existingReviewId }))).toContain(
    `/en/threads/${review.id}`,
  );
  const started = await startThreadRequest(
    { ...input, placeId: interfaceRealmId, idempotencyKey: crypto.randomUUID() },
    request,
    sessionEnv,
    client,
    () => ({ ok: false, reason: 'unavailable' }),
  );
  expect(started).toMatchObject({
    ok: true,
    thread: { id: discussion.id, placeId: interfaceRealmId, boardId: discussion.boardId },
  });
  const opening = { ...input, licence: 'LicenseRef-rezics-terms', visibility: 'published' };
  expect(requests).toHaveLength(2);
  expect(await requests[0]!.json()).toEqual({ ...opening, placeId: GLOBAL, kind: 'review' });
  expect(await requests[1]!.json()).toEqual({ ...opening, placeId: interfaceRealmId });
});
