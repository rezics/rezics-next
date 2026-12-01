import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import type { ContainerTarget, LifecycleIntent } from '../src/community/container-lifecycle';
import { nativeContainerRecoveryAdapter } from '../src/community/container-lifecycle-native';
import recordedRealm from '../src/kernel/recorded/realm.json';
import recordedSpace from '../src/kernel/recorded/space.json';

const realm: ContainerTarget = { kind: 'realm', id: recordedRealm.realm.realmId };
const space: ContainerTarget = { kind: 'space', id: recordedSpace.space.spaceId };
const removedVersion = '9007199254740993';
const restoredVersion = '9007199254740994';
const key = '018e8b20-1000-7000-8000-000000000001';

function adapter(authorization: string, respond: (request: Request, path: string) => Response | Promise<Response>) {
  const calls: string[] = [];
  const fetcher = (async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    calls.push(`${request.method} ${path}`);
    expect(request.headers.get('authorization')).toBe(authorization);
    return respond(request, path);
  }) as typeof fetch;
  const client = createKernelClient('https://kernel.test', { fetch: fetcher });
  return { recovery: nativeContainerRecoveryAdapter(client, authorization, 'en'), calls };
}

function removedRealm(mayRestore: boolean) {
  return Response.json({
    container: {
      ...realm,
      state: 'removed',
      headRevisionId: recordedRealm.realm.headRevisionId,
      version: removedVersion,
      removedAt: '2026-11-30T12:00:00Z',
      reason: 'Private moderation note',
      removerRole: 'moderator',
      mayRemove: false,
      mayRestore,
    },
  });
}

const restoration: LifecycleIntent = {
  target: realm,
  action: 'restore',
  expectedHead: recordedRealm.realm.headRevisionId,
  expectedVersion: removedVersion,
  idempotencyKey: key,
  reason: '',
  contextId: null,
};

test('exact removed advice is one native read and only restoration can write', async () => {
  const { recovery, calls } = adapter('Bearer current-restorer', async (request, path) => {
    if (path === `/v1/realms/${realm.id}/lifecycle`) return removedRealm(true);
    if (path === `/v1/realms/${realm.id}/restoration`) {
      expect(request.headers.get('if-match')).toBe(JSON.stringify(restoration.expectedHead));
      expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(key));
      expect(await request.json()).toEqual({ expectedVersion: removedVersion });
      return Response.json({
        container: {
          ...realm,
          state: 'active',
          headRevisionId: restoration.expectedHead,
          version: restoredVersion,
        },
      });
    }
    throw new Error(`Unexpected recovery request: ${request.method} ${path}`);
  });

  expect(await recovery.read(realm)).toEqual({
    kind: 'ready',
    snapshot: {
      target: realm,
      head: restoration.expectedHead,
      version: removedVersion,
      state: 'removed',
      actions: ['restore'],
      contextId: null,
    },
  });
  expect((await recovery.change({ ...restoration, action: 'remove', reason: 'Must never be sent' })).kind).not.toBe(
    'confirmed',
  );
  expect(calls).toEqual([`GET /v1/realms/${realm.id}/lifecycle`]);
  expect(await recovery.change(restoration)).toMatchObject({
    kind: 'confirmed',
    target: realm,
    action: 'restore',
    head: restoration.expectedHead,
  });
  expect(calls).toEqual([`GET /v1/realms/${realm.id}/lifecycle`, `POST /v1/realms/${realm.id}/restoration`]);
});

