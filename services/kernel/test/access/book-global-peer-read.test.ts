import { expect, mock, test } from 'bun:test';
import { accessCheck } from '../../src/access/check.ts';
import { deadlineClient } from '../../src/access/deadline.ts';
import { deriveAccess } from '../../src/access/derived-access.ts';
import type { ResourceEligibility } from '../../src/access/eligibility.ts';
import {
  canShareBookGlobalOpening,
  checkBookGlobalRead,
  installBookGlobalAuthorizer,
  installBookGlobalRead,
  withBookGlobalPeerRead,
} from '../../src/access/global-read-preparation.ts';
import type { AuthoritativeTime } from '../../src/command/command.ts';
import type { Access, AccessClient, AccessContext } from '../../src/request/access.ts';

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

test('Book opening sharing follows only the native subject-read authorizer', async () => {
  const native: Access = {
    async authenticate() {
      throw new Error('Unexpected authentication');
    },
    async authorize() {
      return true;
    },
  };
  installBookGlobalAuthorizer(native.authorize);
  const eligibility = {} as ResourceEligibility;
  installBookGlobalRead(eligibility, {
    async check() {
      return { active: true, live: true };
    },
    async observe() {
      return { active: true, atMs: 0 };
    },
  });
  const actor = { kind: 'anonymous' } as const;
  const resource = { route: 0, id: 'fixture', eligibility };
  const context = {} as AccessContext;
  const forwarded = deriveAccess(native, {});
  const custom = deriveAccess(forwarded, { authorize: async () => false });
  expect(canShareBookGlobalOpening(await accessCheck(forwarded, actor, 'subject:read', resource, context))).toBe(true);
  expect(
    canShareBookGlobalOpening(await accessCheck(deriveAccess(custom, {}), actor, 'subject:read', resource, context)),
  ).toBe(false);
  expect(canShareBookGlobalOpening(await accessCheck(forwarded, actor, 'thread:read', resource, context))).toBe(false);
});
