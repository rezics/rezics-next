import { expect, mock, spyOn, test } from 'bun:test';
import { createMessagingDeliveryPoll, type MessagingDeliveryPage } from '../../src/messaging/delivery-poll.ts';

const empty: MessagingDeliveryPage = { cursor: 'cursor-40', changes: [], hasMore: false };
const delivered: MessagingDeliveryPage = {
  cursor: 'cursor-41',
  changes: [{ kind: 'message', conversationId: 'conversation', messageId: 'message', notify: true }],
  hasMore: false,
};

function request(accountId = 'alice', signal = new AbortController().signal) {
  return { accountId, after: empty.cursor, wait: true, deadline: Date.now() + 3_000, signal };
}

test.each([
  ['initial sync', { after: undefined }, empty],
  ['non-waiting request', { wait: false }, empty],
  ['page with changes', {}, delivered],
  ['page with continuation', {}, { ...empty, hasMore: true }],
  ['cursor reset', {}, { ...empty, reset: true }],
] as const)('returns only the first read for %s', async (_case, options, page) => {
  const { poll } = createMessagingDeliveryPoll({ idleWaitMs: 5 });
  const read = mock(async () => page);
  const { after, ...input } = { ...request(), ...options };

  expect(await poll({ ...input, ...(after === undefined ? {} : { after }), read })).toEqual(page);
  expect(read).toHaveBeenCalledTimes(1);
});

test('two devices resume independently from the same cursor', async () => {
  const { poll } = createMessagingDeliveryPoll({ idleWaitMs: 5 });
  const phone = mock(async () => delivered).mockResolvedValueOnce(empty);
  const desktop = mock(async () => delivered).mockResolvedValueOnce(empty);

  expect(await Promise.all([poll({ ...request(), read: phone }), poll({ ...request(), read: desktop })])).toEqual([
    delivered,
    delivered,
  ]);
  expect(phone).toHaveBeenCalledTimes(2);
  expect(desktop).toHaveBeenCalledTimes(2);
});

test('an empty second read finishes the poll', async () => {
  const { poll } = createMessagingDeliveryPoll({ idleWaitMs: 5 });
  const read = mock(async () => empty);

  expect(await poll({ ...request(), read })).toEqual(empty);
  expect(read).toHaveBeenCalledTimes(2);
});

test('a commit during the first read wakes only the recipient and their admitted devices', async () => {
  const { poll, wake } = createMessagingDeliveryPoll({ idleWaitMs: 1_000 });
  const device = new AbortController();
  const snapshot = Promise.withResolvers<MessagingDeliveryPage>();
  const reads = Array.from({ length: 4 }, (_, index) =>
    mock(async () => delivered).mockReturnValueOnce(index === 0 ? snapshot.promise : Promise.resolve(empty)),
  );
  const outsiderRead = mock(async () => empty);
  const excessRead = mock(async () => empty);
  const pending = reads.map((read) => poll({ ...request('alice', device.signal), read }));
  const outsider = poll({ ...request('bob', device.signal), read: outsiderRead });
  const settlement = Promise.allSettled([...pending, outsider]);
  try {
    expect(await poll({ ...request(), read: excessRead })).toEqual(empty);
    wake(['alice']);
    snapshot.resolve(empty);
    await Bun.sleep(0);
    for (const read of reads) expect(read).toHaveBeenCalledTimes(2);
    expect(outsiderRead).toHaveBeenCalledTimes(1);
    expect(excessRead).toHaveBeenCalledTimes(1);
    expect(await Promise.all(pending)).toEqual(reads.map(() => delivered));
  } finally {
    snapshot.resolve(empty);
    device.abort();
    await settlement;
  }
});

test('a fresh read refusal after a wake is returned to the caller', async () => {
  const { poll, wake } = createMessagingDeliveryPoll({ idleWaitMs: 1_000 });
  const denied = new Error('Access revoked');
  const read = mock(async () => empty)
    .mockResolvedValueOnce(empty)
    .mockRejectedValueOnce(denied);

  const refused = poll({ ...request(), read });
  wake(['alice']);
  await expect(refused).rejects.toBe(denied);
  expect(read).toHaveBeenCalledTimes(2);
});

