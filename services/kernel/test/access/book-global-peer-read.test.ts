import { expect, mock, test } from 'bun:test';
import { deadlineClient } from '../../src/access/deadline.ts';
import { checkBookGlobalRead, withBookGlobalPeerRead } from '../../src/access/global-read-preparation.ts';
import type { AuthoritativeTime } from '../../src/command/command.ts';
import type { AccessClient } from '../../src/request/access.ts';

test('Book peers share a native cut only on the FINAL client and compare their own deadlines', async () => {
  const client = {} as AccessClient;
  const otherClient = {} as AccessClient;
  const time = {} as AuthoritativeTime;
  const otherTime = {} as AuthoritativeTime;
  const deadline = (at: number) => new Date(at).toISOString();
  const check = mock(async () => ({ active: true, live: true }));
  const observe = mock(async (_client: AccessClient) => ({ active: true, atMs: 50 }));
  const reader = { check, observe };
  let bound!: AccessClient;

  await withBookGlobalPeerRead(client, time, async () => {
    bound = deadlineClient(client, Date.now() + 30_000);
    expect(await checkBookGlobalRead(reader, bound, deadline(50), time)).toEqual({ active: true, live: false });
    expect(await checkBookGlobalRead(reader, bound, deadline(51), time)).toEqual({ active: true, live: true });
    await checkBookGlobalRead(reader, bound, deadline(50), otherTime);
    await checkBookGlobalRead(reader, otherClient, deadline(50), time);
    expect(observe).toHaveBeenCalledTimes(1);
    expect(observe).toHaveBeenCalledWith(client);
    expect(check).toHaveBeenCalledTimes(2);
  });

  await checkBookGlobalRead(reader, bound, deadline(50), time);
  expect(check).toHaveBeenCalledTimes(3);
  observe.mockResolvedValue({ active: false, atMs: 51 });
  await withBookGlobalPeerRead(client, time, async () => {
    expect(await checkBookGlobalRead(reader, client, deadline(52), time)).toEqual({ active: false, live: true });
  });
  expect(observe).toHaveBeenCalledTimes(2);
});
