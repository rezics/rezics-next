import { expect, mock, test } from 'bun:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createKernelClient } from '@rezics/client';
import { subjectHref } from '../src/subject/subject-href';
import { publicationReturnForPlace } from '../src/threads/publication-return';
import { realmReadingReturn, realmReadingSelection, realmShelfReturn } from '../src/community/realm-reading-return';
import { threadLocation } from '../src/threads/thread-href';
import * as start from '../.storybook/react-start';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));

const kernel = createKernelClient('http://kernel.local', {
  fetch: (await import('../src/kernel/fake')).createStoryRecordedKernelFetch(),
});
const kernelClientModule = await import('../src/kernel/client');
mock.module('../src/kernel/client', () => ({ ...kernelClientModule, kernelClient: () => kernel }));

const { AnonymousSessionContext } = await import('../src/session/query');

const { subjectCommunityVisitReturn, withSubjectVisitReturn } =
  await import('../src/features/pages/subject-visit-navigation');
const { interfaceRealmAddress, interfaceRealmId, interfaceRealmDiscussionThreads } =
  await import('../src/kernel/fake/realm-home-interface');
const { threadCreationPreset } = await import('../src/threads/thread-creation-lifetime');
const { RealmPage } = await import('../src/session/community-application');
const { loadRealmPage } = await import('../src/community/realm-page-model');
const { readThreadPage } = await import('../src/threads/reads');
const { ThreadReading } = await import('../src/threads/thread-reading');
const { ThreadReadingHeader, ThreadReadingPost } = await import('../src/threads/thread-page-view');
const { SignInPrompt } = await import('../src/threads/composer');
const { getLocale, overwriteGetLocale } = await import('../src/paraglide/runtime.js');
const { m } = await import('../src/paraglide/messages.js');

async function render(component: ReactNode, path = '/') {
  const client = new QueryClient();
  const root = createRootRoute();
  const route = createRoute({ getParentRoute: () => root, path: '$', component: () => component });
  const router = createRouter({
    routeTree: root.addChildren([route]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  await router.load();
  try {
    return renderToStaticMarkup(
      createElement(
        QueryClientProvider,
        { client },
        createElement(AnonymousSessionContext.Provider, { value: true }, createElement(RouterProvider, { router })),
      ),
    );
  } finally {
    client.clear();
  }
}

async function withStoryRequest<T>(read: () => Promise<T>): Promise<T> {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: new URL(`https://site.example.test/en/realms/${interfaceRealmId}`) },
  });
  try {
    return await read();
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else Reflect.deleteProperty(globalThis, 'window');
  }
}

function readCommunity() {
  return loadRealmPage(
    kernel,
    new Request(`https://site.example.test/en/realms/by-address/${interfaceRealmAddress}`),
    {},
    { address: interfaceRealmAddress },
    'anonymous',
  );
}

