import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { observeSql } from '../content/support/sql-observer.ts';
import {
  addressAtIndependentAnchor,
  addressRoute,
  createRealmAddressRecoveryFixture,
  type RecoveryActor,
  type RecoveryResponse,
  type RecoveryRealm,
  type RealmAddressRecoveryFixture,
} from './realm-address-recovery-fixture.ts';

// `realm-address.test.ts` already covers ordinary claim/change and handle impersonation; this suite joins the
// independent anchors at their real HTTP and transaction boundaries.

let fixture: RealmAddressRecoveryFixture;
let governance: RecoveryActor;
let fixtureStartTime: Date;

beforeAll(async () => {
  const opened = await createRealmAddressRecoveryFixture();
  fixture = opened.fixture;
  governance = opened.governance;
  fixtureStartTime = fixture.now;
}, 60_000);

afterAll(async () => {
  await fixture?.close();
});

async function owner(name: string, actions: readonly string[] = ['realm:create']): Promise<RecoveryActor> {
  const actor = await fixture.person(name);
  const granted = await fixture.grantGlobal(governance, actor, actions);
  expect(granted.response.status).toBe(201);
  return actor;
}

async function addressIntent(
  actor: RecoveryActor,
  realm: RecoveryRealm,
  address: string,
  key: string,
  ifMatch = realm.etag,
) {
  return fixture.request('PUT', `/v1/realms/${realm.realmId}/address`, {
    bearer: actor.bearer,
    key,
    ifMatch,
    body: { address },
  });
}

function headId(realm: { head: Record<string, unknown> | null }): string {
  const id = realm.head?.head_revision_id;
  if (typeof id !== 'string') throw new Error('Realm head is missing from the independent snapshot');
  return id;
}

function errorCode(value: Record<string, unknown>): unknown {
  return value.code;
}