test('a cold Realm restoration reopens the exact Realm', async () => {
  const path = `/v1/realms/${realm.id}`;
  const contextPath = `/v1/contexts/${recordedRealm.realm.contextId}`;
  const restored = { head: recordedRealm.realm.headRevisionId, version: restoredVersion };
  let ordinaryReads = 0;
  let revokeAfterLifecycle = false;
  const { recovery, calls } = adapter('Bearer current-restorer', (request, requestedPath) => {
    if (requestedPath === path) {
      ordinaryReads++;
      return revokeAfterLifecycle && ordinaryReads === 2
        ? Response.json({ code: 'not_found' }, { status: 404 })
        : Response.json(recordedRealm);
    }
    if (requestedPath === contextPath) return Response.json({ context: { id: recordedRealm.realm.contextId } });
    if (requestedPath === `${path}/lifecycle`)
      return Response.json({
        container: {
          ...realm,
          state: 'active',
          headRevisionId: restored.head,
          version: restored.version,
          removedAt: null,
          reason: null,
          removerRole: null,
          mayRemove: true,
          mayRestore: false,
        },
      });
    throw new Error(`Unexpected recovery request: ${request.method} ${requestedPath}`);
  });

  expect(await recovery.destination(realm, null, restored)).toMatchObject({
    kind: 'available',
    target: realm,
    href: `/en/realms/${realm.id}`,
  });
  expect(calls).toEqual([`GET ${path}`, `GET ${contextPath}`, `GET ${path}/lifecycle`, `GET ${path}`]);
  ordinaryReads = 0;
  revokeAfterLifecycle = true;
  expect(await recovery.destination(realm, null, restored)).toEqual({ kind: 'unavailable' });
});

test('native read-only advice and a current restore refusal never grant the action', async () => {
  let mayRead = true;
  const { recovery, calls } = adapter('Bearer low-privilege-viewer', (request, path) => {
    if (path === `/v1/realms/${realm.id}/lifecycle`)
      return mayRead ? removedRealm(false) : Response.json({ code: 'not_found' }, { status: 404 });
    if (path === `/v1/realms/${realm.id}/restoration`) return Response.json({ code: 'forbidden' }, { status: 403 });
    throw new Error(`Unexpected recovery request: ${request.method} ${path}`);
  });

  expect(await recovery.read(realm)).toMatchObject({ kind: 'ready', snapshot: { state: 'removed', actions: [] } });
  expect(await recovery.change(restoration)).toEqual({ kind: 'refused', status: 403, code: 'forbidden' });
  mayRead = false;
  expect(await recovery.read(realm)).toEqual({ kind: 'unavailable' });
  expect(calls).toEqual([
    `GET /v1/realms/${realm.id}/lifecycle`,
    `POST /v1/realms/${realm.id}/restoration`,
    `GET /v1/realms/${realm.id}/lifecycle`,
  ]);
});

test('a restored standalone Space opens only at its current address and exact restoration generation', async () => {
  const { address, headRevisionId: head } = recordedSpace.space;
  const activeSpace = { ...recordedSpace.space, realmId: null };
  const path = `/v1/spaces/${space.id}`;
  const addressPath = `/v1/spaceAddresses/${address}`;
  let version = restoredVersion;
  let resolvedSpaceId = space.id;
  const { recovery, calls } = adapter('Bearer current-restorer', (request, requestedPath) => {
    if (requestedPath === path) return Response.json({ space: activeSpace, community: null });
    if (requestedPath === addressPath) return Response.json({ spaceId: resolvedSpaceId });
    if (requestedPath === `${path}/lifecycle`)
      return Response.json({
        container: {
          ...space,
          state: 'active',
          headRevisionId: head,
          version,
          removedAt: null,
          reason: null,
          removerRole: null,
          mayRemove: true,
          mayRestore: false,
        },
      });
    throw new Error(`Unexpected recovery request: ${request.method} ${requestedPath}`);
  });
  const restored = { head, version: restoredVersion };

  expect(await recovery.destination(space, null, restored)).toEqual({
    kind: 'available',
    target: space,
    contextId: null,
    href: `/en/spaces/${address}`,
  });
  expect(calls[0]).toBe(`GET ${path}`);
  expect(calls.slice(1)).toEqual([`GET ${addressPath}`, `GET ${path}/lifecycle`, `GET ${path}`]);

  version = '9007199254740996';
  expect(await recovery.destination(space, null, restored)).toEqual({ kind: 'unavailable' });
  version = restoredVersion;
  resolvedSpaceId = '01a1a000-0000-7000-8000-000000000007';
  expect(await recovery.destination(space, null, restored)).toEqual({ kind: 'unavailable' });
});
