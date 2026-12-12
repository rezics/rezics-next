import { productionActions } from '../support/production-actions.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { compileViewerActionBindings } from '../../src/access/viewer-actions.ts';
import { readRealmDiscoveryEntryBatch } from '../../src/community/realm-discovery-entry.ts';
import { realmViewerActionResource } from '../../src/community/realm-read.ts';
import {
  createNativeContentSystemWithOrdinaryScopes,
  type NativeContentSystem,
} from '../content/support/native-system.ts';
let system: NativeContentSystem;
beforeAll(async () => {
  system = await createNativeContentSystemWithOrdinaryScopes(
    { databaseUrl: process.env.DATABASE_URL! },
    [...productionActions().keys()].filter((a) => a !== 'media:complete'),
  );
  await bootstrapRelease(system.database.pool, bundledRelease);
}, 120000);
afterAll(async () => {
  await system?.close();
});
async function call(method: string, path: string, input?: unknown, head?: string) {
  const response = await system.kernel.handle(
    new Request(`https://content.test${path}`, {
      method,
      headers: {
        authorization: `Bearer ${system.actors.author.bearer}`,
        'idempotency-key': JSON.stringify(crypto.randomUUID()),
        'content-type': 'application/json',
        ...(head ? { 'if-match': JSON.stringify(head) } : {}),
      },
      ...(input === undefined ? {} : { body: JSON.stringify(input) }),
    }),
  );
  const value = await response.json();
  expect(response.status).toBe(method === 'POST' && !path.endsWith('/removal') ? 201 : 200);
  return value as any;
}
test('Realm discovery admits UUID entry before address claim and retires stale or concealed destinations', async () => {
  const { realm } = await call('POST', '/v1/realms', {
    title: 'Native community',
    visibility: 'public',
  });
  const path = `/v1/realms/${realm.realmId}`;
  const runtime = {
    resources: new Map([['community.realm', realmViewerActionResource]]),
    bindings: compileViewerActionBindings(system.kernel.routes),
  };
  const read = () =>
    readRealmDiscoveryEntryBatch(
      { clock: () => new Date(), pool: system.database.pool, access: system.access, deadlineNow: () => Date.now() },
      system.actors.author.actor,
      [realm.realmId],
      Date.now() + 30000,
      runtime,
    );
  const initial = (await read()).get(realm.realmId)!;
  expect(initial.presentation.identity).toEqual({ kind: 'realm', id: realm.realmId, name: realm.title });
  expect(initial.destination).toEqual({ kind: 'realm', realmId: realm.realmId, address: null });
  expect(realm.contextId).toBeNull();
  expect(initial.actions).toMatchObject({ status: 'available' });
  if (initial.actions.status !== 'available') throw new Error('Missing native viewer advice');
  expect(initial.actions.viewerActions.some(({ action }) => action === 'realm:publish')).toBe(false);
  const address = `entry_${crypto.randomUUID().replaceAll('-', '')}`;
  const { realm: addressed } = await call('PUT', `${path}/address`, { address }, realm.headRevisionId);
  const named = (await read()).get(realm.realmId)!;
  expect(named.destination).toEqual({ kind: 'realm', realmId: realm.realmId, address });
  expect(addressed.contextId).toBeNull();
  const { realm: configured } = await call('PATCH', path, { contextId: GLOBAL_CONTEXT }, addressed.headRevisionId);
  const enabled = (await read()).get(realm.realmId)!;
  expect(enabled.binding).not.toBe(named.binding);
  if (enabled.actions.status !== 'available') throw new Error('Missing configured viewer advice');
  expect(enabled.actions.viewerActions).toContainEqual({
    action: 'realm:publish',
    operations: expect.arrayContaining(['publication.publish', 'publication.prepare']),
  });
  const replacement = `${address}x`;
  const { realm: renamed } = await call('PUT', `${path}/address`, { address: replacement }, configured.headRevisionId);
  expect((await read()).get(realm.realmId)?.destination).toEqual({
    kind: 'realm',
    realmId: realm.realmId,
    address: replacement,
  });
  const withoutAdvice = await readRealmDiscoveryEntryBatch(
    { clock: () => new Date(), pool: system.database.pool, access: system.access, deadlineNow: () => Date.now() },
    system.actors.author.actor,
    [realm.realmId],
    Date.now() + 30000,
  );
  expect(withoutAdvice.get(realm.realmId)?.destination).toEqual({ kind: 'unavailable' });
  const { realm: concealed } = await call(
    'PATCH',
    `/v1/realms/${realm.realmId}`,
    { visibility: 'protected' },
    renamed.headRevisionId,
  );
  expect((await read()).has(realm.realmId)).toBe(false);
  const { realm: restored } = await call(
    'PATCH',
    `/v1/realms/${realm.realmId}`,
    { visibility: 'public' },
    concealed.headRevisionId,
  );
  const { container } = await call('GET', `/v1/realms/${realm.realmId}/lifecycle`);
  await call(
    'POST',
    `/v1/realms/${realm.realmId}/removal`,
    { expectedVersion: container.version, reason: 'Removed' },
    restored.headRevisionId,
  );
  expect((await read()).has(realm.realmId)).toBe(false);
}, 120000);
