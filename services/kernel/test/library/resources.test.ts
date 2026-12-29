import { afterAll, expect, test } from 'bun:test';
import { DEVICE_AUTHORIZATION_CLIENT_ID, WEBSITE_CLIENT_ID } from '@rezics/auth-contract';
import type { LibraryDraft, LibraryScope } from '@rezics/library-contract';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { createAccess } from '../../src/access/index.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { createPool } from '../../src/database/pool.ts';
import { ACCOUNT_ROLE_BITS } from '../../src/history/contract/index.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { firstPartyAuth, firstPartyCredentials } from '../support/first-party-credentials.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

const pool = createPool(process.env.DATABASE_URL!);
afterAll(() => pool.end());
const credential = firstPartyCredentials(
  createKernel({
    pool,
    routeKey: new Uint8Array(32).fill(56),
    receiptKeys: testReceiptKeys(),
    access: (config) => createAccess({ ...config, auth: firstPartyAuth }),
    writeRate: createWriteRateLimiter({
      secret: 'portable-library-write-rate-test-secret',
      overrides: JSON.stringify({ 'new-account': { write: { maximum: 1000, seconds: 3600 } } }),
    }),
  }),
);
const grant = 'gate:personal_library';
const scopes = 'library_resource:read library_resource:write';
const uuid = () => crypto.randomUUID();
const options = () => ({ headers: { 'idempotency-key': JSON.stringify(uuid()) } });
const project = (name: string): LibraryDraft => ({ kind: 'project', name, targets: [] });
const repository = (name: string): LibraryDraft => ({
  kind: 'repository',
  name,
  targets: [{ id: uuid(), kind: 'repository', name }],
});
const change = (draft: LibraryDraft | null, expectedRevision = 0, scope: LibraryScope = 'personal') => ({
  scope,
  draft,
  expectedRevision,
});
const personal = { query: { scope: 'personal' } };

