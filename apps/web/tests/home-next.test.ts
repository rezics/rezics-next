import { expect, test } from 'bun:test';
import { createHomeFeedWindow, type FeedInput, type HomeFeedResult } from '../src/features/pages/home-feed-read';

const initial: HomeFeedResult = { state: 'loading', code: 'loading' };
test('same-selection load is one request; retiring a viewer discards late private pages', async () => {
  const calls: FeedInput[] = [];
  let resolve!: (page: HomeFeedResult) => void;
  let signal!: AbortSignal;
  const window = createHomeFeedWindow(initial, async (input, current) => {
    calls.push(input);
    signal = current;
    return new Promise((done) => {
      resolve = done;
    });
  });
  const selection: FeedInput = {
    stream: 'home',
    kind: 'schema:Book',
    realmId: 'realm',
    ratingQuestionId: 'question',
    cursor: 'native-next',
  };
  const next = window.load(selection);
  const duplicate = window.load({ ...selection });
  expect(duplicate).toBe(next);
  expect(calls).toEqual([selection]);
  window.clear();
  expect(signal.aborted).toBe(true);
  resolve({
    state: 'ready',
    page: {
      feedItems: [],
      next: 'private-next',
      asOf: '2026-11-03T00:00:00Z',
      sources: { discovery: 'ready', following: 'ready', continue: 'ready' },
    },
  });
  await next;
  expect(window.snapshot()).toEqual({ result: initial, busy: false, input: { stream: 'home' } });
});

test('coalesced history restore waits for the selected sparse page and replaces it without broadening any dimension', async () => {
  const sparse: HomeFeedResult = {
    state: 'ready',
    page: {
      feedItems: [],
      next: 'native-next',
      asOf: '2026-11-03T00:00:00Z',
      sources: { discovery: 'ready', following: 'ready', continue: 'ready' },
    },
  };
  const selection: FeedInput = { stream: 'home', kind: 'schema:Book', realmId: 'realm', ratingQuestionId: 'question' };
  const calls: FeedInput[] = [];
  let finish!: (page: HomeFeedResult) => void;
  const window = createHomeFeedWindow(initial, async (input) => {
    calls.push(input);
    return input.cursor
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : sparse;
  });
  await window.load(selection);
  const request = { ...selection, cursor: 'native-next' };
  const next = window.load(request);
  const duplicate = window.load({ ...request });
  expect(duplicate).toBe(next);
  expect(window.snapshot()).toEqual({ result: sparse, busy: true, input: request, applied: selection });
  finish({ state: 'unavailable', code: 'dependency_unavailable' });
  await duplicate;
  expect(window.snapshot()).toEqual({
    result: sparse,
    busy: false,
    input: request,
    applied: selection,
    refreshFailure: { state: 'unavailable', code: 'dependency_unavailable' },
  });
  const retry = window.load(window.snapshot().input);
  const final = { ...sparse, page: { ...sparse.page, next: null } };
  finish(final);
  await retry;
  expect(calls).toEqual([selection, request, request]);
  expect(window.snapshot()).toEqual({ result: final, busy: false, input: request });
  const refresh = window.load(request);
  finish({ state: 'denied', code: 'forbidden' });
  await refresh;
  expect(window.snapshot().result).toEqual({ state: 'denied', code: 'forbidden' });
});

test('Home joins a pending continuation, leaves the window usable through failure and retires a late retry', async () => {
  const first = {
    state: 'ready',
    page: {
      feedItems: [],
      next: 'native-next',
      asOf: '2026-11-03T00:00:00Z',
      sources: { discovery: 'ready', following: 'ready', continue: 'ready' },
    },
  } satisfies HomeFeedResult;
  const failure = Promise.withResolvers<HomeFeedResult>();
  const late = Promise.withResolvers<HomeFeedResult>();
  const signals: AbortSignal[] = [];
  const stream = createHomeFeedWindow(first, async (input, signal) => {
    expect(input).toEqual({ stream: 'home', cursor: 'native-next' });
    signals.push(signal);
    return signals.length === 1 ? failure.promise : late.promise;
  });
  const loading = stream.append('native-next');
  expect(stream.append('native-next')).toBe(loading);
  expect(stream.snapshot().busy).toBe(false);
  failure.resolve({ state: 'deadline', code: 'deadline_exceeded' });
  await loading;
  expect(stream.snapshot().result).toBe(first);
  expect(stream.snapshot().appendFailure?.state).toBe('deadline');
  await stream.append('native-next', () => true);
  expect(signals).toHaveLength(1);
  const retry = stream.append('native-next');
  stream.retire(undefined, { stream: 'following' });
  expect(signals[1]!.aborted).toBe(true);
  late.resolve(first);
  await retry;
  expect(stream.snapshot()).toEqual({ input: { stream: 'following' }, result: initial, busy: false });
});
