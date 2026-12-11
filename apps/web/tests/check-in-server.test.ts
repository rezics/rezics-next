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

const realmId = '12800000-0000-7000-8000-000000000001';
const otherRealmId = '12800000-0000-7000-8000-000000000002';
const subjectId = '0351eac8-865a-7cb0-b5c6-001000000001';
const realm: CheckInScope = { kind: 'realm', realmId };
const global: CheckInScope = { kind: 'global' };
const attendance = { day: '2026-11-30', checkedIn: true };
const realmPath = `/v1/realms/${realmId}/presentation`;
const realmCheckInPath = `/v1/checkIn/realms/${realmId}`;
const realmXpPath = `${realmCheckInPath}/xp`;
const exposurePath = '/v1/platform/exposure';
const joinedRealm = {
  community: { realmId, name: 'Reading club', join: { membership: 'member', action: null } },
};

test('the installed Web transport treats a closed XP gate as an absent task and sends only the selected Subject', async () => {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fetcher = (async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    calls.push({ method: request.method, path, body: request.body ? await request.json() : null });
    if (path === realmPath) return Response.json(joinedRealm);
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
  expect(await submitCheckInScope(client, realm, { kind: 'claim', subjectId }, signal)).toEqual({ kind: 'denied' });
  expect(await submitCheckInScope(client, realm, { kind: 'check-in' }, signal)).toEqual({ kind: 'complete' });
  expect(calls.slice(2)).toEqual([
    { method: 'GET', path: realmPath, body: null },
    { method: 'POST', path: `${realmCheckInPath}/xp`, body: { subjectId } },
    { method: 'GET', path: realmPath, body: null },
    { method: 'POST', path: realmCheckInPath, body: { kind: 'check-in' } },
  ]);
});

test.each([
  ['Realm XP', realmXpPath],
  ['platform exposure', exposurePath],
])('a %s failure leaves independent attendance available and offers a retry', async (_dependency, failedPath) => {
  const calls: string[] = [];
  const fetcher = (async (input, init) => {
    const path = new URL(new Request(input, init).url).pathname;
    calls.push(path);
    if (path === realmPath) return Response.json(joinedRealm);
    if (path === failedPath) return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
    if (path === exposurePath) return Response.json({ admitted: ['checkin_realm_xp'] });
    return Response.json(attendance);
  }) as typeof fetch;
  const client = withPlatformClosedRecognition(createKernelClient('https://kernel.test', { fetch: fetcher }));
  expect(await readCheckInScope(client, realm, new AbortController().signal)).toEqual({
    kind: 'ready',
    ...attendance,
    xp: null,
    xpUnavailable: true,
  });
  const expected = [realmCheckInPath, exposurePath];
  if (failedPath === realmXpPath) expected.push(realmXpPath);
  expect(calls[0]).toBe(realmPath);
  expect(calls.slice(1).sort()).toEqual(expected.sort());
});

test('a Global-only grant leaves Realm attendance available without a Realm XP or history request', async () => {
  const calls: { method: string; path: string }[] = [];
  const exposureCaches: RequestCache[] = [];
  const fetcher = (async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    calls.push({ method: request.method, path });
    if (path === realmPath) return Response.json(joinedRealm);
    if (path === realmCheckInPath) return Response.json(attendance);
    if (path === exposurePath) {
      exposureCaches.push(request.cache);
      return Response.json({ admitted: ['checkin_global_xp'] });
    }
    if (path.startsWith('/v1/checkIn/realms/'))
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
  expect(await readCheckInScope(client, realm, signal)).toEqual({
    kind: 'ready',
    ...attendance,
    xp: null,
    xpUnavailable: false,
  });
  expect(calls[0]).toEqual({ method: 'GET', path: '/v1/checkIn/global/xp/history' });
  expect(calls[1]).toEqual({ method: 'GET', path: realmPath });
  expect(
    calls
      .slice(2)
      .map(({ method, path }) => `${method} ${path}`)
      .sort(),
  ).toEqual([`GET ${realmCheckInPath}`, `GET ${exposurePath}`]);
  expect(exposureCaches).toEqual(['no-store']);

  expect(await readCheckInScopeXpHistory(client, realm, signal)).toEqual({ kind: 'denied' });
  expect(calls.slice(4)).toEqual([
    { method: 'GET', path: realmPath },
    { method: 'GET', path: `${realmCheckInPath}/xp/history` },
  ]);
});

test.each([
  ['a mismatched Realm', { ...joinedRealm, community: { ...joinedRealm.community, realmId: otherRealmId } }],
  [
    'a readable Realm after membership is lost',
    { ...joinedRealm, community: { ...joinedRealm.community, join: { membership: 'nonmember', action: 'join' } } },
  ],
  ['a missing Realm', null],
] as const)('only attempts exact membership reads for %s', async (_description, deniedRealm) => {
  const calls: { method: string; path: string; cache: RequestCache }[] = [];
  let current: unknown = joinedRealm;
  const fetcher = (async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    calls.push({ method: request.method, path, cache: request.cache });
    if (path === realmPath) return current === null ? new Response(null, { status: 404 }) : Response.json(current);
    return Response.json(attendance);
  }) as typeof fetch;
  const client = withPlatformClosedRecognition(createKernelClient('https://kernel.test', { fetch: fetcher }));
  const signal = new AbortController().signal;
  expect(await readCheckInMembership(client, realmId, signal)).toEqual({
    kind: 'ready',
    realm: { id: realmId, name: 'Reading club' },
  });

  current = deniedRealm;
  const denied = { kind: 'denied' };
  expect(await readCheckInScope(client, realm, signal)).toEqual(denied);
  expect(await readCheckInScopeXpHistory(client, realm, signal)).toEqual(denied);
  expect(await submitCheckInScope(client, realm, { kind: 'check-in' }, signal)).toEqual(denied);
  expect(await submitCheckInScope(client, realm, { kind: 'claim', subjectId }, signal)).toEqual(denied);
  expect(calls).toEqual(Array(5).fill({ method: 'GET', path: realmPath, cache: 'no-store' }));
});
