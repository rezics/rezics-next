import { expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { fromPlainText } from '@rezics/document';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadThreadPage, type LoadedThreadPage } from '../src/threads/thread-page';
import { m } from '../src/paraglide/messages.js';
import { threadLocation, threadSearch, videoPostHref, videoPostIntent } from '../src/threads/thread-href';
import { websiteSignInHref } from '../src/session/return-target';
import { parseSearch } from '../src/router-search';
import { DocumentBody } from '../src/document-body';
import { videoArrivalTarget } from '../src/threads/video-arrival';
import { beginPostArrival } from '../src/threads/post-arrival';
import { conversationDiscussion as thread, conversationDiscussionReplies } from '../src/kernel/fake/board-conversation';
import { authoredReadingPage } from '../src/kernel/fake/thread-reading-page';
import { homeFeedDestination } from '../src/features/feed/home-feed-destination';
import { homeFeedStoryPage } from '../src/kernel/fake/home-feed-stories';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { ThreadReading, focusThreadPostLocation } = await import('../src/threads/thread-reading');
const { ThreadReadingHeader, ThreadReadingPost } = await import('../src/threads/thread-page-view');
const target = {
  ...conversationDiscussionReplies[0]!,
  id: '0192f3a0-6c1e-7b2a-9d4e-000000009999',
  body: fromPlainText('Linked post beyond the first page.', 'blocks'),
};
const cursor = 'signed-predecessor/opaque+cursor';
const verification = { sitekey: '', scriptUrl: '' };

function native(mode: 'available' | 'missing' | 'withdrawn') {
  const paths: string[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      paths.push(url.pathname + url.search);
      expect(request.headers.get('authorization')).toBeNull();
      if (url.pathname === `/v1/threads/${thread.id}`) return Response.json({ thread });
      if (url.pathname.endsWith('/location')) {
        expect(request.cache).toBe('no-store');
        return mode === 'missing' ? Response.json({}, { status: 404 }) : Response.json({ cursor });
      }
      if (url.pathname === `/v1/threads/${thread.id}/reading-page`) {
        expect(request.cache).toBe('no-store');
        if (mode === 'missing') expect(url.search).toBe('');
        else expect(url.searchParams.get('cursor')).toBe(cursor);
        const page = authoredReadingPage(thread, mode === 'available' ? [target] : []);
        if (mode !== 'missing') {
          page.query.cursor = cursor;
          page.replies.next = 'signed-next';
        }
        return Response.json(page);
      }
      throw new Error(`Unexpected read: ${url}`);
    },
  });
  return { client, paths };
}

async function render(loaded: LoadedThreadPage) {
  const page = { ...loaded, authors: {}, subjects: [], provenanceSubjects: [], now: '2030-01-01T00:00:00Z' };
  const root = createRootRoute({
    component: () => (
      <ThreadReading
        page={page}
        Post={ThreadReadingPost}
        personal={undefined}
        session="signed-out"
        returnTo="/"
        renderHeader={(title) => <ThreadReadingHeader page={page} title={title} />}
        onMutation={async () => {}}
        onPageRefresh={async () => page}
      />
    ),
  });
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ['/?cursor=unrelated-old-page'] }),
  });
  await router.load();
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const request = new Request('https://web.test/en/threads/linked');
const input = { id: thread.id, post: target.id, cursor: 'unrelated-old-page' };

test.each(['moderation', 'Home'])(
  '%s cross-page link renders the exact admitted post through one native page, with ordinary continuation',
  async (source) => {
    const { client, paths } = native('available');
    const { moderationTargetContent } = await import('../src/moderation/target-content');
    const evidence = {
      id: target.id,
      kind: 'post',
      state: 'available',
      post: target,
      thread,
      now: '2030-01-01T00:00:00Z',
      documentMedia: { kind: 'unavailable' },
    };
    const markup = renderToStaticMarkup(
      moderationTargetContent({
        key: `post:${target.id}`,
        kind: 'post',
        value: { moderationEvidence: evidence },
      }),
    );
    const href =
      source === 'moderation'
        ? /href="([^"]+)"/.exec(markup)![1]!
        : homeFeedDestination(
            {
              ...homeFeedStoryPage().feedItems.find((item) => item.destination.kind === 'thread')!,
              destination: { kind: 'post', threadId: thread.id, title: thread.title, postId: target.id },
            },
            'en',
          )!;
    const destination = new URL(href, request.url);
    expect(destination.searchParams.get('post')).toBe(target.id);
    expect(destination.hash).toBe(`#post-${target.id}`);
    const linkedInput = { id: input.id, ...threadSearch(Object.fromEntries(destination.searchParams)) };
    const page = await loadThreadPage(client, request, {}, linkedInput, verification, 'anonymous');
    expect(page.posts.posts.map((post) => post.id)).toEqual([thread.firstPost.id, target.id]);
    const html = await render(page);
    expect(html).toContain(`id="post-${target.id}"`);
    expect(html).toContain('Linked post beyond the first page.');
    expect(html).not.toContain('signed-next');
    expect(html).not.toContain(`?post=${target.id}`);
    expect(paths.filter((path) => path.includes('/location'))).toHaveLength(1);
    expect(paths.filter((path) => path.includes('/reading-page?'))).toHaveLength(1);
    expect(paths).toHaveLength(2);
  },
);