test.each([
  ['per-account', { maxWaiting: 2, maxWaitingPerAccount: 1 }, 'alice'],
  ['global', { maxWaiting: 1, maxWaitingPerAccount: 2 }, 'bob'],
] as const)('returns the first read when the %s idle capacity is full', async (_limit, options, accountId) => {
  const { poll } = createMessagingDeliveryPoll({ ...options, idleWaitMs: 1_000 });
  const first = new AbortController();
  const reason = new Error('Device disconnected');
  const firstRead = mock(async () => empty);
  const waiting = poll({ ...request('alice', first.signal), read: firstRead }).catch((error: unknown) => error);

  try {
    // Allow the first fresh read to complete and occupy the idle slot.
    await Bun.sleep(0);
    const nextRead = mock(async () => empty);
    expect(await poll({ ...request(accountId), read: nextRead })).toEqual(empty);
    expect(nextRead).toHaveBeenCalledTimes(1);
  } finally {
    first.abort(reason);
  }

  expect(await waiting).toBe(reason);
  expect(firstRead).toHaveBeenCalledTimes(1);
});

test('canceling an idle request frees its slots and preserves the abort reason', async () => {
  const { poll } = createMessagingDeliveryPoll({ idleWaitMs: 100, maxWaiting: 1, maxWaitingPerAccount: 1 });
  const device = new AbortController();
  const read = mock(async () => empty);
  const waiting = poll({ ...request('alice', device.signal), read });
  const reason = new Error('Device disconnected');
  await Bun.sleep(0);
  device.abort(reason);
  await expect(waiting).rejects.toBe(reason);
  expect(read).toHaveBeenCalledTimes(1);

  const resumedRead = mock(async () => delivered).mockResolvedValueOnce(empty);
  expect(await poll({ ...request(), read: resumedRead })).toEqual(delivered);
  expect(resumedRead).toHaveBeenCalledTimes(2);
});

test('canceling during a fresh read discards its result', async () => {
  const { poll } = createMessagingDeliveryPoll();
  const device = new AbortController();
  const result = Promise.withResolvers<MessagingDeliveryPage>();
  const read = mock(() => result.promise);
  const reason = new Error('Device disconnected');
  const canceled = poll({ ...request('alice', device.signal), read });

  device.abort(reason);
  result.resolve(delivered);
  await expect(canceled).rejects.toBe(reason);
  expect(read).toHaveBeenCalledTimes(1);
});

test('an idle slot becomes available while the previous second read is in flight', async () => {
  const { poll } = createMessagingDeliveryPoll({ idleWaitMs: 5, maxWaiting: 1, maxWaitingPerAccount: 1 });
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<MessagingDeliveryPage>();
  const read = mock(() => {
    started.resolve();
    return release.promise;
  }).mockResolvedValueOnce(empty);
  const initial = poll({ ...request(), read });
  const second = mock(async () => delivered).mockResolvedValueOnce(empty);

  try {
    await started.promise;
    expect(await poll({ ...request(), read: second })).toEqual(delivered);
    expect(second).toHaveBeenCalledTimes(2);
  } finally {
    release.resolve(delivered);
    await initial;
  }
  expect(read).toHaveBeenCalledTimes(2);
});

test('preserves the request deadline when the remaining time is below the read budget', async () => {
  const { poll } = createMessagingDeliveryPoll({ idleWaitMs: 1_000, minimumReadBudgetMs: 150 });
  const read = mock(async () => empty);

  expect(await poll({ ...request(), deadline: Date.now() + 75, read })).toEqual(empty);
  expect(read).toHaveBeenCalledTimes(1);
});

test('skips the second read when timer delay consumes the remaining read budget', async () => {
  const { poll } = createMessagingDeliveryPoll({ idleWaitMs: 5, minimumReadBudgetMs: 150 });
  const read = mock(async () => empty);
  const input = { ...request(), deadline: 31_000, read };
  const clock = spyOn(Date, 'now').mockReturnValueOnce(30_000).mockReturnValue(30_900);

  try {
    expect(await poll(input)).toEqual(empty);
    expect(read).toHaveBeenCalledTimes(1);
  } finally {
    clock.mockRestore();
  }
});
