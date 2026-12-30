import { expect, test, vi } from 'bun:test';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import type { Message } from '../src/messaging/model';
import {
  followMessagingDelivery,
  type MessagingDeliveryChange,
  type MessagingDeliveryPage,
} from '../src/messaging/realtime';
import { activeMessagingHistoryPoint, recoverActiveMessagingHistory } from '../src/messaging/recover-history';
import { refreshMessagingQueries } from '../src/messaging/window';

type Driver = Parameters<typeof followMessagingDelivery>[0];

function message(messageId: string, notify = true) {
  return { kind: 'message' as const, conversationId: 'conversation', messageId, notify };
}

function ready(cursor: string, changes: readonly MessagingDeliveryChange[] = []) {
  const data: MessagingDeliveryPage = { cursor, changes, hasMore: false, reset: false, notificationsEnabled: true };
  return { kind: 'ready' as const, data };
}

test('replays an unapplied Messaging cursor, alerts once for a live message, and stops on denial', async () => {
  vi.useFakeTimers();
  const controller = new AbortController();
  const historical = message('missed-message');
  const live = message('live-message');
  const refused = { kind: 'denied' } as const;
  const replies = [
    ready('head'),
    ready('head'),
    ready('caught-up', [historical]),
    ready('caught-up', [{ ...historical }]),
    ready('live', [{ ...historical }, live, message('own-message', false)]),
    ready('repeat', [{ ...live }]),
    refused,
  ];
  const read = vi.fn<Driver['read']>(async () => replies.shift() ?? refused);
  const failed = Promise.withResolvers<void>();
  let failOnce = true;
  const apply = vi.fn<Driver['apply']>(({ page }) => {
    if (page.cursor === 'caught-up' && failOnce) {
      failOnce = false;
      failed.resolve();
      return false;
    }
    return true;
  });
  const notify = vi.fn<NonNullable<Driver['notify']>>();
  const closed = vi.fn<Driver['closed']>();
  const running = followMessagingDelivery({ signal: controller.signal, read, apply, notify, closed });
  const reads = () => read.mock.calls.map(([input]) => input);

  try {
    await Promise.race([failed.promise, running]);
    await Promise.resolve();
    expect(reads()).toEqual([
      { after: null, wait: false },
      { after: 'head', wait: false },
      { after: 'head', wait: true },
    ]);
    expect(notify).not.toHaveBeenCalled();
    vi.advanceTimersByTime(499);
    expect(read).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(1);
    await running;

    expect(reads().slice(3)).toEqual([
      { after: 'head', wait: false },
      { after: 'caught-up', wait: true },
      { after: 'live', wait: true },
      { after: 'repeat', wait: true },
    ]);
    expect(apply.mock.calls.map(([{ page, refresh }]) => [page.cursor, refresh])).toEqual([
      ['head', true],
      ['caught-up', false],
      ['caught-up', false],
      ['live', false],
      ['repeat', false],
    ]);
    expect(notify.mock.calls).toEqual([[live]]);
    expect(closed.mock.calls).toEqual([['denied']]);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    controller.abort();
    vi.useRealTimers();
    await running.catch(() => {});
  }
});

test('a Messaging change replaces an active read that started before delivery', async () => {
  const cache = new QueryClient();
  const key = ['messaging', 'visit', 'list'] as const;
  const staleRead = Promise.withResolvers<string>();
  const staleStarted = Promise.withResolvers<AbortSignal>();
  const freshRead = Promise.withResolvers<string>();
  const freshStarted = Promise.withResolvers<void>();
  let reads = 0;
  cache.setQueryData(key, 'cached');
  const observer = new QueryObserver(cache, {
    queryKey: key,
    staleTime: Infinity,
    queryFn({ signal }) {
      if (++reads === 1) {
        staleStarted.resolve(signal);
        return staleRead.promise;
      }
      freshStarted.resolve();
      return freshRead.promise;
    },
  });
  const unmount = observer.subscribe(() => {});
  const background = observer.refetch();
  const controller = new AbortController();
  let applying: Promise<boolean> | undefined;
  try {
    const staleSignal = await staleStarted.promise;
    applying = refreshMessagingQueries(cache, { queryKey: key }, controller.signal);
    expect(staleSignal.aborted).toBe(true);
    await freshStarted.promise;
    staleRead.resolve('superseded');
    freshRead.resolve('current');
    expect(await applying).toBe(true);
    expect(cache.getQueryData(key)).toBe('current');
  } finally {
    controller.abort();
    staleRead.resolve('superseded');
    freshRead.resolve('current');
    await Promise.allSettled([background, applying]);
    unmount();
    cache.clear();
  }
});

