import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import {
  readCheckInMembership,
  readCheckInScope,
  readCheckInScopeXpHistory,
  submitCheckInScope,
  type CheckInScope,
} from '../src/features/check-in/server';
import { withPlatformClosedRecognition } from '../src/kernel/platform-closed';

const spaceId = '12800000-0000-7000-8000-000000000001';
const otherSpaceId = '12800000-0000-7000-8000-000000000002';
const realmId = '12800000-0000-7000-8000-000000000003';
const otherRealmId = '12800000-0000-7000-8000-000000000004';
const subjectId = '0351eac8-865a-7cb0-b5c6-001000000001';
const space: CheckInScope = { kind: 'space', spaceId };
const global: CheckInScope = { kind: 'global' };
const attendance = { day: '2026-11-30', checkedIn: true };
const spacePath = `/v1/spaces/${spaceId}`;
const spaceCheckInPath = `/v1/checkIn/spaces/${spaceId}`;
const spaceXpPath = `${spaceCheckInPath}/xp`;
const exposurePath = '/v1/platform/exposure';
const joinedSpace = {
  space: { spaceId, realmId, state: 'active', title: 'Carrying Space' },
  community: { spaceId, realmId, name: 'Reading club', join: { membership: 'member', action: null } },
};

test('the installed Web transport treats a closed XP gate as an absent task and sends only the selected Subject', async () => {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fetcher = (async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    calls.push({ method: request.method, path, body: request.body ? await request.json() : null });
    if (path === spacePath) return Response.json(joinedSpace);
    if (!path.endsWith('/xp')) return Response.json(attendance);
    return Response.json(
      { code: 'platform_closed' },
      { status: 403, headers: { 'content-type': 'application/problem+json' } },
    );
  }) as typeof fetch;
  const client = withPlatformClosedRecognition(createKernelClient('https://kernel.test', { fetch: fetcher }));
  const signal = new AbortController().signal;
  expect(await readCheckInScope(client, global, signal)).toEqual({
    kind: 'ready',
    ...attendance,
    xp: null,
    xpUnavailable: false,
  });
  expect(calls.map(({ method, path }) => [method, path]).sort()).toEqual([
    ['GET', '/v1/checkIn/global'],
    ['GET', '/v1/checkIn/global/xp'],
  ]);
  expect(await submitCheckInScope(client, space, { kind: 'claim', subjectId }, signal)).toEqual({ kind: 'denied' });
  expect(await submitCheckInScope(client, space, { kind: 'check-in' }, signal)).toEqual({ kind: 'complete' });
  expect(calls.slice(2)).toEqual([
    { method: 'GET', path: spacePath, body: null },
    { method: 'POST', path: `${spaceCheckInPath}/xp`, body: { subjectId } },
    { method: 'GET', path: spacePath, body: null },
    { method: 'POST', path: spaceCheckInPath, body: { kind: 'check-in' } },
  ]);
});

test.each([
  ['Space XP', spaceXpPath],
  ['platform exposure', exposurePath],
])('a %s failure leaves independent attendance available and offers a retry', async (_dependency, failedPath) => {
  const calls: string[] = [];
  const fetcher = (async (input, init) => {
    const path = new URL(new Request(input, init).url).pathname;
    calls.push(path);
    if (path === spacePath) return Response.json(joinedSpace);
    if (path === failedPath) return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
    if (path === exposurePath) return Response.json({ admitted: ['checkin_space_xp'] });
    return Response.json(attendance);
  }) as typeof fetch;
  const client = withPlatformClosedRecognition(createKernelClient('https://kernel.test', { fetch: fetcher }));
  expect(await readCheckInScope(client, space, new AbortController().signal)).toEqual({
    kind: 'ready',
    ...attendance,
    xp: null,
    xpUnavailable: true,
  });
  const expected = [spaceCheckInPath, exposurePath];
  if (failedPath === spaceXpPath) expected.push(spaceXpPath);
  expect(calls[0]).toBe(spacePath);
  expect(calls.slice(1).sort()).toEqual(expected.sort());
});

