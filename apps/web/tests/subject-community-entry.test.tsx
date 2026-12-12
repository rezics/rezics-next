import { expect, mock, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import type { CommunityRequest } from '../src/features/pages/subject-community';
import * as start from '../.storybook/react-start';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));

const { SubjectCommunityRegion } = await import('../src/features/pages/subject-community-view');
const { composedCommunityRegion } = await import('../src/features/pages/subject-community');
const { GLOBAL } = await import('../src/features/pages/subject-ratings');
const { communityCurrentEntry, communitySubject, communityThread, communityThreadPage } =
  await import('../src/kernel/fake/subject-community');
const { m } = await import('../src/paraglide/messages.js');

const realm = '01a17a3b-0884-721b-91ef-d7ffd7bb58e7';
const subjectId = communitySubject.id;

async function renderGlobalReviews(bookReviews = false, guest = false) {
  const thread = communityThread('review');
  const entry = communityCurrentEntry('review', communitySubject, GLOBAL, guest ? 'sign-in' : 'allowed');
  const request: CommunityRequest = {
    kind: 'subjectThreads',
    id: subjectId,
    place: GLOBAL,
    threadKind: 'review',
    limit: 20,
    cursor: 'older+reviews',
  };
  const region = composedCommunityRegion(
    { status: 200, body: communityThreadPage('review', communitySubject, [thread], null, GLOBAL, entry) },
    request,
  );
  const href = `/en/subjects/${subjectId}/the-little-prince/reviews`;
  const root = createRootRoute({
    component: () => (
      <SubjectCommunityRegion
        id="reviews"
        bookReviews={bookReviews}
        kind="review"
        region={region}
        authors={{}}
        now="2026-10-24T00:00:00.000Z"
        subject={communitySubject}
        locale="en"
        href={href}
        currentHref={href}
        paged
      />
    ),
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ['/'] }) });
  await router.load();
  const html = renderToStaticMarkup(<RouterProvider router={router} />);
  const links = [...html.matchAll(/href="([^"]*\/publish\/[^"]+)"/g)].map((match) => match[1]!);
  const returnTo = `${href}?cursor=older%2Breviews&node=reviews#subject-community-reviews`;
  const composer = `/en/subjects/${subjectId}/publish/${GLOBAL}/review`;
  return { html, links, composer: `${composer}?returnTo=${encodeURIComponent(returnTo)}` };
}

test('a Global review opens the Subject composer and returns to the supplied reviews window', async () => {
  const { html, links, composer } = await renderGlobalReviews();
  expect(links).toEqual([composer]);
  expect(html).toContain(m.subject_community_review({}, { locale: 'en' }));
});

test('full Book Reviews keeps a single direct creation link and returns guests to the same review window', async () => {
  const member = await renderGlobalReviews(true);
  expect(member.links).toEqual([member.composer]);
  expect(member.html).toContain(m.subject_book_review_write({}, { locale: 'en' }));
  const guest = await renderGlobalReviews(true, true);
  expect(guest.html).toContain(`href="/auth/sign-in?return_to=${encodeURIComponent(guest.composer)}"`);
  for (const { html } of [member, guest]) {
    expect(html.match(/data-slot="book-write-review"/g)).toHaveLength(1);
    expect(html).not.toContain('data-slot="community-entry"');
  }
});

test('discussion entry binds current policy and action to the requested Subject, place and kind', () => {
  for (const place of [GLOBAL, realm]) {
    const request: CommunityRequest = {
      kind: 'subjectThreads',
      id: subjectId,
      place,
      threadKind: 'discussion',
      limit: 5,
    };
    const page = communityThreadPage('discussion', communitySubject, [], null, place);
    const read = (entry: unknown) => composedCommunityRegion({ status: 200, body: { ...page, entry } }, request);
    const current = communityCurrentEntry('discussion', communitySubject, place);
    for (const action of ['allowed', 'sign-in', 'denied', 'unavailable']) {
      expect(read({ ...current, actions: { createThread: action } })).toMatchObject({
        state: 'ready',
        entry: { state: 'current', policy: { title: current.policy.title, revision: current.policy.revision }, action },
        request,
      });
    }
    for (const state of ['concealed', 'unavailable']) {
      expect(read({ state, request: current.request })).toMatchObject({ state: 'ready', entry: { state } });
    }
    for (const invalid of [
      undefined,
      { ...current, request: { ...current.request, subjectId: realm } },
      { ...current, request: { ...current.request, placeId: place === GLOBAL ? realm : GLOBAL } },
      { ...current, request: { ...current.request, kind: 'review' } },
      { ...current, policy: { ...current.policy, revision: 'unknown' } },
      { ...current, actions: { createThread: 'unknown' } },
    ]) {
      expect(read(invalid)).toEqual({ state: 'unavailable', request });
    }
  }
});
