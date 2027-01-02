import { afterAll, afterEach, expect, mock, spyOn, test } from 'bun:test';
import { act, useState, createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Window } from 'happy-dom';
import * as start from '../.storybook/react-start';
import { installLayoutGlobals } from './support/dom-globals';
import * as contentActions from '@rezics/ui/content-actions';
import * as toasts from '@rezics/ui/undo-toast';
import { documentText } from '@rezics/document';
import type { ThreadPost } from '../src/threads/reads';
import type { ThreadReadingPage } from '../src/threads/thread-reading';
import owned from '../src/kernel/recorded/thread-owned.json';
import ownedPosts from '../src/kernel/recorded/thread-owned-posts.json';
import { m } from '../src/paraglide/messages.js';
import { findExistingReview } from '../src/threads/post-writes';
import { RemovedPost } from '../src/threads/post-removed';

const window = new Window({ url: 'https://site.test/en/threads/owned' });
const restoreDom = installLayoutGlobals(window, {
  location: window.location,
  matchMedia: window.matchMedia.bind(window),
  HTMLFormElement: window.HTMLFormElement,
  HTMLButtonElement: window.HTMLButtonElement,
});
const { createRoot } = await import('react-dom/client');
const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } = await import('@tanstack/react-router');
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const actions = await import('../src/threads/actions');
const { ThreadReadingPost } = await import('../src/threads/thread-page-view');
const originalContentActions = contentActions.ContentActions;
let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
  mock.restore();
});
afterAll(async () => {
  restoreDom();
  await window.happyDOM.close();
});

const original = ownedPosts.posts[0] as ThreadPost;
const deadline = new Date(Date.now() + 86_400_000).toISOString();
const tombstone: ThreadPost = {
  id: original.id,
  threadId: original.threadId,
  route: original.route,
  parentId: original.parentId,
  availability: 'erased',
  removed: true,
  body: null,
  sha256: null,
  restorableUntil: deadline,
};
function currentPage(post: ThreadPost): ThreadReadingPage {
  return {
    thread: { ...owned.thread, title: null, firstPost: post } as ThreadReadingPage['thread'],
    posts: { posts: [post], next: null, reactionsAsOf: null },
    authors: null,
    viewerId: owned.thread.authorId,
    mentions: {},
    subjects: [],
    provenanceSubjects: [],
    verification: { sitekey: '', scriptUrl: '' },
    now: '2026-10-24T03:04:05.000Z',
  };
}

