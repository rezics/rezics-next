import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { createKernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { threadLocation } from '../src/threads/thread-href';
import { documentText, fromPlainText } from '@rezics/document';
import { readingPage } from './thread-reading-fixture';
import { renderedDocument } from './support/rendered-document';
import { ReplyIntent } from '../src/threads/reply-context-intent';
import { replyToThreadRequest } from '../src/threads/reply-context-request';
import type { ThreadPost } from '../src/threads/thread-page';
import type { CreatedPost } from '../src/threads/actions';
import type { ThreadReadingPage, ThreadReadingPersonal } from '../src/threads/thread-reading';
import realm from '../src/kernel/recorded/board-realm-realm.json';
import { m } from '../src/paraglide/messages.js';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { ThreadReading } = await import('../src/threads/thread-reading');
const { ThreadReadingHeader, ThreadReadingPost } = await import('../src/threads/thread-page-view');

async function render(
  page: ThreadReadingPage,
  personal?: ThreadReadingPersonal,
  pageCurrent = true,
  placeReturn?: string,
) {
  const region = createElement(ThreadReading, {
    page,
    pageCurrent,
    personal,
    Post: ThreadReadingPost,
    session: personal ? 'signed-in' : 'signed-out',
    returnTo: '/',
    renderHeader: (title, visiblePage) =>
      createElement(ThreadReadingHeader, {
        page: visiblePage,
        title,
        placeReturn,
        publicationReturnCurrent: pageCurrent,
      }),
    onMutation: async () => {},
    onPageRefresh: async () => page,
  });
  const route = createRootRoute({ component: () => region });
  const router = createRouter({ routeTree: route, history: createMemoryHistory({ initialEntries: ['/'] }) });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await router.load();
  return renderToStaticMarkup(
    createElement(QueryClientProvider, { client: queryClient }, createElement(RouterProvider, { router })),
  );
}

test('a guest can read the discussion, follow its Realm and continue past a sparse page', async () => {
  const page = await readingPage();
  const html = await render(page);
  expect(html).toContain('data-slot="thread-reading"');
  expect(html).toContain(page.thread.title!);
  expect(html).toContain('Mira Okabe');
  expect(html).toContain(m.thread_reading_share());
  expect(html).not.toContain(m.thread_history_show());
  expect(html).toContain(m.report_more());
  const guest = renderedDocument(html).querySelector('[data-slot="conversation-opening"] + li');
  expect(guest?.textContent).toContain(m.thread_reply_placeholder());
  expect(guest?.nextElementSibling?.getAttribute('data-slot')).toBe('conversation-comments');
  expect(html).not.toContain('name="idempotency_key"');
  expect(html).not.toContain('thread-community-heading');
  for (const post of page.posts.posts) expect(html).toContain(`id="post-${post.id}"`);
  const lifecycle: ThreadReadingPage = {
    ...page,
    publicationPlace: { kind: 'realm', id: realm.realm.realmId },
    realm: { id: realm.realm.realmId, title: realm.realm.title, summary: realm.realm.summary },
    posts: {
      ...page.posts,
      posts: page.posts.posts.map((post, index): ThreadPost => {
        if (index === 2 || post.availability !== 'available') return post;
        return index === 0
          ? { ...post, body: null, sha256: null, removed: true, availability: 'erased' }
          : { ...post, body: null, sha256: null, removed: true, availability: 'withheld' };
      }),
    },
  };
  const removed = await render(lifecycle);
  expect(removed).toContain(realm.realm.summary);
  expect(removed).toContain(`href="/en/realms/${realm.realm.realmId}"`);
  expect(removed).toContain(m.thread_post_deleted());
  expect(removed).toContain(m.thread_post_withheld());
  expect(removed).toContain(m.thread_reply_parent_deleted());
  for (const post of page.posts.posts.slice(0, 2)) {
    if (post.availability === 'available') {
      for (const text of documentText(post.body).split('\n').filter(Boolean)) expect(removed).not.toContain(text);
    }
  }
  const openingOnly = await render({
    ...page,
    posts: { ...page.posts, posts: [page.posts.posts[0]!], next: 'later-replies' },
  });
  expect(openingOnly).not.toContain(m.rw_discussion_no_replies());
  expect(openingOnly).not.toContain('cursor=later-replies');
  const empty = await render({ ...page, posts: { ...page.posts, posts: [], next: 'signed-continuation' } });
  expect(empty).not.toContain('cursor=signed-continuation');
  expect(empty).not.toContain(m.thread_posts_empty());
});

test('Questions carries a linked Subject list from the current discussion in its own public or protected Realm', async () => {
  const reading = await readingPage();
  const { realmId: id, title } = realm.realm;
  const subject = {
    id: '01a17a3b-0884-721b-91ef-d7ffd7bb58e4',
    label: 'The Little Prince',
    labels: {},
    types: ['schema:Book'],
    cover: null,
  };
  const page: ThreadReadingPage = {
    ...reading,
    thread: { ...reading.thread, placeId: id, subjectIds: [subject.id] },
    subjects: [subject],
    realm: { id, title, visibility: 'public' },
    publicationPlace: { kind: 'realm', id },
  };
  const origin = `/en/realms/${id}?view=classification&type=schema%3ABook&subject=${subject.id}&directoryCursor=books&threadCursor=threads`;
  const html = await render(page, undefined, true, origin);
  expect(html).toContain(`/questions?realm=${id}&amp;placeReturn=${encodeURIComponent(origin)}`);
  const protectedPage: ThreadReadingPage = { ...page, realm: { id, title, visibility: 'protected' } };
  expect(await render(protectedPage, undefined, true, origin)).toContain(
    `/questions?realm=${id}&amp;placeReturn=${encodeURIComponent(origin)}`,
  );
  expect(await render(protectedPage, undefined, false, origin)).not.toContain('threadCursor');
  expect(await render(page, undefined, false, origin)).not.toContain('threadCursor');
});

test('an unavailable locator can restart the thread or return to its exact Global row', async () => {
  const page: ThreadReadingPage = {
    ...(await readingPage()),
    publicationPlace: { kind: 'global', id: PAGE_GLOBAL_CONTEXT },
    linkedPostUnavailable: true,
  };
  const origin = '/en/discussions?sort=hot&cursor=more%2Bnotes';
  const html = await render(page, undefined, true, origin);
  expect(html).toContain(m.thread_post_unavailable());
  expect(html).toContain(`href="${origin.replace('&', '&amp;')}#discussion-${page.thread.id}"`);
  expect(html).toContain(`href="${threadLocation('en', page.thread, undefined, undefined, undefined, origin)}"`);
  const retired = await render(page, undefined, false, origin);
  expect(retired).not.toContain(m.thread_post_unavailable());
  expect(retired).not.toContain('#discussion-');
  expect(retired).not.toContain('data-slot="conversation-jumps"');
});

test('a selected reply keeps its native intent on retry and the returned relationship reaches the real reading region after current refusals', async () => {
  const page = await readingPage();
  const parent = page.posts.posts[1]!;
  if (parent.availability !== 'available') throw new Error('The recorded parent must be readable');
  const created: CreatedPost = {
    ...parent,
    id: '0192f3a0-6c1e-7b2a-9d4e-000000000090',
    parentId: parent.id,
    body: fromPlainText('A reply returned by the command.', 'blocks'),
  };
  const intent = new ReplyIntent('0192f3a0-6c1e-7b2a-9d4e-000000000091');
  const draft = { title: '', body: created.body, mediaIds: [] };
  const command = intent.prepare(draft, parent.id);
  const calls: { key: string | null; body: string }[] = [];
  let denied = false;
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      calls.push({ key: request.headers.get('idempotency-key'), body: await request.text() });
      expect(request.headers.get('authorization')).toBe('Bearer current-viewer');
      if (denied) return Response.json({ code: 'forbidden' }, { status: 403 });
      if (calls.length === 1) throw new Error('Response lost');
      return Response.json({ post: created }, { status: 201 });
    },
  });
  const send = () =>
    replyToThreadRequest(
      { ...intent.prepare(draft, parent.id), threadId: page.thread.id },
      client,
      'Bearer current-viewer',
      () => ({ ok: false, reason: 'forbidden' }),
    );
  expect(await send()).toEqual({ ok: false, reason: 'unavailable' });
  const result = await send();
  expect(calls[1]).toEqual(calls[0]);
  expect(JSON.parse(calls[0]!.body).parentId).toBe(parent.id);
  expect(result).toEqual({ ok: true, post: created });
  denied = true;
  expect(await send()).toEqual({ ok: false, reason: 'forbidden' });
  expect(calls[2]).toEqual(calls[0]);
  expect(intent.prepare(draft, null).idempotencyKey).not.toBe(command.idempotencyKey);
  if (!result.ok) throw new Error('A successful command must return the post');
  const html = await render(
    { ...page, posts: { ...page.posts, posts: [...page.posts.posts, result.post] } },
    {
      viewerId: parent.authorId,
      reactions: {},
      reviewVotes: {},
      idempotencyKey: command.idempotencyKey,
    },
  );
  expect(html).toContain(`id="post-${created.id}"`);
  const row = renderedDocument(html).querySelector(`#post-${created.id}`)?.closest('[data-conversation-row]');
  expect(row?.getAttribute('data-reply-parent')).toBe('1');
  expect(html).toContain('A reply returned by the command.');
  // The anonymous page can show the returned post but cannot admit a fresh member command.
  expect(html).not.toContain('name="idempotency_key"');
  expect(html).toContain(m.thread_reply_to_post());
});

