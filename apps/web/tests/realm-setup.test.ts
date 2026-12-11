import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import recording from '../src/kernel/recorded/realm.json';
import {
  applySetupResult,
  commandSetup,
  readSetup,
  readSetupChoice,
  retainSetupAttempt,
  setupAttempt,
  type SetupSnapshot,
} from '../src/community/realm-setup';

const key = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const nextKey = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const empty: SetupSnapshot = {
  kind: 'ready',
  realm: null,
  permitted: { settings: false, address: false },
};

test('one authenticated Realm creation returns the identity used for a later address claim', async () => {
  const requests: Request[] = [];
  let realm = { ...recording.realm, address: null as string | null };
  const realmPath = `/v1/realms/${realm.realmId}`;
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      requests.push(request.clone());
      const path = new URL(request.url).pathname;
      expect(request.headers.get('authorization')).toBe('Bearer creator');
      if (request.method === 'POST' && path === '/v1/realms') {
        expect(await request.json()).toEqual({
          title: realm.title,
          summary: realm.summary,
          visibility: 'public',
          contextId: realm.contextId,
        });
        expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(key));
        return Response.json({ realm }, { status: 201 });
      }
      if (request.method === 'PUT' && path === `${realmPath}/address`) {
        expect(request.headers.get('if-match')).toBe(JSON.stringify(realm.headRevisionId));
        expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(nextKey));
        expect(await request.json()).toEqual({ address: 'quiet-novels' });
        realm = { ...realm, address: 'quiet-novels' };
        return Response.json({ realm });
      }
      if (path === realmPath) return Response.json({ realm });
      if (path === '/v1/viewerActions') {
        expect(await request.json()).toEqual({ resources: [{ type: 'community.realm', id: realm.realmId }] });
        return Response.json({
          resources: [
            {
              type: 'community.realm',
              id: realm.realmId,
              viewerActions: [{ action: 'realm:manage', operations: ['realm.update', 'realm_address.change'] }],
            },
          ],
        });
      }
      expect(path).toBe(`/v1/contexts/${realm.contextId}`);
      return Response.json({ context: { id: realm.contextId, labels: { en: 'Reading' } } });
    },
  });
  expect(await readSetup(client, 'Bearer creator')).toEqual(empty);
  expect(requests).toHaveLength(0);
  const created = applySetupResult(
    empty,
    await commandSetup(client, 'Bearer creator', {
      step: 'realm',
      key,
      title: realm.title,
      summary: realm.summary,
      contextId: realm.contextId,
      visibility: 'public',
    }),
  );
  expect(created.realm?.id).toBe(realm.realmId);
  expect(created.realm?.address).toBeNull();
  expect(requests).toHaveLength(1);
  const addressed = applySetupResult(
    created,
    await commandSetup(client, 'Bearer creator', {
      step: 'address',
      key: nextKey,
      realmId: realm.realmId,
      head: realm.headRevisionId,
      address: 'quiet-novels',
    }),
  );
  expect(addressed.realm).toMatchObject({ id: realm.realmId, address: 'quiet-novels' });
  expect(await readSetup(client, 'Bearer creator', realm.realmId)).toMatchObject({
    kind: 'ready',
    realm: { id: realm.realmId, address: 'quiet-novels' },
    permitted: { address: true, settings: true },
  });
  expect(await readSetupChoice(client, 'Bearer creator', { kind: 'context', id: realm.contextId })).toEqual({
    id: realm.contextId,
    label: 'Reading',
  });
  expect(requests).toHaveLength(5);
});

test('uncertain address writes replay the original resource, head and idempotency key', async () => {
  const realm = recording.realm;
  const draft = { step: 'address', realmId: realm.realmId, head: realm.headRevisionId, address: 'first' } as const;
  const first = setupAttempt(null, draft, key);
  expect(setupAttempt(first, { ...draft, address: 'later' }, nextKey)).toBe(first);
  for (const status of [403, 412, 503]) {
    const client = createKernelClient('https://kernel.test', {
      fetch: async () => Response.json({ code: 'refused' }, { status }),
    });
    const result = await commandSetup(client, 'Bearer creator', first);
    expect(result.kind).toBe('failure');
    expect(retainSetupAttempt(result)).toBe(status === 503);
  }
});

test('address-only setup does not admit visibility or Context edits', async () => {
  const { realm } = recording;
  const paths: string[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url).pathname;
      paths.push(path);
      if (path === `/v1/realms/${realm.realmId}`) return Response.json({ realm });
      if (path !== '/v1/viewerActions') throw new Error('Unexpected setup dependency');
      return Response.json({
        resources: [
          {
            type: 'community.realm',
            id: realm.realmId,
            viewerActions: [{ action: 'realm:manage', operations: ['realm_address.change'] }],
          },
        ],
      });
    },
  });
  expect(await readSetup(client, 'Bearer organizer', realm.realmId)).toMatchObject({
    kind: 'ready',
    realm: { id: realm.realmId, address: realm.address },
    permitted: { address: true, settings: false },
  });
  expect(paths).toEqual([`/v1/realms/${realm.realmId}`, '/v1/viewerActions']);
});