test('reconnect has a fixed backward budget and leaves a reader of older history at their position', async () => {
  const prefix = ['messaging', 'visit', 'history'];
  const key = [...prefix, 'conversation', 'membership', 2];
  const cache = new QueryClient();
  const signal = new AbortController().signal;
  const page = (index: number) => ({
    kind: 'ready' as const,
    data: {
      items: [{ id: String(index), senderAccountId: null, body: null, createdAt: null }],
      next: String(index - 1),
    },
  });
  const window = (cursor: string | null) => ({ pages: [{ cursor, result: page(100) }], pageParams: [cursor] });
  cache.setQueryData(key, window(null));
  const observer = new QueryObserver(cache, { queryKey: key, staleTime: Infinity });
  const unmount = observer.subscribe(() => {});
  const forward = vi.fn(async () => ({ ...page(101), data: { ...page(101).data, next: null } }));
  const backward = vi.fn<Parameters<typeof recoverActiveMessagingHistory>[4]>(async (_, cursor) =>
    page(cursor === null ? 101 : Number(cursor)),
  );
  const recover = () =>
    recoverActiveMessagingHistory(cache, prefix, () => true, forward, backward, signal, {
      conversationId: 'conversation',
      membershipId: 'membership',
      messageId: '100',
      pages: 100,
    });
  try {
    await recover();
    expect(backward.mock.calls.map((call) => call[1])).toEqual([null, '100', '99', '98']);
    expect(cache.getQueryData<ReturnType<typeof window>>(key)?.pages.at(-1)?.result.data.next).toBe('97');
    cache.setQueryData(key, window('older'));
    expect(activeMessagingHistoryPoint(cache, prefix)).toBeUndefined();
    expect((await recover()).size).toBe(0);
    expect(forward).toHaveBeenCalledTimes(1);
    expect(backward).toHaveBeenCalledTimes(4);
  } finally {
    unmount();
    cache.clear();
  }
});

test('recovers the full history window when a backward refresh races forward catch-up', async () => {
  function messages(first: number, last: number): Message[] {
    return Array.from({ length: last - first + 1 }, (_, index) => ({
      id: String(first + index),
      senderAccountId: null,
      body: null,
      createdAt: null,
    }));
  }
  const history = (items: Message[], next: string | null) => ({ kind: 'ready' as const, data: { items, next } });
  const prefix = ['messaging', 'visit', 'history'] as const;
  const key = [...prefix, 'conversation', 'membership'];
  const original = {
    pages: [
      { cursor: null, result: history(messages(51, 100).reverse(), '51') },
      { cursor: '51', result: history(messages(1, 50).reverse(), '1') },
    ],
    pageParams: [null, '51'],
  };
  const backwards = [
    history(messages(111, 160).reverse(), '111'),
    history(messages(61, 110).reverse(), '61'),
    history(messages(11, 60).reverse(), '11'),
    history(messages(-39, 10).reverse(), '-39'),
  ] as const;
  const cache = new QueryClient();
  cache.setQueryData(key, original);
  const mounted = new QueryObserver(cache, { queryKey: key, staleTime: Infinity });
  const unmount = mounted.subscribe(() => {});
  const applied = activeMessagingHistoryPoint(cache, prefix);
  // A focus refresh can complete even before the driver gets its first replay page.
  cache.setQueryData<typeof original>(key, {
    pages: [
      { cursor: null, result: history(messages(81, 130).reverse(), '81') },
      { cursor: '81', result: history(messages(31, 80).reverse(), '31') },
    ],
    pageParams: [null, '81'],
  });
  const signal = new AbortController().signal;
  const readAfter = vi
    .fn<Parameters<typeof recoverActiveMessagingHistory>[3]>()
    .mockImplementationOnce(async () => {
      // The ordinary backward refresh completes before the first forward page returns.
      cache.setQueryData<typeof original>(key, {
        pages: [
          { cursor: null, result: backwards[0] },
          { cursor: '111', result: backwards[1] },
        ],
        pageParams: [null, '111'],
      });
      return history(messages(101, 150), '150');
    })
    .mockResolvedValueOnce(history(messages(151, 160), null));
  const byBefore = new Map([
    [null, backwards[0]],
    ['111', backwards[1]],
    ['61', backwards[2]],
    ['11', backwards[3]],
  ]);
  const readBefore = vi.fn<Parameters<typeof recoverActiveMessagingHistory>[4]>(async (_, before) => {
    const page = byBefore.get(before);
    if (!page) throw new Error(`Unexpected backward cursor: ${before}`);
    return page;
  });

  try {
    await recoverActiveMessagingHistory(
      cache,
      prefix,
      (conversation) => conversation === 'conversation',
      readAfter,
      readBefore,
      signal,
      applied,
    );

    const recovered = cache.getQueryData<typeof original>(key);
    expect(readAfter.mock.calls).toEqual([
      ['conversation', '100', signal],
      ['conversation', '150', signal],
    ]);
    expect(readBefore.mock.calls.at(-1)?.[1]).toBe('11');
    expect(recovered?.pages.at(-1)?.result.data.next).toBe('-39');
    expect(recovered?.pages.flatMap(({ result }) => result.data.items.map(({ id }) => id))).toEqual(
      messages(-39, 160)
        .reverse()
        .map(({ id }) => id),
    );
  } finally {
    unmount();
    cache.clear();
  }
});

test('a Presence hint skips waiting only, retaining the applied cursor through a dropped connection', async () => {
  const controller = new AbortController();
  const reads: Parameters<Driver['read']>[0][] = [];
  const replies = [ready('first'), ready('second'), ready('third', [message('new')])];
  let connected = true;
  await followMessagingDelivery({
    signal: controller.signal,
    waitForMessage: async () => {
      const wake = connected;
      connected = false;
      return wake;
    },
    read: async (input) => {
      reads.push(input);
      return replies.shift() ?? { kind: 'denied' };
    },
    apply: () => true,
    closed: () => controller.abort(),
  });
  expect(reads).toEqual([
    { after: null, wait: false },
    { after: 'first', wait: false },
    { after: 'second', wait: false },
    { after: 'third', wait: true },
  ]);
});