test('each post keeps its byline and actions while revision details stay in the menu', async () => {
  const page = await readingPage();
  const first = page.posts.posts[0]!;
  if (first.availability !== 'available') throw new Error('The recorded opening post must be readable');
  const nativeAuthor = page.authors?.[first.authorId];
  if (!nativeAuthor) throw new Error('The recorded author batch must contain the opening author');
  const displayName = 'Mira Okabe with a very long unbroken surname ' + 'Okabe'.repeat(10);
  const handle = 'mira_' + 'reading'.repeat(3);
  const html = await render(
    { ...page, authors: { ...page.authors, [first.authorId]: { ...nativeAuthor, displayName, handle } } },
    { viewerId: first.authorId, reactions: {}, reviewVotes: {}, idempotencyKey: 'reading-composition' },
  );
  const column = html.indexOf('data-slot="thread-reading-column"');
  const header = html.indexOf('<header', column);
  const conversation = html.indexOf(`id="thread-${page.thread.id}"`);
  expect(column).toBeGreaterThan(-1);
  expect(header).toBeGreaterThan(column);
  expect(conversation).toBeGreaterThan(header);
  expect(html).not.toContain(m.author_erasure_action());

  for (const post of page.posts.posts) {
    if (post.availability !== 'available') continue;
    const start = html.indexOf(`id="post-${post.id}"`);
    const item = html.slice(start, html.indexOf('</article>', start));
    const body = item.indexOf('data-slot="document-body"');
    expect(start).toBeGreaterThan(conversation);
    expect(body).toBeGreaterThan(-1);
    const postActions = item.indexOf('data-slot="post-conversation-actions"');
    expect(postActions).toBeGreaterThan(body);
    expect(item.slice(postActions)).toContain('data-slot="content-action-trigger"');
    expect(item).not.toContain(m.conversation_post_details());
    for (const text of documentText(post.body).split('\n').filter(Boolean)) expect(item).toContain(text);
    expect(item).not.toContain(`href="/en/posts/${post.id}/revisions/${post.revisionId}"`);
    if (post.id === first.id) {
      expect(item).toContain(m.thread_reading_share());
      expect(item).toContain('data-slot="community-activity"');
      expect(item).not.toContain(m.thread_reply_to_post());
    } else {
      expect(item).not.toContain(m.thread_reading_share());
      expect(item).toContain(m.thread_reply_to_post());
    }
    expect(item).not.toContain(`${m.thread_history_licence()}: ${post.licence}`);
    expect(item).not.toContain(m.thread_history_show());
    expect(item).not.toContain(m.exact_revision_heading());
  }
  const authorLink = renderedDocument(html).querySelector(`a[href="/en/@${handle}"]`);
  expect(authorLink?.textContent).toContain(displayName);
  expect(authorLink?.querySelector('[data-slot="avatar"]')).not.toBeNull();
  expect(html).toContain(m.thread_post_edited());
  for (const authors of [{}, null]) {
    const unknown = await render({ ...page, authors });
    expect(unknown).toContain(`id="post-${first.id}"`);
    expect(unknown).toContain(`dateTime="${first.createdAt}"`);
    expect(unknown).not.toContain('Mira Okabe');
    expect(unknown).not.toContain('/en/@mira');
    expect(unknown.includes(m.thread_author_unknown())).toBe(authors !== null);
  }
});

