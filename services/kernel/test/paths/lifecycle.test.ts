import { afterAll, beforeAll, expect, test } from 'bun:test';
import {
  ROOT_NAMESPACE_ID as root,
  type PathNamespace,
  type PathBinding,
  type PathPage,
} from '@rezics/operations/paths';
import { createProfileEntryFixture, type NativeProfileFixture } from '../library/support/profile-entry-fixture.ts';
import { newId, routeOf } from '../../src/route/route.ts';

type Person = Awaited<ReturnType<NativeProfileFixture['identity']>>;
let host: NativeProfileFixture;
let owner: Person;
let member: Person;
const url = '/v1/paths/';
const plugin = { family: 'plugin', id: 'aurora.format' };
const publicSource = { action: 'create', title: 'Extensions', policy: 'exact', visibility: 'public' };
const name = () => 'plugins-' + crypto.randomUUID();

beforeAll(async () => {
  host = await createProfileEntryFixture({ projectLinks: false });
  const scopes = ['path:read', 'path:write'];
  owner = await host.identity(scopes);
  member = await host.identity(scopes);
}, 120000);
afterAll(async () => {
  await host?.close();
});

async function command<T = PathBinding>(who: Person, body: unknown, status = 200, key?: string): Promise<T> {
  const reply = await host.send(who.bearer, 'POST', url + 'commands', body, key);
  const value = await reply.json();
  expect({ status: reply.status, value }).toMatchObject({ status });
  return value as T;
}
async function get<T = PathBinding>(
  route: string,
  query: Record<string, string>,
  who?: Person,
  status = 200,
): Promise<T> {
  const reply = await host.send(who?.bearer ?? 'anonymous', 'GET', url + route + '?' + new URLSearchParams(query));
  const value = await reply.json();
  expect({ status: reply.status, value }).toMatchObject({ status });
  return value as T;
}

test('two independent sources share one current membership, with separate grants and no public names', async () => {
  const ownerId = newId(0x6d10);
  await host.pool.query(
    "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES($1,$2,'organization','active',$2)",
    [routeOf(ownerId), ownerId],
  );
  for (const person of [owner, member]) {
    await host.pool.query(
      "INSERT INTO access.organization_member(route,organization_id,member_account_id,role,valid,transaction_id) VALUES($1,$2,$3,$4,'(,)'::tstzrange,$5)",
      [routeOf(ownerId), ownerId, person.actor.accountId, person === owner ? 'owner' : 'member', crypto.randomUUID()],
    );
  }
  const create = { ...publicSource, ownerId, visibility: 'private' };
  await command(member, create, 403);
  const first = await command<PathNamespace>(owner, create);
  const second = await command<PathNamespace>(owner, create);
  const inventory = await get<PathPage<PathNamespace>>('namespaces', { ownerId }, owner);
  expect(new Set(inventory.items.map((item) => item.id))).toEqual(new Set([first.id, second.id]));
  const update = {
    action: 'update',
    id: first.id,
    title: first.title,
    version: first.version,
    visibility: 'private',
    grants: [{ accountId: ownerId, role: 'editor' }],
  };
  await command(owner, update);
  await command(owner, update, 409);
  expect(await get('namespace', { id: first.id }, member)).toMatchObject({ role: 'editor', grants: [] });
  const claim = { action: 'claim', namespaceId: first.id, path: 'aurora/ui', target: plugin };
  const key = crypto.randomUUID();
  await command(member, claim, 200, key);
  await command(member, { ...claim, namespaceId: second.id }, 404);
  await get('resolve', { namespaceId: first.id, path: claim.path }, undefined, 404);
  expect(await get('resolve', { namespaceId: first.id, path: claim.path }, member)).toMatchObject({ target: plugin });
  await host.pool.query(
    "UPDATE access.organization_member SET valid='(,2000-01-01)'::tstzrange WHERE route=$1 AND organization_id=$2 AND member_account_id=$3",
    [routeOf(ownerId), ownerId, member.actor.accountId],
  );
  await command(member, claim, 404, key);
  await get('resolve', { namespaceId: first.id, path: claim.path }, member, 404);
});

