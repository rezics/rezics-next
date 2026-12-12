import { afterAll, expect, test } from 'bun:test';
import type { AtlasDetail, AtlasList, AtlasResult } from '@rezics/document/atlas';
import type { Account, Method, Realm } from '../../../../specs/community-driver.ts';
import { routeOf } from '../../src/route/route.ts';
import { closeCommunityDrivers, createCommunityDriver } from '../community/community-driver.ts';
import { draft } from './draft.ts';

afterAll(closeCommunityDrivers);

test('Realm membership, delegated management and the creator’s identity have independent lifetimes', async () => {
  const driver = await createCommunityDriver({ atlas: true });
  const { owner, member, outsider, contextId } = await driver.provision();
  async function call<T>(
    actor: Account | null,
    method: Method,
    path: string,
    body?: unknown,
    status = 200,
    key = JSON.stringify(crypto.randomUUID()),
  ) {
    const response = await driver.request({ actor, method, path, body, key });
    expect(response.status, await response.clone().text()).toBe(status);
    return response.json() as Promise<T>;
  }
  const { realm } = await call<{ realm: Realm }>(
    owner,
    'POST',
    '/v1/realms',
    { title: 'Night train', visibility: 'public', contextId },
    201,
  );
  const { realmId } = realm;
  const membership = '/v1/realms/' + realmId + '/membership';
  const path = '/v1/atlases';
  const gallery = path + '?scope=realm&realmId=' + realmId;
  await call(member, 'POST', membership, undefined, 202);
  await driver.settle();
  const create = { action: 'create', realmId, draft: draft('Shared route') };
  await call(member, 'POST', path, create, 403);
  await call(outsider, 'GET', gallery, undefined, 404);
  const grant = {
    resource: { route: routeOf(realmId), id: realmId },
    subject: { kind: 'account', id: member.id },
    actions: ['realm:manage'],
    valid: '(,)',
  };
  await call(owner, 'POST', '/v1/grants', grant, 201);
  const key = JSON.stringify(crypto.randomUUID());
  const { id } = await call<AtlasResult>(member, 'POST', path, create, 200, key);
  const url = path + '/' + id;
  expect(await call<AtlasDetail>(owner, 'GET', url)).toMatchObject({ ownerId: member.id, editable: true });
  await call(owner, 'POST', path, { action: 'publish', id, version: 1, revision: 1, visibility: 'public' }, 400);
  await call(owner, 'POST', path, { action: 'publish', id, version: 1, revision: 1, visibility: 'realm' });
  await call(owner, 'POST', path, { action: 'edit', id, version: 2, draft: draft('Manager notes') });
  const source = { id, revision: 1 };
  await call(owner, 'POST', path, { action: 'create', draft: create.draft, source }, 404);
  const copy = await call<AtlasResult>(owner, 'POST', path, { ...create, source });
  expect((await call<AtlasDetail>(owner, 'GET', path + '/' + copy.id)).source).toEqual(source);
  expect((await call<AtlasList>(member, 'GET', gallery)).canManageRealm).toBe(true);
  expect((await call<AtlasList>(member, 'GET', path + '?scope=mine')).items.map((item) => item.id)).not.toContain(id);
  await call(null, 'GET', url, undefined, 404);
  await call(outsider, 'GET', url, undefined, 404);

  await call(owner, 'POST', '/v1/grants:revoke', grant);
  await call(member, 'POST', path, create, 403, key);
  await call(member, 'POST', path, { action: 'retire', id, version: 3 }, 404);
  const page = await call<AtlasList>(member, 'GET', gallery);
  expect(page.canManageRealm).toBe(false);
  expect(page.items.map((item) => item.id)).toEqual([id]);
  expect(page.items[0]).toMatchObject({ title: 'Shared route', revision: 1, editable: false });
  await call(member, 'GET', url + '?revision=2', undefined, 404);
  await call(member, 'DELETE', membership, undefined, 202);
  await driver.settle();
  await call(member, 'GET', url + '?published=1&revision=1', undefined, 404);
  await call(member, 'GET', gallery, undefined, 404);
  expect((await call<AtlasDetail>(owner, 'GET', url)).title).toBe('Manager notes');
}, 120000);