test('native page activity stays independent of loaded replies across opening, continuation and return', async () => {
  for (const cursor of [undefined, 'opaque:/+?=&next', undefined]) {
    const page = await readingPage(
      {
        state: 'current',
        cohort: 'public',
        count: { kind: 'lower-bound', value: 10_000 },
        lastActivityAt: '2026-11-04T00:00:00.000Z',
      },
      cursor,
    );
    const html = await render(page);
    const document = renderedDocument(html);
    const jumps = document.querySelectorAll('[data-slot="community-activity"]');
    expect(jumps).toHaveLength(1);
    const jump = jumps[0]!;
    expect(jump.closest('[data-slot="feed-action-bar"]')).not.toBeNull();
    expect(jump.closest('[data-slot="conversation-opening"]')).not.toBeNull();
    expect(jump.textContent).toBe('10K+');
    expect(jump.getAttribute('aria-label')).toBe('At least 10,000 replies');
    expect(jump.getAttribute('href')).toMatch(/^#post-/);
    expect(html).toContain('<time dateTime="2026-11-04T00:00:00.000Z"');
    expect(await render(page, undefined, false)).not.toContain('10K+');
    page.composed!.viewer = { kind: 'account', id: page.thread.authorId };
    expect(await render(page)).not.toContain('10K+');
  }
  const page = await readingPage({
    state: 'current',
    cohort: 'public',
    count: { kind: 'exact', value: 0 },
    lastActivityAt: null,
  });
  const zero = await render({ ...page, posts: { ...page.posts, posts: [page.posts.posts[0]!], next: null } });
  const count = renderedDocument(zero).querySelector('button[data-slot="community-activity"]');
  expect(count?.getAttribute('aria-label')).toBe('Replies: 0');
  expect(count?.hasAttribute('disabled')).toBe(true);
  expect(count?.textContent).toBe('0');
  expect(zero).not.toContain(m.board_thread_last_activity({ time: '' }));
  expect(zero).toContain(m.rwreplies_zero());
  expect(zero).not.toContain(m.rw_discussion_no_replies());
  for (const activity of [
    { state: 'withheld' },
    { state: 'current', cohort: 'public', count: { kind: 'lower-bound', value: 0 }, lastActivityAt: null },
  ] as const) {
    const limited = await readingPage(activity);
    const html = await render({
      ...limited,
      posts: { ...limited.posts, posts: [limited.posts.posts[0]!], next: null },
    });
    expect(html).toContain(m.rw_discussion_no_replies());
    expect(html).not.toContain(m.rwreplies_zero());
  }
  for (const activity of [{ state: 'withheld' }, { state: 'unavailable', retryable: true }] as const) {
    const html = await render(await readingPage(activity));
    const jump = renderedDocument(html).querySelector('a[data-slot="community-activity"]');
    expect(jump?.textContent).toBe('');
    expect(jump?.getAttribute('href')).toMatch(/^#post-/);
    expect(html).toContain(m.board_thread_activity_unavailable());
    expect(html).toContain(m.thread_activity_refresh_count());
    expect(html).not.toContain('Replies: 0');
    expect(html).toContain('data-slot="document-body"');
  }
});
