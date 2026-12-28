import { expect, mock, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { createHomeFeedWindow } from '../src/features/feed/home-feed-window';
import type { FeedInput, HomeFeedResult } from '../src/features/pages/home-feed-read';
import { threadCommentsHref } from '../src/threads/thread-href';
import { homeFeedDestination } from '../src/features/feed/home-feed-destination';
import { homeFeedItemPresentation } from '../src/features/feed/home-feed-item';
import { homeFeedStoryPage } from '../src/kernel/fake/home-feed-stories';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { HomeFeedActions } = await import('../src/features/feed/home-feed-actions');

function card(activity: unknown) {
  const item = homeFeedStoryPage('en', true, 'mixed').feedItems.find((candidate) => candidate.key.owner === 'content')!;
  if (activity === undefined) Reflect.deleteProperty(item.summary, 'conversationActivity');
  else Object.assign(item.summary, { conversationActivity: activity });
  const presentation = homeFeedItemPresentation(item, 'en');
  const metadata = renderToStaticMarkup(<>{presentation.metadata}</>);
  return {
    html: metadata,
    actions: renderToStaticMarkup(<HomeFeedActions item={item} locale="en" signedIn={false} />),
    href: homeFeedDestination(item, 'en'),
  };
}

test('Home keeps zero and lower bounds distinct from undisclosed activity on the reply link', () => {
  const zero = card({ state: 'current', cohort: 'public', count: { kind: 'exact', value: 0 }, lastActivityAt: null });
  expect(zero.actions).toContain('aria-label="Replies: 0"');
  expect(zero.actions).toContain(`href="${threadCommentsHref(zero.href!)}"`);
  expect(zero.html).not.toContain('<time');
  expect(zero.href).toContain('/threads/');

  const lowerBound = card({
    state: 'current',
    cohort: 'public',
    count: { kind: 'lower-bound', value: 10_000 },
    lastActivityAt: '2026-11-04T00:00:00.000Z',
  });
  expect(lowerBound.html).not.toContain('10,000+');
  expect(lowerBound.actions).toContain('aria-label="Replies: 10K+ (At least 10,000 replies)"');
  expect(lowerBound.actions).toContain('10K+');
  expect(lowerBound.html).not.toContain('<time dateTime="2026-11-04T00:00:00.000Z"');

  for (const missing of [undefined, { state: 'withheld' }]) {
    const unknown = card(missing);
    expect(unknown.actions).toContain(`href="${threadCommentsHref(unknown.href!)}"`);
    expect(unknown.actions).not.toContain('aria-label="Replies: 0"');
    expect(unknown.html).not.toContain('role="status"');
  }
});

test('Home retries the exact failed frontier and retires late activity after selection replacement', async () => {
  const calls: FeedInput[] = [];
  const initial: HomeFeedResult = { state: 'loading', code: 'loading' };
  const cursor = 'native:/+?=&版';
  const page = homeFeedStoryPage('en', true, 'mixed');
  const selected = page.feedItems.find((candidate) => candidate.key.owner === 'content')!;
  Object.assign(selected.summary, {
    conversationActivity: {
      state: 'current',
      cohort: 'public',
      count: { kind: 'exact', value: 7 },
      lastActivityAt: '2026-11-04T00:00:00.000Z',
    },
  });
  const ready: HomeFeedResult = { state: 'ready', page };
  const retry = createHomeFeedWindow(initial, async (input) => {
    calls.push(input);
    return calls.length === 1 ? { state: 'unavailable', code: 'dependency_unavailable' } : ready;
  });
  await retry.load({ stream: 'home', cursor });
  expect(retry.snapshot().input).toEqual({ stream: 'home', cursor });
  await retry.load(retry.snapshot().input);
  expect(calls).toEqual([
    { stream: 'home', cursor },
    { stream: 'home', cursor },
  ]);

  let resolve!: (result: HomeFeedResult) => void;
  const window = createHomeFeedWindow(ready, () => new Promise((done) => (resolve = done)));
  const pending = window.load({ stream: 'home', cursor });
  window.retire({ state: 'loading', code: 'loading' }, { stream: 'home', kind: 'schema:Book' });
  expect(window.snapshot()).toMatchObject({
    result: { state: 'loading' },
    input: { stream: 'home', kind: 'schema:Book' },
  });
  resolve(ready);
  await pending;
  expect(window.snapshot()).toMatchObject({
    result: { state: 'loading' },
    input: { stream: 'home', kind: 'schema:Book' },
  });
  expect(JSON.stringify(window.snapshot())).not.toContain('conversationActivity');
});