for (const mode of ['missing', 'withdrawn'] as const) {
  test(`${mode} linked posts disclose no previous body and offer recovery to the thread beginning`, async () => {
    const { client, paths } = native(mode);
    const page = await loadThreadPage(client, request, {}, input, verification, 'anonymous');
    expect(page.linkedPostUnavailable).toBe(true);
    const html = await render(page);
    expect(html).not.toContain('Linked post beyond the first page.');
    expect(html).not.toContain(`id="post-${target.id}"`);
    expect(html).toContain('role="status"');
    expect(html.includes(m.thread_reading_position_restart())).toBe(mode === 'withdrawn');
    expect(html).toContain(`href="${threadLocation('en', thread)}"`);
    expect(paths.filter((path) => /\/reading-page(?:\?|$)/.test(path))).toHaveLength(1);
    expect(paths).toHaveLength(2);
  });
}

test('canonical redirects retain a linked post and fragment before any downstream reads', async () => {
  const { client, paths } = native('available');
  const page = await loadThreadPage(
    client,
    request,
    {},
    { ...input, expectedSlug: 'obsolete-title' },
    verification,
    'anonymous',
  );
  expect('redirect' in page).toBe(true);
  expect(paths).toEqual([`/v1/threads/${thread.id}`]);
  const search = threadSearch({ post: target.id, cursor });
  for (const title of [thread.title, null]) {
    const href = threadLocation('en', { id: thread.id, title }, search.cursor, search.post);
    const url = new URL(href, 'https://web.test');
    expect(url.searchParams.get('post')).toBe(target.id);
    expect(url.searchParams.get('cursor')).toBe(cursor);
    expect(url.hash).toBe(`#post-${target.id}`);
  }
});

test('a video link survives sign-in and a title redirect and selects only its disclosed occurrence', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window();
  try {
    const revisionId = '0193c100-0000-7000-8000-000000000102';
    const host = { threadId: thread.id, postId: target.id, revisionId };
    const nodeId = 'frame.2 & 3 #4 + 終';
    const destination = videoPostHref('fr', { ...host, nodeId })!;
    const login = new URL(websiteSignInHref(destination), request.url);
    const resumed = new URL(login.searchParams.get('return_to')!, request.url);
    const params = threadSearch(parseSearch(resumed.search));
    const current = new URL(
      threadLocation(
        'fr',
        { id: thread.id, title: 'New title' },
        undefined,
        params.post,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        params.board,
        params.video,
      ),
      request.url,
    );
    const { video, post } = threadSearch(parseSearch(current.search));
    expect(current.hash).toBe('#post-' + target.id);
    expect(videoPostIntent(post, video)).toEqual({ revisionId, nodeId });
    expect(videoPostHref('fr', { ...host, nodeId: '🌊'.repeat(256) })!.length).toBeLessThan(2048);
    expect(threadSearch({ post, video: [video, video] }).video).toBeUndefined();
    const block = (id: string, conceal = false) => ({
      type: 'video',
      attrs: { id, conceal, reference: { subjectId: '0193c100-0000-7000-8000-000000000103' } },
    });
    const document = {
      ...fromPlainText('', 'blocks'),
      doc: { type: 'doc', content: [block('first'), block(nodeId), block('hidden', true)] },
    };
    const container = window.document.createElement('div') as unknown as HTMLElement;
    container.innerHTML = renderToStaticMarkup(<DocumentBody linkedVideos={host} document={document} locale="fr" />);
    const buttons = container.querySelectorAll('button[data-video-node-id]');
    expect(buttons.length).toBe(2);
    const source = { id: target.id, revisionId };
    expect(videoArrivalTarget(container, source, video)).toBe(buttons[1] as HTMLElement);
    expect(videoArrivalTarget(container, { ...source, revisionId: thread.id }, video)).toBeUndefined();
    const hidden = new URL(videoPostHref('fr', { ...host, nodeId: 'hidden' })!, request.url);
    expect(videoArrivalTarget(container, source, hidden.searchParams.get('video')!)).toBeUndefined();
    container.innerHTML = renderToStaticMarkup(<DocumentBody linkedVideos document={document} locale="fr" />);
    expect(videoArrivalTarget(container, source, video)).toBeUndefined();
    const draft = renderToStaticMarkup(<DocumentBody document={document} locale="fr" />);
    expect(draft).not.toContain('aria-haspopup="dialog"');
  } finally {
    await window.happyDOM.abort();
  }
});

