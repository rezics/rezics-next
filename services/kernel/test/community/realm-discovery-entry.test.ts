import { productionActions } from '../support/production-actions.ts';
import { actionCatalogue } from '../../src/http/request.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { compileViewerActionBindings } from '../../src/access/viewer-actions.ts';
import { routeOf } from '../../src/route/route.ts';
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
    bindings: compileViewerActionBindings(system.kernel.routes, actionCatalogue(system.kernel)),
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
  const preview = await system.kernel.handle(new Request(`https://content.test${path}/preview`));
  expect(preview.status).toBe(404);
}, 120000);

test('a protected introduction discloses only its approved fields by current ID or address', async () => {
  const { realm } = await call('POST', '/v1/realms', {
    title: 'Translation circle',
    summary: 'Members meet in the west room',
    publicDescription: 'Compare two translations each month.',
    visibility: 'protected',
    discoverability: 'listed',
    joinPolicy: 'approval_required',
  });
  const path = `/v1/realms/${realm.realmId}`;
  const address = `translate_${crypto.randomUUID().replaceAll('-', '')}`;
  const named = `/v1/realmAddresses/${address}`;
  const get = (route: string, bearer?: string) =>
    system.kernel.handle(
      new Request(`https://content.test${route}`, { headers: bearer ? { authorization: `Bearer ${bearer}` } : {} }),
    );
  const introduction = {
    realmId: realm.realmId,
    address,
    title: 'Translation circle',
    publicDescription: 'Compare two translations each month.',
    visibility: 'protected',
    discoverability: 'listed',
    joinPolicy: 'approval_required',
  };
  expect(await (await get(`${path}/preview`)).json()).toEqual({ ...introduction, address: null });
  const { realm: addressed } = await call('PUT', `${path}/address`, { address }, realm.headRevisionId);
  for (const route of [path, `/v1/realmAddresses/${address.toUpperCase()}`]) {
    const response = await get(`${route}/preview`);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual(introduction);
  }
  for (const route of [path, named, `${path}/home`]) expect((await get(route)).status).toBe(404);
  const read = async () =>
    (
      await readRealmDiscoveryEntryBatch(
        { clock: () => new Date(), pool: system.database.pool, access: system.access, deadlineNow: () => Date.now() },
        system.actors.author.actor,
        [realm.realmId],
        Date.now() + 30000,
        {
          resources: new Map([['community.realm', realmViewerActionResource]]),
          bindings: compileViewerActionBindings(system.kernel.routes, actionCatalogue(system.kernel)),
        },
      )
    ).get(realm.realmId);
  expect(await read()).toMatchObject({
    description: introduction.publicDescription,
    destination: { kind: 'realm', realmId: realm.realmId, address },
    presentation: { visibility: 'protected', joinPolicy: 'approval_required', avatar: { state: 'none' } },
    actions: { status: 'unavailable' },
  });
  const other = system.actors.other;
  expect((await get(`${named}/preview`, other.bearer)).status).toBe(200);
  await call('PUT', `${path}/bans/${other.actor.accountId}`, { reason: 'Abuse' });
  for (const route of [path, named]) expect((await get(`${route}/preview`, other.bearer)).status).toBe(404);

  const { realm: unlisted } = await call('PATCH', path, { discoverability: 'unlisted' }, addressed.headRevisionId);
  expect(await read()).toBeUndefined();
  expect(await (await get(`${named}/preview`)).json()).toEqual({ ...introduction, discoverability: 'unlisted' });
  const { realm: renamed } = await call('PUT', `${path}/address`, { address: address + 'x' }, unlisted.headRevisionId);
  expect((await get(`${named}/preview`)).status).toBe(404);
  await call('PATCH', path, { discoverability: 'hidden', joinPolicy: 'invite_only' }, renamed.headRevisionId);
  for (const route of [path, named + 'x']) expect((await get(`${route}/preview`)).status).toBe(404);
}, 120000);

test('viewer actions withhold governance on an orphaned Realm despite retained direct grants', async () => {
  const { realm } = await call('POST', '/v1/realms', {
    title: 'Independent manager',
    visibility: 'public',
    contextId: GLOBAL_CONTEXT,
  });
  const id = realm.realmId as string;
  const route = routeOf(id)!;
  const manager = system.actors.other;
  await call('POST', '/v1/grants', {
    resource: { route, id },
    subject: { kind: 'account', id: manager.actor.accountId },
    actions: ['realm:manage', 'realm:publish'],
    valid: '(,)',
  });
  const advice = async () => {
    const response = await system.kernel.handle(
      new Request('https://content.test/v1/viewerActions', {
        method: 'POST',
        headers: { authorization: `Bearer ${manager.bearer}`, 'content-type': 'application/json' },
        body: JSON.stringify({ resources: [{ type: 'community.realm', id }] }),
      }),
    );
    expect(response.status).toBe(200);
    const { resources } = await response.json();
    const entries = resources[0].viewerActions as { action: string; operations: string[] }[];
    expect(entries.find(({ action }) => action === 'realm:read')?.operations).toContain('realm.get');
    return new Map(entries.map(({ action, operations }) => [action, operations] as const));
  };
  const writable = async () => {
    const actions = await advice();
    expect(actions.get('realm:manage')).toEqual(expect.arrayContaining(['realm.update', 'realm_address.change']));
    expect(actions.get('realm:publish')).toContain('publication.publish');
  };
  await writable();
  // Fixture only the governance outcome. Neither the grants nor the head change.
  await system.database.pool.query(
    `UPDATE community.realm SET ownership_state='orphaned', orphaned_at=now(), claim_eligible_at=now()+interval '720 hours'
     WHERE route=$1 AND realm_id=$2`,
    [route, id],
  );
  const restricted = await advice();
  expect(restricted.has('realm:manage')).toBe(false);
  expect(restricted.has('realm:publish')).toBe(false);
  await system.database.pool.query(
    `UPDATE community.realm SET ownership_state='owned', orphaned_at=NULL, claim_eligible_at=NULL
     WHERE route=$1 AND realm_id=$2`,
    [route, id],
  );
  await writable();
});