test.serial(
  'Independent address and Realm partitions preserve uniqueness and replay after partial progress',
  async () => {
    const firstOwner = await owner('race-first');
    const secondOwner = await owner('race-second');
    const firstRealm = await fixture.createRealm(firstOwner, 'First concurrent owner');
    const secondRealm = await fixture.createRealm(secondOwner, 'Second concurrent owner');
    const address = addressAtIndependentAnchor('shared-independent-anchor', [firstRealm.realmId, secondRealm.realmId]);
    const addressAnchor = addressRoute(address);
    const firstRealmRoute = routeOf(firstRealm.realmId)!;
    const secondRealmRoute = routeOf(secondRealm.realmId)!;

    expect(addressAnchor).not.toBe(firstRealmRoute);
    expect(addressAnchor).not.toBe(secondRealmRoute);
    expect(partitionOf(addressAnchor)).not.toBe(partitionOf(firstRealmRoute));
    expect(partitionOf(addressAnchor)).not.toBe(partitionOf(secondRealmRoute));

    const beforeFirst = await fixture.realmState(firstRealm.realmId);
    const beforeSecond = await fixture.realmState(secondRealm.realmId);
    const firstKey = randomUUID();
    const secondKey = randomUUID();
    const results = await Promise.all([
      addressIntent(firstOwner, firstRealm, address, firstKey),
      addressIntent(secondOwner, secondRealm, address, secondKey),
    ]);
    expect(results.map(({ response }) => response.status).sort((a, b) => a - b)).toEqual([200, 409]);
    const winnerIndex = results.findIndex(({ response }) => response.status === 200);
    const loserIndex = 1 - winnerIndex;
    const winnerOwner = winnerIndex === 0 ? firstOwner : secondOwner;
    const loserOwner = loserIndex === 0 ? firstOwner : secondOwner;
    const winnerRealm = winnerIndex === 0 ? firstRealm : secondRealm;
    const loserRealm = loserIndex === 0 ? firstRealm : secondRealm;
    const winnerKey = winnerIndex === 0 ? firstKey : secondKey;
    const loserKey = loserIndex === 0 ? firstKey : secondKey;
    const winnerResponse = results[winnerIndex]!;
    const loserResponse = results[loserIndex]!;

    expect(errorCode(loserResponse.value)).toBe('conflict');
    const won = winnerResponse.value.realm as Record<string, unknown>;
    expect(won).toMatchObject({ realmId: winnerRealm.realmId, address });
    expect(winnerResponse.response.headers.get('etag')).toBe(JSON.stringify(won.headRevisionId));

    const [firstAfter, secondAfter, claim] = await Promise.all([
      fixture.realmState(firstRealm.realmId),
      fixture.realmState(secondRealm.realmId),
      fixture.addressClaim(address),
    ]);
    expect(firstAfter.revisions).toHaveLength(winnerIndex === 0 ? 2 : 1);
    expect(secondAfter.revisions).toHaveLength(winnerIndex === 1 ? 2 : 1);
    expect(headId(firstAfter)).toBe(winnerIndex === 0 ? String(won.headRevisionId) : firstRealm.headRevisionId);
    expect(headId(secondAfter)).toBe(winnerIndex === 1 ? String(won.headRevisionId) : secondRealm.headRevisionId);
    expect(firstAfter.head).toBeDefined();
    expect(secondAfter.head).toBeDefined();
    expect(firstAfter.head?.head_revision_id).toBe(
      winnerIndex === 0 ? won.headRevisionId : beforeFirst.head?.head_revision_id,
    );
    expect(secondAfter.head?.head_revision_id).toBe(
      winnerIndex === 1 ? won.headRevisionId : beforeSecond.head?.head_revision_id,
    );
    expect(claim).toMatchObject({ state: 'active', normalized_address: address, realm_id: winnerRealm.realmId });

    const addressPartition = partitionOf(addressAnchor);
    const winnerPartition = partitionOf(routeOf(winnerRealm.realmId)!);
    const loserPartition = partitionOf(routeOf(loserRealm.realmId)!);
    const [pending, changed, activated, loserPending, loserChanged, loserActivated] = await Promise.all([
      fixture.receipt(addressPartition, winnerOwner, winnerKey, 'community.realm.address.pending'),
      fixture.receipt(winnerPartition, winnerOwner, winnerKey, 'community.realm.address'),
      fixture.receipt(addressPartition, winnerOwner, winnerKey, 'community.realm.address.activate'),
      fixture.receipt(addressPartition, loserOwner, loserKey, 'community.realm.address.pending'),
      fixture.receipt(loserPartition, loserOwner, loserKey, 'community.realm.address'),
      fixture.receipt(addressPartition, loserOwner, loserKey, 'community.realm.address.activate'),
    ]);
    expect(pending).toMatchObject({ partition_no: addressPartition, idempotency_key: expect.stringMatching(/^rk1\./) });
    expect(changed).toMatchObject({ partition_no: winnerPartition, idempotency_key: expect.stringMatching(/^rk1\./) });
    expect(activated).toMatchObject({
      partition_no: addressPartition,
      idempotency_key: expect.stringMatching(/^rk1\./),
    });
    expect(loserPending).toBeNull();
    expect(loserChanged).toBeNull();
    expect(loserActivated).toBeNull();

    const resolved = await fixture.request('GET', `/v1/realmAddresses/${address}`);
    expect(resolved.response.status).toBe(200);
    expect(resolved.value).toEqual({ realmId: winnerRealm.realmId });
  },
);