test('a rendered admitted permalink focuses its visible boundary and rejects stale or withheld targets', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window();
  const scrolls: { element: Element; block?: ScrollLogicalPosition }[] = [];
  window.HTMLElement.prototype.scrollIntoView = function (options) {
    scrolls.push({ element: this, block: options?.block });
  };
  try {
    const { client } = native('available');
    const page = await loadThreadPage(client, request, {}, input, verification, 'anonymous');
    const host = window.document.createElement('main');
    host.innerHTML = await render(page);
    window.document.body.append(host);
    const boundary = host.querySelector<HTMLElement>(`#post-${target.id}`)!;
    const list = host.querySelector<HTMLOListElement>(`#thread-${thread.id}`)!;
    focusThreadPostLocation(`#post-${target.id}`, thread.id, page.posts.posts, list, true);
    expect(boundary.tabIndex).toBe(-1);
    expect(window.document.activeElement).toBe(boundary);
    expect(scrolls).toEqual([{ element: boundary, block: 'start' }]);

    const interruption = window.document.createElement('button');
    window.document.body.append(interruption);
    interruption.focus();
    focusThreadPostLocation(`#post-${target.id}`, thread.id, page.posts.posts, list, false);
    focusThreadPostLocation(`#post-${target.id}`, thread.id, [], list, true);
    expect(window.document.activeElement).toBe(interruption);
    expect(scrolls).toEqual([{ element: boundary, block: 'start' }]);
  } finally {
    await window.happyDOM.abort();
  }
});

test('Back repairs only the current focused reply after native scroll restoration', async () => {
  const { Window } = await import('happy-dom');
  const address = 'https://web.test' + threadLocation('en', thread, undefined, target.id);
  const window = new Window({ url: address, width: 390, height: 844 });
  try {
    const { client } = native('available');
    const page = await loadThreadPage(client, request, {}, input, verification, 'anonymous');
    const host = window.document.createElement('main');
    host.id = 'main-content';
    host.tabIndex = -1;
    host.innerHTML = await render(page);
    window.document.body.append(host);
    const boundary = host.querySelector<HTMLElement>(`#post-${target.id}`)!;
    const list = host.querySelector<HTMLOListElement>(`#thread-${thread.id}`)!;
    const frames: FrameRequestCallback[] = [];
    const view = boundary.ownerDocument.defaultView!;
    view.requestAnimationFrame = (callback) => {
      return frames.push(callback);
    };
    // An already queued callback can run even after its owner has retired.
    view.cancelAnimationFrame = () => {};
    const other = window.document.createElement('button');
    window.document.body.append(other);
    for (const reason of [
      'restored',
      'displaced',
      'visible',
      'hidden',
      'withdrawn',
      'replaced',
      'other-focus',
      'wheel',
      'keydown',
      'pointerdown',
      'touchstart',
      'popstate',
      'pagehide',
      'unmounted',
    ]) {
      view.history.replaceState({ __TSR_key: 'opening' }, '', address);
      boundary.hidden = false;
      // Route recovery hands focus to main before the post arrives.
      if (reason === 'visible') host.focus();
      else boundary.focus();
      let current = true;
      let scrolls = 0;
      boundary.scrollIntoView = () => scrolls++;
      let top = reason === 'visible' || reason === 'displaced' ? 120 : -4685;
      boundary.getBoundingClientRect = () => new view.DOMRect(0, top, 120, 80);
      const arrival = beginPostArrival(view, target.id);
      focusThreadPostLocation(view.location.hash, thread.id, page.posts.posts, list, true, () => current, arrival);
      expect(view.document.activeElement).toBe(boundary);
      expect(scrolls).toBe(1);
      expect(frames).toHaveLength(1);
      if (reason === 'displaced') {
        frames.shift()!(1);
        expect(scrolls).toBe(1);
        top += 121;
      } else if (reason === 'hidden') boundary.hidden = true;
      else if (reason === 'withdrawn') current = false;
      else if (reason === 'replaced') view.history.replaceState({ __TSR_key: 'replacement' }, '', address);
      else if (reason === 'other-focus') other.focus();
      else if (reason === 'unmounted') arrival.release();
      else if (reason !== 'visible' && reason !== 'restored') view.dispatchEvent(new view.Event(reason));
      frames.shift()!(2);
      expect(scrolls, reason).toBe(reason === 'restored' || reason === 'displaced' ? 2 : 1);
      if (reason === 'other-focus') expect(window.document.activeElement).toBe(other);
      arrival.release();
      frames.shift()?.(3);
      expect(scrolls, reason).toBe(reason === 'restored' || reason === 'displaced' ? 2 : 1);
    }
    for (const reason of ['reader-input', 'duplicate-locator']) {
      const url = new URL(address);
      if (reason === 'duplicate-locator') url.searchParams.append('post', target.id);
      view.history.replaceState({}, '', url.href);
      boundary.focus();
      let scrolls = 0;
      boundary.scrollIntoView = () => scrolls++;
      const arrival = beginPostArrival(view, target.id);
      if (reason === 'reader-input') view.dispatchEvent(new view.Event('pointerdown'));
      focusThreadPostLocation(view.location.hash, thread.id, page.posts.posts, list, true, () => true, arrival);
      expect(scrolls, reason).toBe(0);
      expect(frames).toHaveLength(0);
      arrival.release();
    }
  } finally {
    await window.happyDOM.abort();
  }
});