test('public aliases address the namespace alone, and promoting one switches suffixes atomically', async () => {
  const source = await command<PathNamespace>(owner, { ...publicSource, policy: 'npm' });
  const target = { family: 'namespace', id: source.id };
  const first = name(),
    second = name();
  const register = { action: 'claim', namespaceId: root, path: first, target };
  await command(member, register, 403);
  await command(owner, register);
  const alias = await command(owner, { ...register, path: second });
  expect(alias.primary).toBeFalse();
  expect(await get('resolve', { path: second })).toMatchObject({ target });
  await command(owner, { action: 'claim', namespaceId: source.id, path: '@aurora/ui', target: plugin });
  expect(await get('resolve', { path: first + '/aurora/ui' })).toMatchObject({
    path: 'aurora/ui',
    target: plugin,
    namespaceId: source.id,
  });
  await get('resolve', { path: second + '/aurora/ui' }, undefined, 404);
  await get('resolve', { path: first + '/aurora/ui', namespaceId: root }, undefined, 400);
  await command(owner, { action: 'retire', namespaceId: root, path: first, revision: 1 }, 409);
  await command(owner, { action: 'primary', namespaceId: root, path: second, revision: alias.revision });
  await get('resolve', { path: first + '/aurora/ui' }, undefined, 404);
  expect(await get('resolve', { path: second + '/@aurora/ui' })).toMatchObject({ target: plugin });
  const reverse = await get<PathPage<PathBinding>>('bindings', { namespaceId: root, ...target }, owner);
  expect(reverse.canEdit).toBeTrue();
  expect(reverse.items.map((item) => item.path)).toEqual([second, first]);
});

test('a namespace reference at a local name cannot make a third lookup or reinterpret nearby entries', async () => {
  const source = await command<PathNamespace>(owner, publicSource);
  const nested = await command<PathNamespace>(owner, publicSource);
  const path = name();
  await command(owner, { action: 'claim', namespaceId: root, path, target: { family: 'namespace', id: source.id } });
  await command(owner, { action: 'claim', namespaceId: nested.id, path: 'ui', target: plugin });
  await command(owner, {
    action: 'claim',
    namespaceId: source.id,
    path: 'aurora',
    target: { family: 'namespace', id: nested.id },
  });
  await get('resolve', { path: path + '/aurora/ui' }, undefined, 404);
  const other = { family: 'plugin', id: 'other.ui' };
  await command(owner, { action: 'claim', namespaceId: source.id, path: 'aurora/ui', target: other });
  expect(await get('resolve', { path: path + '/aurora/ui' })).toMatchObject({ target: other });
});

test('competing claims, retries and stale edits cannot replace an identity', async () => {
  const { id: namespaceId } = await command<PathNamespace>(owner, { ...publicSource, policy: 'folded' });
  const input = { action: 'claim', namespaceId, path: 'Editor/Format', target: plugin };
  const results = await Promise.all(
    [input, { ...input, path: 'editor/format' }].map((body) => host.send(owner.bearer, 'POST', url + 'commands', body)),
  );
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const edit = { namespaceId, path: 'editor/format', revision: 1 };
  const rename = { action: 'rename', ...edit, newPath: 'aurora/format' };
  const key = crypto.randomUUID();
  const moved = await command(owner, rename, 200, key);
  expect(await command(owner, rename, 200, key)).toEqual(moved);
  await get('resolve', { namespaceId, path: input.path }, undefined, 404);
  await command(owner, { ...input, target: { ...plugin, id: 'malicious' } }, 409);
  const restored = await command(owner, input);
  expect(restored.primary).toBeFalse();
  expect(restored.revision).toBeGreaterThan(edit.revision);
  await command(owner, { action: 'retire', ...edit }, 409);
  await command(owner, { action: 'retire', ...edit, revision: restored.revision });
  const aliases = await get<PathPage<PathBinding>>('bindings', { namespaceId, ...plugin });
  expect(aliases.items).toEqual([moved]);
});

test('two different first names for the same resource leave exactly one primary', async () => {
  const { id: namespaceId } = await command<PathNamespace>(owner, publicSource);
  const names = await Promise.all(
    ['alpha', 'beta'].map((path) => command(owner, { action: 'claim', namespaceId, path, target: plugin })),
  );
  expect(names.filter((row) => row.primary)).toHaveLength(1);
  const rows = await get<PathPage<PathBinding>>('bindings', { namespaceId, ...plugin });
  expect(rows.items.map((item) => item.primary)).toEqual([true, false]);
});
