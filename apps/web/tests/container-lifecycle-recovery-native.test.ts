import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import type { ContainerTarget, LifecycleIntent } from '../src/community/container-lifecycle';
import {
  nativeContainerLifecycleAdapter,
  nativeContainerRecoveryAdapter,
} from '../src/community/container-lifecycle-native';
import recordedRealm from '../src/kernel/recorded/realm.json';

const realm: ContainerTarget = { kind: 'realm', id: recordedRealm.realm.realmId };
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
  return {
    recovery: nativeContainerRecoveryAdapter(client, authorization, 'en'),
    lifecycle: nativeContainerLifecycleAdapter(client, authorization, 'en'),
    calls,
  };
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

for (const mode of ['recovery', 'lifecycle'] as const) {
  test(`${mode} reopens a social Realm only after two matching ordinary observations`, async () => {
    const path = `/v1/realms/${realm.id}`;
    const restored = { head: restoration.expectedHead, version: restoredVersion };
    for (const change of ['none', 'denied', 'configured', 'missing'] as const) {
      let ordinaryReads = 0;
      const adapters = adapter('Bearer current-restorer', (_request, url) => {
        if (url === `${path}/lifecycle`)
          return Response.json({
            container: { ...realm, state: 'active', headRevisionId: restored.head, version: restored.version },
          });
        if (url !== path) throw new Error(`Unexpected read ${url}`);
        ordinaryReads++;
        if (ordinaryReads === 2 && change === 'denied') return Response.json({ code: 'not_found' }, { status: 404 });
        const contextId =
          change === 'missing'
            ? undefined
            : ordinaryReads === 2 && change === 'configured'
              ? recordedRealm.realm.contextId
              : null;
        return Response.json({ realm: { ...recordedRealm.realm, contextId } });
      });
      const result = await adapters[mode].destination(realm, null, restored);
      if (change === 'none') {
        expect(result).toEqual({ kind: 'available', target: realm, contextId: null, href: `/en/realms/${realm.id}` });
        expect(ordinaryReads).toBe(2);
      } else expect(result).toEqual({ kind: 'unavailable' });
      expect(adapters.calls.some((call) => call.includes('/contexts/'))).toBe(false);
    }
  });
}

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