test.serial('an ambiguous reservation commit replays the same HTTP intent through activation once', async () => {
  const actor = await owner('commit-recovery');
  const realm = await fixture.createRealm(actor, 'Commit boundary recovery');
  const address = addressAtIndependentAnchor('commit-recovery-address', [realm.realmId]);
  const key = randomUUID();
  const before = await fixture.realmState(realm.realmId);
  const observer = observeSql(fixture.database.pool);
  const transport = Object.assign(new Error('connection failure after durable COMMIT'), { code: '08006' });
  // The request's read-only Access decision commits first; hold the native reservation commit next.
  observer.armFault({ match: { statement: 'COMMIT', occurrence: 2 }, boundary: 'after', error: transport });

  let first: RecoveryResponse | undefined;
  try {
    first = await addressIntent(actor, realm, address, key);
  } finally {
    await observer.close();
  }
  expect(first!.response.status).toBe(500);
  expect(first!.value).toMatchObject({ effect_status: 'unknown' });

  const pendingClaim = await fixture.addressClaim(address);
  const pendingState = await fixture.realmState(realm.realmId);
  expect(pendingClaim).toMatchObject({ state: 'pending', normalized_address: address, realm_id: realm.realmId });
  expect(pendingState.revisions).toHaveLength(before.revisions.length);
  expect(headId(pendingState)).toBe(realm.headRevisionId);
  expect(
    await fixture.receipt(partitionOf(addressRoute(address)), actor, key, 'community.realm.address.pending'),
  ).not.toBeNull();
  expect(await fixture.receipt(partitionOf(routeOf(realm.realmId)!), actor, key, 'community.realm.address')).toBeNull();
  expect(
    await fixture.receipt(partitionOf(addressRoute(address)), actor, key, 'community.realm.address.activate'),
  ).toBeNull();

  const replay = await addressIntent(actor, realm, address, key);
  expect(replay.response.status).toBe(200);
  const body = replay.value.realm as Record<string, unknown>;
  expect(body).toMatchObject({ realmId: realm.realmId, address });
  const after = await fixture.realmState(realm.realmId);
  expect(after.revisions).toHaveLength(before.revisions.length + 1);
  expect(after.revisions.filter((revision) => revision.address === address)).toHaveLength(1);
  expect(headId(after)).toBe(String(body.headRevisionId));
  expect(await fixture.addressClaim(address)).toMatchObject({ state: 'active', realm_id: realm.realmId });
  expect(
    await fixture.receipt(partitionOf(routeOf(realm.realmId)!), actor, key, 'community.realm.address'),
  ).not.toBeNull();
  expect(
    await fixture.receipt(partitionOf(addressRoute(address)), actor, key, 'community.realm.address.activate'),
  ).not.toBeNull();
  const resolved = await fixture.request('GET', `/v1/realmAddresses/${address}`);
  expect(resolved.response.status).toBe(200);
  expect(resolved.value).toEqual({ realmId: realm.realmId });
});

test.serial('stale Realm head recovery preserves a pending reservation until its exact expiry', async () => {
  const actor = await owner('stale-head-recovery');
  const realm = await fixture.createRealm(actor, 'Stale head recovery');
  const address = addressAtIndependentAnchor('stale-head-address', [realm.realmId]);
  const key = randomUUID();
  const initial = fixture.now;
  const observer = observeSql(fixture.database.pool);
  const barrier = observer.hold({ statement: 'COMMIT', occurrence: 2 }, 'after');
  const pendingIntent = addressIntent(actor, realm, address, key);
  let stale: RecoveryResponse | undefined;
  try {
    await barrier.entered;
    const reservation = await fixture.addressClaim(address);
    expect(reservation).toMatchObject({ state: 'pending', realm_id: realm.realmId });

    fixture.setTime(new Date(initial.getTime() + 1_000));
    const competingEdit = await fixture.request('PATCH', `/v1/realms/${realm.realmId}`, {
      bearer: actor.bearer,
      key: randomUUID(),
      ifMatch: realm.etag,
      body: { title: 'Competing committed edit' },
    });
    expect(competingEdit.response.status).toBe(200);
    barrier.release();
    stale = await pendingIntent;
  } finally {
    barrier.release();
    await observer.close();
  }
  expect(stale!.response.status).toBe(412);
  expect(errorCode(stale!.value)).toBe('precondition_failed');
  const editedRealm = stale!.value;
  const editEtag = JSON.stringify((await fixture.realmState(realm.realmId)).head?.head_revision_id);
  expect(editEtag).not.toBe(realm.etag);

  const replay = await addressIntent(actor, realm, address, key);
  expect(replay.response.status).toBe(412);
  expect(errorCode(replay.value)).toBe('precondition_failed');
  const expiryClaim = await fixture.addressClaim(address);
  expect(expiryClaim?.state).toBe('pending');
  const expiry = new Date(String(expiryClaim?.expires_at)).getTime();
  expect(Number.isFinite(expiry)).toBe(true);
  const beforeRepair = await fixture.realmState(realm.realmId);
  expect(beforeRepair.revisions).toHaveLength(2);
  expect(headId(beforeRepair)).not.toBe(realm.headRevisionId);
  expect(editedRealm).toBeDefined();

  fixture.setTime(new Date(expiry - 1));
  const tooEarlyKey = randomUUID();
  const tooEarly = await addressIntent(actor, realm, address, tooEarlyKey, editEtag);
  expect(tooEarly.response.status).toBe(409);
  expect(errorCode(tooEarly.value)).toBe('conflict');
  expect(
    await fixture.receipt(partitionOf(addressRoute(address)), actor, tooEarlyKey, 'community.realm.address.pending'),
  ).toBeNull();
  expect(await fixture.addressClaim(address)).toMatchObject({ state: 'pending', realm_id: realm.realmId });
  expect((await fixture.realmState(realm.realmId)).revisions).toHaveLength(2);

  fixture.setTime(new Date(expiry));
  const repairKey = randomUUID();
  const repaired = await addressIntent(actor, realm, address, repairKey, editEtag);
  expect(repaired.response.status).toBe(200);
  const repairedBody = repaired.value.realm as Record<string, unknown>;
  expect(repairedBody).toMatchObject({ realmId: realm.realmId, address });
  const final = await fixture.realmState(realm.realmId);
  expect(final.revisions).toHaveLength(3);
  expect(final.revisions.at(-1)).toMatchObject({ predecessor: headId(beforeRepair), address });
  expect(await fixture.addressClaim(address)).toMatchObject({ state: 'active', realm_id: realm.realmId });
  expect(
    await fixture.receipt(partitionOf(addressRoute(address)), actor, repairKey, 'community.realm.address.pending'),
  ).not.toBeNull();
  expect(
    await fixture.receipt(partitionOf(routeOf(realm.realmId)!), actor, repairKey, 'community.realm.address'),
  ).not.toBeNull();
});

