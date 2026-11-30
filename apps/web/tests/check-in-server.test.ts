import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import {
  readCheckInScope,
  readCheckInScopeXpHistory,
  submitCheckInScope,
  type CheckInScope,
} from '../src/features/check-in/server';
import { withPlatformClosedRecognition } from '../src/kernel/platform-closed';

const spaceId = '12800000-0000-7000-8000-000000000001';
const subjectId = '0351eac8-865a-7cb0-b5c6-001000000001';
const space: CheckInScope = { kind: 'space', spaceId };
const global: CheckInScope = { kind: 'global' };
const attendance = { day: '2026-11-30', checkedIn: true };

test('the installed Web transport treats a closed XP gate as an absent task and sends only the selected Subject', async () => {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fetcher = (async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    calls.push({ method: request.method, path, body: request.body ? await request.json() : null });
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
  expect(calls[2]).toEqual({ method: 'POST', path: `/v1/checkIn/spaces/${spaceId}/xp`, body: { subjectId } });
  expect(await submitCheckInScope(client, space, { kind: 'check-in' }, signal)).toEqual({ kind: 'complete' });
  expect(calls[3]).toEqual({
    method: 'POST',
    path: `/v1/checkIn/spaces/${spaceId}`,
    body: { kind: 'check-in' },
  });
});

test('a real XP dependency failure leaves independent attendance available and offers a retry', async () => {
  const fetcher = (async (input) =>
    String(input).endsWith('/xp')
      ? Response.json({ code: 'dependency_unavailable' }, { status: 503 })
      : Response.json(attendance)) as typeof fetch;
  const client = withPlatformClosedRecognition(createKernelClient('https://kernel.test', { fetch: fetcher }));
  expect(await readCheckInScope(client, space, new AbortController().signal)).toEqual({
    kind: 'ready',
    ...attendance,
    xp: null,
    xpUnavailable: true,
  });
});

test('recent XP uses the exact scope grant and returns only intended activity fields', async () => {
  const calls: { method: string; path: string }[] = [];
  const fetcher = (async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    calls.push({ method: request.method, path });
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
  expect(await readCheckInScopeXpHistory(client, space, signal)).toEqual({ kind: 'denied' });
  expect(calls).toEqual([
    { method: 'GET', path: '/v1/checkIn/global/xp/history' },
    { method: 'GET', path: `/v1/checkIn/spaces/${spaceId}/xp/history` },
  ]);
});