test('a Global-only grant leaves Space attendance available without a Space XP or history request', async () => {
  const calls: { method: string; path: string }[] = [];
  const exposureCaches: RequestCache[] = [];
  const fetcher = (async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    calls.push({ method: request.method, path });
    if (path === spacePath) return Response.json(joinedSpace);
    if (path === spaceCheckInPath) return Response.json(attendance);
    if (path === exposurePath) {
      exposureCaches.push(request.cache);
      return Response.json({ admitted: ['checkin_global_xp'] });
    }
    if (path.startsWith('/v1/checkIn/spaces/'))
      return Response.json(
        { code: 'platform_closed' },
        { status: 403, headers: { 'content-type': 'application/problem+json' } },
      );
    return Response.json({
      rows: [
        { day: attendance.day, kind: 'award', xpDelta: 25, subjectId },
        {
          day: attendance.day,
          kind: 'correction',
          xpDelta: -25,
          reason: 'eligibility_corrected',
          entryId: 'private',
        },
      ],
    });
  }) as typeof fetch;
  const client = withPlatformClosedRecognition(createKernelClient('https://kernel.test', { fetch: fetcher }));
  const signal = new AbortController().signal;
  expect(await readCheckInScopeXpHistory(client, global, signal)).toEqual({
    kind: 'ready',
    rows: [
      { day: attendance.day, kind: 'award', xpDelta: 25 },
      { day: attendance.day, kind: 'correction', xpDelta: -25, reason: 'eligibility_corrected' },
    ],
  });
  expect(await readCheckInScope(client, space, signal)).toEqual({
    kind: 'ready',
    ...attendance,
    xp: null,
    xpUnavailable: false,
  });
  expect(calls[0]).toEqual({ method: 'GET', path: '/v1/checkIn/global/xp/history' });
  expect(calls[1]).toEqual({ method: 'GET', path: spacePath });
  expect(
    calls
      .slice(2)
      .map(({ method, path }) => `${method} ${path}`)
      .sort(),
  ).toEqual([`GET ${spaceCheckInPath}`, `GET ${exposurePath}`]);
  expect(exposureCaches).toEqual(['no-store']);

  expect(await readCheckInScopeXpHistory(client, space, signal)).toEqual({ kind: 'denied' });
  expect(calls.slice(4)).toEqual([
    { method: 'GET', path: spacePath },
    { method: 'GET', path: `${spaceCheckInPath}/xp/history` },
  ]);
});

test.each([
  ['a mismatched Space', { ...joinedSpace, space: { ...joinedSpace.space, spaceId: otherSpaceId } }],
  [
    'a community from another Space',
    { ...joinedSpace, community: { ...joinedSpace.community, spaceId: otherSpaceId } },
  ],
  [
    'a community from another Realm',
    { ...joinedSpace, community: { ...joinedSpace.community, realmId: otherRealmId } },
  ],
  [
    'a readable Space after membership is lost',
    { ...joinedSpace, community: { ...joinedSpace.community, join: { membership: 'nonmember', action: 'join' } } },
  ],
  ['a Space without a Realm', { space: { ...joinedSpace.space, realmId: null }, community: null }],
  ['a missing Space', null],
] as const)('only attempts exact membership reads for %s', async (_description, deniedSpace) => {
  const calls: { method: string; path: string; cache: RequestCache }[] = [];
  let current: unknown = joinedSpace;
  const fetcher = (async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    calls.push({ method: request.method, path, cache: request.cache });
    if (path === spacePath) return current === null ? new Response(null, { status: 404 }) : Response.json(current);
    return Response.json(attendance);
  }) as typeof fetch;
  const client = withPlatformClosedRecognition(createKernelClient('https://kernel.test', { fetch: fetcher }));
  const signal = new AbortController().signal;
  expect(await readCheckInMembership(client, spaceId, signal)).toEqual({
    kind: 'ready',
    space: { id: spaceId, name: 'Reading club' },
  });

  current = deniedSpace;
  const denied = { kind: 'denied' };
  expect(await readCheckInScope(client, space, signal)).toEqual(denied);
  expect(await readCheckInScopeXpHistory(client, space, signal)).toEqual(denied);
  expect(await submitCheckInScope(client, space, { kind: 'check-in' }, signal)).toEqual(denied);
  expect(await submitCheckInScope(client, space, { kind: 'claim', subjectId }, signal)).toEqual(denied);
  expect(calls).toEqual(Array(5).fill({ method: 'GET', path: spacePath, cache: 'no-store' }));
});
