import { afterAll, afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import { dirname } from 'node:path';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { FeedItem, FeedPage } from '../src/features/pages/home-feed-read';
import { homeFeedStoryPage } from '../src/kernel/fake/home-feed-stories';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/' });
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  Element: window.Element,
  Node: window.Node,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

type Request = { data: Record<string, unknown>; headers: Record<string, string> };
const writes: Request[] = [];
const reads: Request[] = [];
const changeReaction = async (request: Request) => {
  writes.push(request);
  return { ok: true };
};
const readReaction = async (request: Request) => {
  reads.push(request);
  throw new Error('Unexpected point read for Home Subject votes');
};

mock.module('@tanstack/react-start', () => import('../.storybook/react-start'));
mock.module('@tanstack/react-start/server', () => import('../.storybook/react-start'));
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('../src/threads/reactions', () => ({ changeReaction, readReaction }));

const { createRoot } = await import('react-dom/client');
const { HomeFeed } = await import('../src/features/pages/home-feed');
const nativeFetch = spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected native request'));
const original = homeFeedStoryPage().feedItems.find((item) => item.destination.kind === 'subject')!;
const subjectId = original.destination.kind === 'subject' ? original.destination.id : '';
const watermark = { epoch: 1, position: '2' };

function mountedProjection(kind: string | null, counts: Record<string, number> = { like: 3, love: 2, insightful: 1 }) {
  return {
    target: { targetKind: 'subject', targetId: subjectId },
    counts: { state: 'available', values: counts, asOf: watermark },
    viewer: { state: 'available', kind },
    action: 'allowed',
  };
}

function item(projection: unknown, id = subjectId): FeedItem {
  const destination = original.destination;
  const summary = { ...original.summary, id, creativeWork: false, subjectReactions: projection };
  return {
    ...original,
    id: `semantic:${id}`,
    key: { ...original.key, id },
    summary,
    destination: destination.kind === 'subject' ? { ...destination, id } : destination,
  } as FeedItem;
}

function page(row: FeedItem): FeedPage {
  const source = homeFeedStoryPage();
  return {
    ...source,
    feedItems: [row],
    next: null,
    sources: { discovery: 'ready', following: 'not_requested', continue: 'not_requested' },
  } as FeedPage;
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const host = window.document.createElement('div');
window.document.body.append(host);
let root: ReturnType<typeof createRoot>;
let client: QueryClient;
async function paint(row: FeedItem, signedIn = true, onRetry?: () => void) {
  const result = { state: 'ready' as const, page: page(row) };
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <HomeFeed result={result} locale="en" signedIn={signedIn} onRetry={onRetry} />
      </QueryClientProvider>,
    );
    await tick();
  });
}
beforeEach(() => {
  writes.length = 0;
  reads.length = 0;
  client = new QueryClient();
  client.setQueryData(['session'], { state: 'signed-in', subject: 'reader-one', csrfToken: 'csrf-one' });
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  host.replaceChildren();
});

afterAll(async () => {
  nativeFetch.mockRestore();
  mock.restore();
  await window.happyDOM.close();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('Home sends the exact Subject vote, including its first vote without totals', async () => {
  const projection = { ...mountedProjection(null), counts: { state: 'unavailable' } };
  await paint(item(projection));
  const vote = host.querySelector<HTMLButtonElement>('[data-slot="vote-control"] button')!;
  expect(vote.disabled).toBe(false);
  expect(host.querySelector('output')?.textContent).toBe('—');
  expect(host.querySelector('[data-slot="feed-share-button"]')).toBeNull();
  expect(writes).toHaveLength(0);
  await act(async () => {
    vote.click();
    await tick();
  });
  expect(writes.map(({ data }) => data)).toEqual([
    expect.objectContaining({ target: 'subject', id: subjectId, kind: 'upvote', expectedReader: 'reader-one' }),
  ]);
  expect(reads).toHaveLength(0);
});

test('Subject votes show the signed score, clear the selected vote and link guests to sign in', async () => {
  await paint(item(mountedProjection('downvote', { upvote: 8, downvote: 3, love: 10 })));
  expect(host.querySelector('output')?.textContent).toBe('5');
  const selected = host.querySelector<HTMLButtonElement>('[data-slot="vote-control"] [aria-pressed="true"]')!;
  await act(async () => {
    selected.click();
    await tick();
  });
  expect(writes[0]?.data.kind).toBeNull();
  await act(async () => {
    client.setQueryData(['session'], { state: 'signed-out', subject: null, csrfToken: null });
  });
  await paint(item({ ...mountedProjection(null), viewer: undefined, action: 'sign_in' }), false);
  expect(host.querySelectorAll('[data-slot="vote-control"] a[href*="/auth/sign-in"]')).toHaveLength(2);
});

for (const [scenario, projection] of [
  ['another target', { ...mountedProjection('upvote'), target: { targetKind: 'subject', targetId: 'another' } }],
  ['missing viewer', { ...mountedProjection('downvote'), viewer: { state: 'unavailable' } }],
  ['denied grant', { ...mountedProjection(null), action: 'denied' }],
] as const) {
  test(`Home prevents Subject votes with ${scenario}`, async () => {
    await paint(item(projection));
    const control = host.querySelector('[data-slot="vote-control"]');
    if (scenario === 'another target') expect(control).toBeNull();
    else expect(control?.querySelectorAll('button:disabled')).toHaveLength(2);
    expect(writes).toHaveLength(0);
    expect(reads).toHaveLength(0);
    expect(nativeFetch).not.toHaveBeenCalled();
  });
}