// Mount the actual command lifetime. Keep the delete control, toast and current-page read as observable seams.
async function controls(refresh: () => Promise<ThreadReadingPage | undefined>) {
  await close?.();
  let remove: (() => Promise<void>) | undefined;
  let undo: (() => void) | undefined;
  const changes: ThreadPost[] = [];
  spyOn(contentActions, 'ContentActions').mockImplementation((props) => {
    remove = props.onDelete;
    return createElement(originalContentActions, props);
  });
  spyOn(toasts, 'undoToast').mockImplementation((_message, action) => {
    undo = action;
    return '';
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['session'], { state: 'signed-in', subject: owned.thread.authorId, csrfToken: 'current-reader' });
  function Region() {
    const [post, setPost] = useState(original);
    return createElement(ThreadReadingPost, {
      post,
      authors: null,
      mentions: {},
      now: '2026-10-24T00:00:00.000Z',
      viewerId: owned.thread.authorId,
      personalReady: true,
      signedIn: true,
      onChange: (post) => {
        changes.push(post);
        setPost(post);
      },
      anchorId: `post-${original.id}`,
      target: { kind: 'thread', id: owned.thread.id },
      counts: {},
      value: null,
      returnTo: '/',
      verification: { sitekey: '', scriptUrl: '' },
      onMutation: async () => {},
      onPageRefresh: async () => {
        const page = await refresh();
        const current = page?.posts.posts.find((item) => item.id === original.id);
        if (current) {
          setPost(current);
          changes.push(current);
        }
        return page;
      },
      onOpeningPostChange: () => {},
      replyParents: new Map(),
      replyPending: false,
      onReply: () => {},
      subjects: [],
      currentVote: undefined,
      review: false,
    });
  }
  const route = createRootRoute({ component: Region });
  const router = createRouter({ routeTree: route, history: createMemoryHistory({ initialEntries: ['/'] }) });
  await router.load();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  close = async () => {
    await act(async () => root.unmount());
    client.clear();
    host.remove();
  };
  await act(async () =>
    root.render(createElement(QueryClientProvider, { client }, createElement(RouterProvider, { router }))),
  );
  return {
    changes,
    delete: async () => {
      expect(remove).toBeDefined();
      await act(async () => remove!());
    },
    undo: async () => {
      expect(undo).toBeDefined();
      await act(async () => undo!());
    },
  };
}

function removedMarkup(post: ThreadPost, extra: Partial<ComponentProps<typeof RemovedPost>> = {}) {
  return renderToStaticMarkup(
    createElement(RemovedPost, {
      post,
      authors: null,
      now: '2026-10-24T00:00:00.000Z',
      viewerId: owned.thread.authorId,
      anchorId: `post-${post.id}`,
      itemRef: null,
      menuButton: null,
      onCopyLink: () => {},
      ...extra,
    }),
  );
}

test('Undo uses current native body and deadline, never a stale local snapshot as disclosure permission', async () => {
  for (const outcome of ['withheld', 'erased', 'missing', 'denied', 'source-unavailable'] as const) {
    spyOn(actions, 'erasePost').mockResolvedValue({ ok: true });
    spyOn(actions, 'restorePost').mockResolvedValue({ ok: true });
    let reads = 0;
    let disclosed: ThreadPost | undefined;
    const ui = await controls(async () => {
      reads++;
      if (reads === 1) return currentPage(tombstone);
      if (outcome === 'denied' || outcome === 'source-unavailable') throw new Error(outcome);
      if (outcome === 'missing')
        return { ...currentPage(tombstone), posts: { ...currentPage(tombstone).posts, posts: [] } };
      disclosed =
        outcome === 'erased'
          ? tombstone
          : {
              ...original,
              availability: 'withheld',
              removed: true,
              body: null,
              sha256: null,
            };
      return currentPage(disclosed);
    });
    await ui.delete();
    await ui.undo();
    expect(reads).toBe(2);
    expect(ui.changes).toHaveLength(disclosed ? 2 : 1);
    expect(ui.changes.every((item) => item.body === null && item.sha256 === null)).toBe(true);
    expect(ui.changes[0]?.body).toBeNull();
    expect(ui.changes[0]?.sha256).toBeNull();
    if (disclosed) {
      const html = removedMarkup(disclosed);
      if (original.availability === 'available') {
        for (const text of documentText(original.body).split('\n').filter(Boolean)) expect(html).not.toContain(text);
      }
    }
    mock.restore();
  }
});

test('delete 204 with no native read keeps a byte-free tombstone without manufacturing a deadline', async () => {
  spyOn(Date, 'now').mockReturnValue(Date.parse('2035-01-01T00:00:00Z'));
  spyOn(actions, 'erasePost').mockResolvedValue({ ok: true });
  let reads = 0;
  const ui = await controls(async () => {
    reads++;
    return undefined;
  });
  await ui.delete();
  expect(reads).toBe(1);
  expect(ui.changes[0]).not.toHaveProperty('restorableUntil');
  expect(ui.changes[0]).toMatchObject({ body: null, sha256: null, availability: 'erased' });
  expect(ui.changes[0]).not.toHaveProperty('mediaIds');
  const unknown = removedMarkup(ui.changes[0]!, { deadlineUnknown: true, onRestore: () => {} });
  expect(unknown).toContain(m.thread_post_restore_deadline_unknown());
  expect(unknown).not.toContain('<time');
});

test('Undo cannot restore after the native deadline or from a withheld page', async () => {
  for (const current of [
    { ...tombstone, restorableUntil: new Date(Date.now() - 1).toISOString() },
    { ...original, availability: 'withheld' as const, removed: true as const, body: null, sha256: null },
  ]) {
    spyOn(actions, 'erasePost').mockResolvedValue({ ok: true });
    const restore = spyOn(actions, 'restorePost').mockResolvedValue({ ok: true });
    const ui = await controls(async () => currentPage(current));
    await ui.delete();
    await ui.undo();
    expect(restore).not.toHaveBeenCalled();
    expect(ui.changes).toEqual([current]);
    mock.restore();
  }
});

test('a known restore 204 followed by a failed read retries the read without repeating the write', async () => {
  spyOn(actions, 'erasePost').mockResolvedValue({ ok: true });
  const restore = spyOn(actions, 'restorePost').mockResolvedValue({ ok: true });
  let reads = 0;
  const ui = await controls(async () => {
    if (++reads === 1) return currentPage(tombstone);
    throw new Error('Current source unavailable');
  });
  await ui.delete();
  await ui.undo();
  await ui.undo();
  expect(reads).toBe(3);
  expect(restore).toHaveBeenCalledTimes(1);
  expect(ui.changes.every((post) => post.body === null)).toBe(true);
  const html = removedMarkup(tombstone, {
    restored: true,
    restoreError: m.thread_post_restore_read_failure(),
    onRefresh: () => {},
  });
  expect(html).toContain(m.thread_post_restore_read_failure());
  expect(html).toContain(m.thread_post_refresh());
  expect(html).not.toContain(m.thread_post_deleted());
});

test('an uncertain restore checks current eligibility and reuses its original key', async () => {
  spyOn(actions, 'erasePost').mockResolvedValue({ ok: true });
  const restore = spyOn(actions, 'restorePost')
    .mockResolvedValueOnce({ ok: false, reason: 'unavailable' })
    .mockResolvedValueOnce({ ok: true });
  let reads = 0;
  const ui = await controls(async () => {
    reads++;
    return currentPage(tombstone);
  });
  await ui.delete();
  await ui.undo();
  expect(reads).toBe(2);
  expect(restore).toHaveBeenCalledTimes(1);
  await ui.undo();
  expect(reads).toBe(4);
  expect(restore).toHaveBeenCalledTimes(2);
  expect(restore.mock.calls[1]?.[0].data.idempotencyKey).toBe(restore.mock.calls[0]?.[0].data.idempotencyKey);
  expect(ui.changes.every((post) => post.body === null)).toBe(true);
});

test('only a real optional native review hint produces the ordinary existing-review link', () => {
  for (const problem of [
    {},
    { existingReviewId: owned.thread.id },
    { existingThreadId: 'unknown' },
    { existingThreadId: owned.thread.id },
  ]) {
    const existingReviewId = findExistingReview(problem);
    const html = removedMarkup(tombstone, { restoreError: m.thread_post_restore_conflict(), existingReviewId });
    expect(html.includes(`/threads/${owned.thread.id}`)).toBe(
      'existingThreadId' in problem && problem.existingThreadId === owned.thread.id,
    );
    expect(html).not.toContain('A newer review took this slot');
  }
});