async function account(route: number, kind = 'actor') {
  const id = newId(route);
  await pool.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id,authn_fenced,minimum_authn_epoch,membership_inverse_complete)
     VALUES ($1,$2,$3,'active',$2,false,1,true)`,
    [route, id, kind],
  );
  if (kind === 'actor') await installIdentityGrants(pool, GLOBAL_CONTEXT.id, id, [grant]);
  return id;
}

async function resources(accountId: string, clientId: string = WEBSITE_CLIENT_ID, actions = scopes) {
  const client = await credential(accountId, actions, clientId);
  return client.accounts({ accountId })['library-resources'];
}

test('Website and Launcher share revisions but cannot overwrite, replay a different edit or resurrect a record', async () => {
  const accountId = await account(0x6d10);
  const id = uuid();
  const web = (await resources(accountId))({ id });
  const device = (await resources(accountId, DEVICE_AUTHORIZATION_CLIENT_ID))({ id });
  const create = options();
  const original = project('Embers');
  const local = { ...original, targets: [{ id: uuid(), name: 'Folder', kind: 'folder' as const, path: '/private' }] };
  expect((await web.put(change(local), create)).status).toBe(400);
  expect((await web.put(change(original), create)).data).toEqual({ id, revision: 1 });
  expect((await device.get(personal)).data).toEqual({ resource: { ...original, id, revision: 1 } });
  const edits = await Promise.all([
    web.put(change(project('First'), 1), options()),
    device.put(change(project('Second'), 1), options()),
  ]);
  expect(edits.map(({ status }) => status).sort()).toEqual([200, 409]);
  expect((await web.put(change(original), create)).data).toEqual({ id, revision: 1 });
  expect((await web.put(change(project('Replacement')), create)).status).toBe(422);
  expect((await device.put(change(null, 2), options())).data).toEqual({ id, revision: 3 });
  expect((await web.get(personal)).data).toEqual({ resource: null });
  expect((await web.put(change(original), options())).status).toBe(409);
  expect((await web.put(change(original, 3), options())).status).toBe(409);
});

test('discovery, reads and receipt replay require the current account, client and grant', async () => {
  const accountId = await account(0x6d10);
  const other = await account(0x6d20);
  const client = await credential(accountId, scopes, WEBSITE_CLIENT_ID);
  const key = options();
  const id = uuid();
  const endpoint = client.accounts({ accountId })['library-resources']({ id });
  const input = change(project('Private'));
  expect((await endpoint.put(input, key)).status).toBe(200);
  expect((await client.accounts({ accountId: other })['library-resources']({ id }).get(personal)).status).toBe(403);
  expect((await (await resources(other))({ id }).get(personal)).data).toEqual({ resource: null });
  const marker = (name: string) => name.startsWith('library_resource.');
  const reader = await credential(accountId, 'library_resource:read', DEVICE_AUTHORIZATION_CLIENT_ID);
  expect((await reader.platform.exposure.get()).data!.admitted.filter(marker)).toEqual([
    'library_resource.get',
    'library_resource.list',
  ]);
  expect((await reader.accounts({ accountId })['library-resources']({ id }).put(input, key)).status).toBe(403);
  for (const denied of [
    await credential(accountId, scopes, 'publisher'),
    await credential(accountId, 'account:read account:update', WEBSITE_CLIENT_ID),
  ]) {
    expect((await denied.platform.exposure.get()).data!.admitted.filter(marker)).toEqual([]);
    expect((await denied.accounts({ accountId })['library-resources']({ id }).get(personal)).status).toBe(403);
  }
  await pool.query('DELETE FROM access.resource_grant WHERE subject_id=$1 AND action=$2', [accountId, grant]);
  expect((await endpoint.get(personal)).status).toBe(403);
  expect((await endpoint.put(input, key)).status).toBe(403);
});

test('organization search continues past empty windows and rejects stale, changed or revoked visits', async () => {
  const organization = await account(0x6d10, 'organization');
  const owner = await account(0x6d20);
  const member = await account(0x6d30);
  const scope: LibraryScope = `organization:${organization}`;
  const join = (actor: string, role: string) =>
    pool.query(
      `INSERT INTO access.organization_member(route,organization_id,member_account_id,role,valid,transaction_id)
     VALUES($1,$2,$3,$4,tstzrange(clock_timestamp(),NULL,'[)'),$5)`,
      [routeOf(organization), organization, actor, role, uuid()],
    );
  const leave = (actor: string) =>
    pool.query(
      `UPDATE access.organization_member SET valid=tstzrange(lower(valid),clock_timestamp(),'[)')
     WHERE route=$1 AND organization_id=$2 AND member_account_id=$3 AND upper_inf(valid)`,
      [routeOf(organization), organization, actor],
    );
  await join(owner, 'owner');
  await join(member, 'member');
  const writer = await resources(owner);
  const reader = await resources(member, DEVICE_AUTHORIZATION_CLIENT_ID);
  const [first, last] = [uuid(), uuid()].sort() as [string, string];
  const id = { id: last };
  const draft = { ...project('Art'), targets: [{ id: uuid(), kind: 'folder' as const, name: 'Models' }] };
  const input = change(draft, 0, scope);
  const key = options();
  expect((await writer({ id: first }).put(change(project('Sound'), 0, scope), options())).status).toBe(200);
  // Both erasure paths need the same two copies even though the writer belongs to another partition.
  const copies = await pool.query(
    `SELECT o.artifact_type FROM core.history_locator o
     JOIN core.history_locator w USING (partition_no,artifact_type,locator)
     WHERE o.partition_no=$1 AND o.account_route=$2 AND o.account_id=$3 AND o.roles=$4
       AND w.account_route=$5 AND w.account_id=$6 AND (w.roles & $7)=$7 ORDER BY o.artifact_type LIMIT 3`,
    [
      partitionOf(routeOf(organization)!),
      routeOf(organization),
      organization,
      ACCOUNT_ROLE_BITS.owner,
      routeOf(owner),
      owner,
      ACCOUNT_ROLE_BITS.actor | ACCOUNT_ROLE_BITS.principal,
    ],
  );
  expect(copies.rows).toEqual([{ artifact_type: 'command-receipt/v1' }, { artifact_type: 'outbox-event/v1' }]);
  expect((await writer(id).put(input, key)).status).toBe(200);
  expect((await writer(id).put(change(project('Private')), options())).status).toBe(200);
  expect((await writer.get(personal)).data).toEqual({
    items: [{ ...project('Private'), id: last, revision: 1 }],
    next: null,
  });
  expect((await reader(id).get({ query: { scope } })).data).toEqual({ resource: { ...draft, id: last, revision: 1 } });
  expect((await reader(id).put(change(null, 1, scope), options())).status).toBe(403);
  const query = { scope, query: 'MODEL', kind: 'project' as const, limit: 1 };
  const firstPage = await reader.get({ query });
  expect(firstPage.data).toEqual({ items: [], next: expect.any(String) });
  const next = { ...query, cursor: firstPage.data!.next! };
  expect((await reader.get({ query: next })).data).toEqual({
    items: [{ ...draft, id: last, revision: 1 }],
    next: null,
  });
  expect((await reader.get({ query: { ...next, query: 'Art' } })).status).toBe(400);
  expect((await writer.get({ query: next })).status).toBe(400);
  await leave(member);
  expect((await reader.get({ query: next })).status).toBe(403);
  expect((await reader(id).get({ query: { scope } })).status).toBe(403);
  await join(member, 'member');
  expect((await reader.get({ query: next })).status).toBe(400);
  const fresh = { ...query, cursor: (await reader.get({ query })).data!.next! };
  expect((await writer({ id: first }).put(change(null, 1, scope), options())).status).toBe(200);
  expect((await reader.get({ query: fresh })).status).toBe(409);
  await leave(owner);
  await join(owner, 'member');
  expect((await writer(id).put(input, key)).status).toBe(403);
  expect((await writer(id).get({ query: { scope } })).data!.resource?.name).toBe('Art');
  await pool.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [
    routeOf(organization),
    organization,
  ]);
  expect((await reader(id).get({ query: { scope } })).status).toBe(403);
});

test('repository references require a live root in the same scope and deleted target IDs stay retired', async () => {
  const api = await resources(await account(0x6d10));
  const foreign = await resources(await account(0x6d20));
  const repositoryId = uuid();
  const root = api({ id: repositoryId });
  const item = api({ id: uuid() });
  const draft = repository('Engine');
  const target = { id: uuid(), kind: 'file' as const, name: 'Readme', repositoryId, relativePath: 'docs/start.md' };
  const component = { ...project('Docs'), targets: [target] };
  expect((await foreign({ id: repositoryId }).put(change(draft), options())).status).toBe(200);
  expect((await item.put(change(component), options())).status).toBe(409);
  expect((await root.put(change(draft), options())).status).toBe(200);
  expect((await item.put(change(component), options())).status).toBe(200);
  expect((await root.put(change(null, 1), options())).status).toBe(409);
  expect(
    (await item.put(change({ ...component, targets: [{ ...target, kind: 'folder' }] }, 1), options())).status,
  ).toBe(409);
  expect((await item.put(change(project('Docs'), 1), options())).status).toBe(200);
  expect((await item.put(change(component, 2), options())).status).toBe(409);
  expect((await root.put(change(null, 1), options())).status).toBe(200);
});

test('repository lookup skips 16,000 unrelated projects and pages distinct active consumers', async () => {
  const accountId = await account(0x6d10);
  const api = await resources(accountId);
  const repositoryId = uuid();
  expect((await api({ id: repositoryId }).put(change(repository('Engine')), options())).status).toBe(200);
  await pool.query(
    `INSERT INTO library.resource(route,account_id,resource_id,revision,draft)
     SELECT $1,$2,('00000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid,1,
            '{"kind":"project","name":"Unrelated","targets":[]}'::jsonb
     FROM generate_series(1,16000) AS i`,
    [routeOf(accountId), accountId],
  );
  const first = 'ffffffff-ffff-4fff-8fff-fffffffffff1';
  const last = 'ffffffff-ffff-4fff-8fff-fffffffffff2';
  const part = (name: string) => ({ id: uuid(), kind: 'folder' as const, repositoryId, name, relativePath: name });
  const tools: LibraryDraft = { kind: 'software', name: 'Utilities', targets: [part('Tools'), part('Build')] };
  const docs = { ...project('Documentation'), targets: [part('Guide')] };
  expect((await api({ id: first }).put(change(tools), options())).status).toBe(200);
  expect((await api({ id: last }).put(change(docs), options())).status).toBe(200);
  const query = { scope: 'personal', repositoryId, limit: 1 };
  const start = (await api.get({ query })).data!;
  expect(start).toEqual({ items: [{ ...tools, id: first, revision: 1 }], next: expect.any(String) });
  const next = { ...query, cursor: start.next! };
  const finalPage = { items: [{ ...docs, id: last, revision: 1 }], next: null };
  expect((await api.get({ query: next })).data).toEqual(finalPage);
  expect((await api.get({ query: { ...next, repositoryId: uuid() } })).status).toBe(400);
  const filtered = { ...query, kind: 'project' as const, query: 'guide' };
  const empty = (await api.get({ query: filtered })).data!;
  expect(empty).toEqual({ items: [], next: expect.any(String) });
  expect((await api.get({ query: { ...filtered, cursor: empty.next! } })).data).toEqual(finalPage);
  const edit = (count: number, revision: number) =>
    api({ id: first }).put(change({ ...tools, targets: tools.targets.slice(0, count) }, revision), options());
  expect((await edit(1, 1)).status).toBe(200);
  expect((await api.get({ query: next })).status).toBe(409);
  expect((await api.get({ query })).data!.items[0]?.id).toBe(first);
  expect((await edit(0, 2)).status).toBe(200);
  expect((await api.get({ query })).data).toEqual(finalPage);
});
