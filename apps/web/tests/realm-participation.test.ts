import { expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { refreshRealmMembership, type RealmViewer } from '../src/community/realm-membership-queries';
import * as start from '../.storybook/react-start';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);

const { loadRealmMembership, requestRealmMembership } = await import('../src/community/realm-page-model');
const realmId = '0192f3a0-6c1e-7b2a-9d4e-000000000201';
const idempotencyKey = '123e4567-e89b-42d3-a456-426614174000';
const authorization = 'Bearer current-member';
const auth = { headers: { authorization } };
const request = () => new Request('https://site.example.test/action', { method: 'POST', ...auth });
const pause = async () => {};
test('accepted membership commands reconcile through bounded reads without writing a follow', async () => {
  let state: 'none' | 'member' = 'none';
  let participation = 204;
  let membershipStatus = 200;
  let commandStatus = 202;
  let commands = 0;
  let reads = 0;
  const client = createKernelClient('https://kernel.example.test', {
    fetch: async (input, init) => {
      const next = new Request(input, init);
      expect(next.headers.get('authorization')).toBe(authorization);
      const path = new URL(next.url).pathname;
      if (path.endsWith('/membership')) {
        commands++;
        if (next.method === 'POST') expect(next.headers.get('idempotency-key')).toBe(JSON.stringify(idempotencyKey));
        return commandStatus === 202
          ? Response.json({ workflowId: 'native-membership-workflow' }, { status: 202 })
          : Response.json({ code: 'forbidden', detail: 'Native leave denied' }, { status: commandStatus });
      }
      expect(next.method).toBe('GET');
      reads++;
      if (path.endsWith('/members/me')) return Response.json({ state, since: null }, { status: membershipStatus });
      expect(path).toBe(`/v1/realms/${realmId}/participation`);
      return new Response(null, { status: participation });
    },
  });
  const change = (action: 'join' | 'leave') =>
    requestRealmMembership(client, request(), {}, { realmId, action, idempotencyKey });
  const read = () => loadRealmMembership(client, realmId, auth);
  expect(await change('join')).toEqual({ outcome: 'accepted', workflowId: 'native-membership-workflow' });
  expect(await refreshRealmMembership(read, 'member', { pause })).toEqual({ kind: 'pending' });
  expect(reads).toBe(8);
  state = 'member';
  const joined = await refreshRealmMembership(read, 'member', { pause });
  expect(joined.kind).toBe('settled');
  if (joined.kind === 'settled') expect(joined.viewer.state).toBe('member');
  expect(commands).toBe(1); // Manual refresh never resends the accepted command.
  expect((await change('leave')).outcome).toBe('accepted');
  let observations = 0;
  const left = await refreshRealmMembership(
    async () => {
      if (++observations === 2) state = 'none';
      return read();
    },
    'none',
    { pause },
  );
  expect(left.kind).toBe('settled');
  if (left.kind === 'settled') expect(left.viewer.state).toBe('none');
  state = 'member';
  participation = 403;
  const denied = await refreshRealmMembership(read, 'member', { pause });
  expect(denied.kind).toBe('denied');
  for (membershipStatus of [403, 404, 503]) {
    expect(await refreshRealmMembership(read, 'none', { pause })).toEqual({ kind: 'unavailable' });
  }
  membershipStatus = 200;
  participation = 503;
  expect(await refreshRealmMembership(read, 'member', { pause })).toEqual({ kind: 'unavailable' });
  commandStatus = 403;
  expect((await change('leave')).outcome).toBe('refused');
  commandStatus = 200;
  expect((await change('join')).outcome).toBe('refused'); // A malformed acceptance is not success.
  expect(commands).toBe(4);
});

test('a retired membership refresh ignores its late result and never starts another read', async () => {
  const controller = new AbortController();
  let finish!: (viewer: RealmViewer) => void;
  const read = mock(
    () =>
      new Promise<RealmViewer>((resolve) => {
        finish = resolve;
      }),
  );
  const refresh = refreshRealmMembership(read, 'member', { signal: controller.signal, pause });
  controller.abort();
  finish({ state: 'member', idempotencyKey });
  expect(await refresh).toEqual({ kind: 'cancelled' });
  expect(read).toHaveBeenCalledTimes(1);
  const delays: number[] = [];
  expect(
    await refreshRealmMembership(async () => ({ state: 'pending', idempotencyKey }), 'member', {
      pause: async (delay) => {
        delays.push(delay);
      },
    }),
  ).toEqual({ kind: 'pending' });
  expect(delays).toEqual([500, 1500, 3000]);
});