test.serial('revoking Realm management after reservation blocks replay without altering committed state', async () => {
  const actor = await owner('revoked-management');
  const realm = await fixture.createRealm(actor, 'Revoked management recovery');
  const address = addressAtIndependentAnchor('revoked-management-address', [realm.realmId]);
  const key = randomUUID();
  fixture.setTime(new Date(fixture.now.getTime() + 5_000));
  const observer = observeSql(fixture.database.pool);
  const barrier = observer.hold({ statement: 'COMMIT', occurrence: 2 }, 'after');
  const intent = addressIntent(actor, realm, address, key);
  let first;
  try {
    await barrier.entered;
    const committedReservation = await fixture.addressClaim(address);
    expect(committedReservation).toMatchObject({
      state: 'pending',
      normalized_address: address,
      realm_id: realm.realmId,
    });
    const replacement = await fixture.person('replacement-owner');
    const grant = await fixture.request('POST', '/v1/roleGrants', {
      bearer: actor.bearer,
      key: randomUUID(),
      body: {
        resource: { route: routeOf(realm.realmId), id: realm.realmId },
        subject: { kind: 'account', id: replacement.accountId },
        role: 'community.realm.owner',
        valid: '(,)',
      },
    });
    expect(grant.response.status).toBe(201);
    const revoked = await fixture.revokeOwner(actor, realm.realmId, actor);
    expect(revoked.response.status).toBe(200);
    barrier.release();
    first = await intent;
  } finally {
    barrier.release();
    await observer.close();
  }
  expect(first!.response.status).toBe(403);
  expect(first!.value).not.toHaveProperty('realm');
  const afterDenied = await fixture.realmState(realm.realmId);
  expect(afterDenied.revisions).toHaveLength(1);
  expect(headId(afterDenied)).toBe(realm.headRevisionId);
  const committed = await fixture.addressClaim(address);
  expect(committed).toMatchObject({ state: 'pending', normalized_address: address, realm_id: realm.realmId });
  expect(
    await fixture.receipt(partitionOf(addressRoute(address)), actor, key, 'community.realm.address.pending'),
  ).not.toBeNull();
  expect(await fixture.receipt(partitionOf(routeOf(realm.realmId)!), actor, key, 'community.realm.address')).toBeNull();
  expect(
    await fixture.receipt(partitionOf(addressRoute(address)), actor, key, 'community.realm.address.activate'),
  ).toBeNull();

  const retry = await addressIntent(actor, realm, address, key);
  expect(retry.response.status).toBe(403);
  expect(retry.value).not.toHaveProperty('realm');
  expect(await fixture.addressClaim(address)).toEqual(committed);
  expect((await fixture.realmState(realm.realmId)).revisions).toHaveLength(1);
});

