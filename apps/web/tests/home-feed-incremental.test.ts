import { expect, test } from 'bun:test';
import { createHomeFeedWindow, type FeedInput, type HomeFeedResult } from '../src/features/pages/home-feed-read';
import { homeFeedStoryPage } from '../src/kernel/fake/home-feed-stories';

const fixture = homeFeedStoryPage('en', false);
const sample = fixture.feedItems[0]!;
function page(ids: string[], next: string | null): HomeFeedResult {
  return { state: 'ready', page: { ...fixture, feedItems: ids.map((id) => ({ ...sample, id })), next } };
}
function ordered(window: ReturnType<typeof createHomeFeedWindow>) {
  return window.snapshot().pages.flatMap((visit) => [...visit.itemIds]);
}

test('append and refresh retain native windows, preserve order, and ignore duplicate occurrences', async () => {
  const calls: FeedInput[] = [];
  const responses = [
    page(['one', 'two', 'three'], 'older'),
    page(['four', 'two', 'one'], 'new-head-frontier'),
    page(['four', 'two'], null),
    page(['three', 'five'], null),
  ];
  const feed = createHomeFeedWindow(page(['one', 'two'], 'next'), async (input) => {
    calls.push(input);
    return responses.shift()!;
  });
  const first = feed.append('next');
  expect(feed.append('next')).toBe(first);
  expect(ordered(feed)).toEqual(['one', 'two']);
  await first;
  expect(ordered(feed)).toEqual(['one', 'two', 'three']);
  await feed.refresh();
  expect(ordered(feed)).toEqual(['four', 'one', 'two', 'three']);
  expect(feed.snapshot().next).toBe('older');
  expect(feed.snapshot().refreshed).toBe('added');
  await feed.refresh();
  expect(feed.snapshot().refreshed).toBe('empty');
  await feed.append('older');
  expect(ordered(feed)).toEqual(['four', 'one', 'two', 'three', 'five']);
  expect(feed.snapshot().next).toBeNull();
  expect(calls).toEqual([
    { stream: 'home', cursor: 'next' },
    { stream: 'home' },
    { stream: 'home' },
    { stream: 'home', cursor: 'older' },
  ]);
});

test('failed pages retry their frontier, sparse pages pause automatic loading and repeated cursors terminate', async () => {
  const responses: HomeFeedResult[] = [
    { state: 'deadline', code: 'deadline_exceeded' },
    page([], 'sparse'),
    page(['two'], 'sparse'),
  ];
  const calls: FeedInput[] = [];
  const feed = createHomeFeedWindow(page(['one'], 'next'), async (input) => {
    calls.push(input);
    return responses.shift()!;
  });
  await feed.append('next');
  expect(ordered(feed)).toEqual(['one']);
  expect(feed.snapshot().problem?.failure.state).toBe('deadline');
  await feed.retry();
  expect(feed.snapshot().autoNext).toBe(false);
  expect(feed.snapshot().next).toBe('sparse');
  await feed.append('sparse');
  expect(feed.snapshot().next).toBeNull();
  expect(ordered(feed)).toEqual(['one', 'two']);
  expect(calls.map((input) => input.cursor)).toEqual(['next', 'next', 'sparse']);
});

test('switching the selection aborts the active read and prevents late private windows from appearing', async () => {
  let signal: AbortSignal | undefined;
  let release!: (result: HomeFeedResult) => void;
  const pending = new Promise<HomeFeedResult>((resolve) => {
    release = resolve;
  });
  const feed = createHomeFeedWindow(page(['one'], 'next'), (input, readSignal) => {
    if (input.stream === 'following') return Promise.resolve(page(['following'], null));
    signal = readSignal;
    return pending;
  });
  const old = feed.append('next');
  feed.retire(undefined, { stream: 'following' });
  expect(signal?.aborted).toBe(true);
  expect(ordered(feed)).toEqual([]);
  await feed.load({ stream: 'following' });
  release(page(['late'], null));
  await old;
  expect(ordered(feed)).toEqual(['following']);
});