test('a Realm discussion opens the selected conversation and returns to the same community', async () => {
  const previous = getLocale;
  try {
    overwriteGetLocale(() => 'en');
    const page = await readCommunity();
    const origin = `/en/realms/${interfaceRealmId}`;
    expect(page.realm.id).toBe(interfaceRealmId);
    const discussion = page.realm.discussions;
    if (discussion?.state !== 'current') throw new Error('Missing current Realm discussions');
    const source = interfaceRealmDiscussionThreads[0]!;
    const thread = discussion.threads.find((row) => row.id === source.id);
    if (!thread) throw new Error('Missing Realm discussion with replies');
    const realmHtml = await render(createElement(RealmPage, { page, realmTabs: true }), origin);
    expect(realmHtml).toContain(page.realm.title);
    const href = threadLocation('en', thread, undefined, undefined, undefined, origin);
    expect(realmHtml).toContain(`href="${href}"`);
    const placeReturn = new URL(href, 'https://site.test').searchParams.get('placeReturn');
    expect(publicationReturnForPlace(placeReturn, page.realm.id, 'en')).toBe(origin);
    expect(publicationReturnForPlace(placeReturn, source.boardId, 'en')).toBeUndefined();
    expect(publicationReturnForPlace(placeReturn, page.realm.id, 'ja')).toBeUndefined();

    const threadPage = await withStoryRequest(() =>
      readThreadPage({ data: { id: thread.id, credentialMode: 'anonymous' } }),
    );
    if ('redirect' in threadPage) throw new Error('The native thread unexpectedly redirected');
    expect(threadPage.thread.id).toBe(thread.id);
    expect(threadPage.publicationPlace).toEqual({ id: page.realm.id, kind: 'realm' });
    expect(threadPage.realm?.id).toBe(page.realm.id);

    const openingId = threadPage.thread.firstPost.id;
    const replies = threadPage.posts.posts.filter((post) => post.parentId === openingId);
    expect(replies.length).toBeGreaterThan(0);
    expect(threadPage.posts.posts[0]?.id).toBe(openingId);
    const earlierPostIds = new Set<string>();
    for (const post of threadPage.posts.posts) {
      if (post.parentId !== null) expect(earlierPostIds.has(post.parentId)).toBe(true);
      earlierPostIds.add(post.id);
    }

    const reading = await render(
      createElement(ThreadReading, {
        page: threadPage,
        Post: ThreadReadingPost,
        personal: undefined,
        session: 'signed-out',
        readerSubject: null,
        returnTo: `/en/threads/${threadPage.thread.id}`,
        signedOut: createElement(SignInPrompt, {
          returnTo: `/en/threads/${threadPage.thread.id}`,
          label: m.threads_sign_in_to_reply(),
        }),
        renderHeader: (title, current) =>
          createElement(ThreadReadingHeader, { page: current, title, placeReturn: origin }),
        onMutation: async () => {},
        onPageRefresh: async () => threadPage,
      }),
      `/en/threads/${threadPage.thread.id}`,
    );
    expect(reading).toContain(m.thread_posts_heading());
    expect(reading).toContain(m.threads_sign_in_to_reply());
    expect(reading).toContain(`href="${origin}"`);
    for (const post of threadPage.posts.posts) {
      if (post.availability !== 'available') continue;
      const firstBlock = post.body.doc.content[0] as { content?: { text?: string }[] } | undefined;
      const text = firstBlock?.content?.map((node) => node.text ?? '').join('') ?? '';
      if (text) expect(reading).toContain(text);
    }
  } finally {
    overwriteGetLocale(previous);
  }
});

test('published works keep the supplying Realm shelf and the localized discussion return', async () => {
  const page = await readCommunity();
  expect(page.realm.published.length).toBeGreaterThan(0);
  const previous = getLocale;
  try {
    for (const locale of ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'fr', 'de', 'es'] as const) {
      overwriteGetLocale(() => locale);
      const origin = `/${locale}/realms/${page.realm.id}`;
      const html = await render(createElement(RealmPage, { page, realmTabs: true }), `${origin}?view=publications`);
      const links = [...html.matchAll(/href="([^"]+)"/g)].map(
        (match) => new URL(match[1]!.replaceAll('&amp;', '&'), 'https://site.test'),
      );
      expect(html.match(/id="realm-published-heading"/g) ?? []).toHaveLength(1);
      for (const subject of page.realm.published) {
        const destination = links.find(
          (url) => url.pathname.includes(`/subjects/${subject.id}/`) && url.searchParams.has('via'),
        );
        expect(destination?.searchParams.get('realm')).toBe(page.realm.id);
        expect(destination?.searchParams.get('via')).toBe(
          `${origin}?node=publications#realm-publication-${subject.id}`,
        );
        expect(destination?.searchParams.has('board')).toBe(false);
      }
      const selected = realmShelfReturn({
        href: origin,
        locale,
        node: 'publications',
        cursor: 'native/+window=',
        id: page.realm.published[0]?.id,
      });
      expect(realmReadingSelection(selected)).toMatchObject({ node: 'publications', cursor: 'native/+window=' });
      expect(realmReadingReturn(`${origin}?private=draft`, locale)).toBeUndefined();
      expect(realmReadingReturn(`${origin}?node=publications&cursor=a&cursor=b`, locale)).toBeUndefined();
      expect(realmReadingReturn(selected, locale === 'en' ? 'ja' : 'en')).toBeUndefined();
      expect(realmReadingReturn(`//elsewhere.test${origin}`, locale)).toBeUndefined();
    }
    overwriteGetLocale(() => 'en');
    const subject = page.realm.published[0]!;
    const source = `/en/subjects/${subject.id}/work/reviews?realm=${page.realm.id}&node=review-list&cursor=original%2Fwindow#subject-community-review-list`;
    expect(subjectCommunityVisitReturn(source, 'en')).toBe(source);
    expect(threadCreationPreset({ subject: subject.id, returnTo: source }, 'en')).toMatchObject({
      subject: subject.id,
      returnTo: source,
    });
    expect(
      new URL(
        withSubjectVisitReturn(subjectHref({ id: subject.id, label: 'work' }, 'en').href, source, 'en'),
        'https://site.test',
      ).searchParams.get('via'),
    ).toBe(source);
  } finally {
    overwriteGetLocale(previous);
  }
});