test.serial(
  'old-address reservation expires at thirty days and case-normalized reads keep a protected Realm private',
  async () => {
    fixture.setTime(fixtureStartTime);
    const firstOwner = await owner('old-address-owner', ['realm:create']);
    const nextOwner = await owner('reserved-address-taker');
    const firstRealm = await fixture.createRealm(firstOwner, 'Address change owner');
    const nextRealm = await fixture.createRealm(nextOwner, 'Address reservation taker');
    const oldAddress = addressAtIndependentAnchor('old-case-address', [firstRealm.realmId]);
    const normalizedOld = oldAddress.toLowerCase();
    const initialClaim = await addressIntent(firstOwner, firstRealm, oldAddress.toUpperCase(), randomUUID());
    expect(initialClaim.response.status).toBe(200);
    const claimed = initialClaim.value.realm as Record<string, unknown>;
    expect(claimed.address).toBe(normalizedOld);

    const normalizedRead = await fixture.request('GET', `/v1/realmAddresses/${oldAddress.toUpperCase()}`);
    expect(normalizedRead.response.status).toBe(200);
    expect(normalizedRead.value).toEqual({ realmId: firstRealm.realmId });

    const protectedResponse = await fixture.request('PATCH', `/v1/realms/${firstRealm.realmId}`, {
      bearer: firstOwner.bearer,
      key: randomUUID(),
      ifMatch: initialClaim.response.headers.get('etag')!,
      body: { visibility: 'protected' },
    });
    expect(protectedResponse.response.status).toBe(200);
    expect((await fixture.request('GET', `/v1/realmAddresses/${oldAddress}`)).response.status).toBe(404);

    fixture.setTime(new Date(fixture.now.getTime() + 1_000));
    const currentAddress = addressAtIndependentAnchor('new-current-address', [firstRealm.realmId]);
    const changed = await addressIntent(
      firstOwner,
      { ...firstRealm, etag: protectedResponse.response.headers.get('etag')! },
      currentAddress,
      randomUUID(),
      protectedResponse.response.headers.get('etag')!,
    );
    expect(changed.response.status).toBe(200);
    expect((changed.value.realm as Record<string, unknown>).address).toBe(currentAddress);
    const oldClaim = await fixture.addressClaim(oldAddress);
    expect(oldClaim).toMatchObject({
      state: 'reserved',
      normalized_address: normalizedOld,
      realm_id: firstRealm.realmId,
    });
    const reservedUntil = new Date(String(oldClaim?.reserved_until)).getTime();
    expect(Number.isFinite(reservedUntil)).toBe(true);

    const afterChange = await fixture.realmState(firstRealm.realmId);
    const nextBefore = await fixture.realmState(nextRealm.realmId);
    fixture.setTime(new Date(reservedUntil - 1));
    const beforeBoundaryKey = randomUUID();
    const beforeBoundary = await addressIntent(nextOwner, nextRealm, oldAddress.toUpperCase(), beforeBoundaryKey);
    expect(beforeBoundary.response.status).toBe(409);
    expect(errorCode(beforeBoundary.value)).toBe('conflict');
    expect(await fixture.addressClaim(oldAddress)).toEqual(oldClaim);
    expect((await fixture.realmState(nextRealm.realmId)).head?.head_revision_id).toBe(
      nextBefore.head?.head_revision_id,
    );

    fixture.setTime(new Date(reservedUntil));
    const boundaryKey = randomUUID();
    const reclaimed = await addressIntent(nextOwner, nextRealm, oldAddress.toUpperCase(), boundaryKey);
    expect(reclaimed.response.status).toBe(200);
    expect((reclaimed.value.realm as Record<string, unknown>).address).toBe(normalizedOld);
    expect(await fixture.addressClaim(oldAddress)).toMatchObject({
      state: 'active',
      normalized_address: normalizedOld,
      realm_id: nextRealm.realmId,
      reserved_until: null,
    });
    expect((await fixture.realmState(firstRealm.realmId)).head?.head_revision_id).toBe(
      afterChange.head?.head_revision_id,
    );
  },
);
