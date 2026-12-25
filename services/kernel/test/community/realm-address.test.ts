import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { grantPlatform, realmRequests } from './support/realm-http.ts';
import { openRealmHost, type Person, type RealmHost } from './support/realm-registration.ts';

const currentHandle = 'night-train';
let system: RealmHost;
let creator: Person;
let another: Person;
let governance: Person;
let suspendedOwner: Person;

const call = realmRequests(() => system.kernel);

async function createRealm(owner: Person) {
  const result = await call('POST', '/v1/realms', {
    bearer: owner.bearer,
    key: randomUUID(),
    body: {
      title: 'Address test Realm',
      summary: 'Realm address coverage',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT,
    },
  });
  expect(result.response.status).toBe(201);
  return {
    realm: result.value.realm as Record<string, unknown>,
    etag: result.response.headers.get('etag')!,
  };
}

async function claim(realmId: string, etag: string, owner: Person, address: string) {
  return call('PUT', `/v1/realms/${realmId}/address`, {
    bearer: owner.bearer,
    key: randomUUID(),
    headers: { 'if-match': etag },
    body: { address },
  });
}

beforeAll(async () => {
  system = await openRealmHost({ name: 'realm-address', domain: 'realm-address', key: 91 });
  creator = await system.person('address_creator');
  another = await system.person(currentHandle);
  governance = await system.person('address_governance');
  suspendedOwner = await system.person('address_suspended');
  await system.bootstrap(governance.accountId);
  for (const person of [creator, another, suspendedOwner])
    await grantPlatform(call, governance.bearer, person.accountId, ['realm:create']);
}, 60_000);

afterAll(() => system?.close());

test.serial('a Realm owner claims, resolves and changes an address while the old address stays reserved', async () => {
  const first = await createRealm(creator);
  const address = `place-${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  const initial = await claim(String(first.realm.realmId), first.etag, creator, address);
  expect(initial.response.status).toBe(200);
  expect((initial.value.realm as Record<string, unknown>).address).toBe(address);
  expect((initial.value.realm as Record<string, unknown>).realmId).toBe(first.realm.realmId);

  const resolved = await call('GET', `/v1/realmAddresses/${address}`);
  expect(resolved.response.status).toBe(200);
  expect(resolved.value).toEqual({ realmId: first.realm.realmId });
  const read = await call('GET', `/v1/realms/${first.realm.realmId}`);
  expect(read.response.status).toBe(200);
  expect((read.value.realm as Record<string, unknown>).address).toBe(address);

  const deniedOwner = await claim(String(first.realm.realmId), initial.response.headers.get('etag')!, another, address);
  expect(deniedOwner.response.status).toBe(403);

  const changedAddress = `new-place-${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  const changed = await claim(
    String(first.realm.realmId),
    initial.response.headers.get('etag')!,
    creator,
    changedAddress,
  );
  expect(changed.response.status).toBe(200);
  expect((changed.value.realm as Record<string, unknown>).address).toBe(changedAddress);
  const current = await call('GET', `/v1/realmAddresses/${changedAddress}`);
  expect(current.response.status).toBe(200);
  expect(current.value).toEqual({ realmId: first.realm.realmId });

  const second = await createRealm(another);
  const secondInitialAddress = `other-${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  const secondClaim = await claim(String(second.realm.realmId), second.etag, another, secondInitialAddress);
  expect(secondClaim.response.status).toBe(200);
  const taken = await claim(String(second.realm.realmId), secondClaim.response.headers.get('etag')!, another, address);
  expect(taken.response.status).toBe(409);
});

test.serial('a Realm can use another account’s current and former handles independently', async () => {
  const { realm, etag } = await createRealm(creator);
  const id = String(realm.realmId);
  const former = 'evening-train';
  const route = createHash('sha256').update(former).digest().readUInt16BE(0);
  await system.admin.query(
    `INSERT INTO access.handle_claim
      (route, normalized_handle, account_id, state, reserved_until, former_until, transaction_id)
     VALUES ($1,$2,$3,'reserved',$4,$4,$3)`,
    [route, former, another.accountId, new Date(Date.now() + 86_400_000)],
  );
  const path = (name: string) => call('GET', `/v1/paths/resolve?path=${encodeURIComponent(name)}`);
  const profile = { family: 'account', id: another.accountId, handle: currentHandle };

  const anonymous = await claim(id, etag, { accountId: '', bearer: '' }, currentHandle);
  expect(anonymous.response.status).toBe(401);
  const claimed = await claim(id, etag, creator, currentHandle);
  expect(claimed.response.status).toBe(200);
  expect((await path(`u/${currentHandle.toUpperCase()}`)).value).toMatchObject({ target: profile, primary: true });
  expect((await path(`r/${currentHandle}`)).value.target).toMatchObject({ family: 'realm', id });

  const changed = await claim(id, claimed.response.headers.get('etag')!, creator, former);
  expect(changed.response.status).toBe(200);
  expect((await path(`r/${currentHandle}`)).response.status).toBe(404);
  expect((await path(`r/${former}`)).value.target).toMatchObject({ family: 'realm', id });
  expect((await path(`@${former}`)).value).toMatchObject({ target: profile, primary: false });
  expect((await call('GET', `/v1/accounts?handle=${currentHandle}`)).value.accounts).toMatchObject([
    { id: another.accountId },
  ]);
});

test.serial('a suspended account cannot claim an address or change its Realm', async () => {
  const owned = await createRealm(suspendedOwner);
  const suspended = await call('POST', `/v1/accounts/${suspendedOwner.accountId}:suspend`, {
    bearer: governance.bearer,
    key: randomUUID(),
    body: { reason: 'Realm address acceptance test' },
  });
  expect(suspended.response.status).toBe(200);
  expect(suspended.value.suspension).toMatchObject({ accountId: suspendedOwner.accountId, state: 'suspended' });

  const address = `suspended-${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  const rejected = await claim(String(owned.realm.realmId), owned.etag, suspendedOwner, address);
  expect(rejected.response.status).toBe(401);

  const current = await call('GET', `/v1/realms/${owned.realm.realmId}`);
  expect(current.response.status).toBe(200);
  const currentRealm = current.value.realm as Record<string, unknown>;
  expect(currentRealm.address).toBeNull();
  expect(currentRealm.headRevisionId).toBe(owned.realm.headRevisionId);

  const resolved = await call('GET', `/v1/realmAddresses/${address}`);
  expect(resolved.response.status).toBe(404);
  const route = createHash('sha256').update(address).digest().readUInt16BE(0);
  const claims = await system.admin.query(
    'SELECT 1 FROM community.realm_address_claim WHERE route=$1 AND normalized_address=$2',
    [route, address],
  );
  expect(claims.rowCount).toBe(0);
});
