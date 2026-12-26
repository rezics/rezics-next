import { createReceiptTestPool } from '../support/receipt-test-pool.ts';
import { afterAll, expect, test } from 'bun:test';
import { accountDiscoverySource } from '../../src/access/account-discovery-source.ts';
import { withConnection } from '../../src/database/pool.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { pageActiveAccounts } from '../../src/access/active-account-page.ts';
import { readAccount, readPublicIdentities } from '../../src/access/account-data.ts';
import { readPublicAccountByHandle } from '../../src/access/public-identity.ts';
import { readPublicViews } from '../../src/access/public-views.ts';
import {
  createLifecycleCommands,
  createLifecycleInternals,
  HANDLE_REDIRECT_TTL_MS,
  LIFECYCLE_ACTIONS,
  LifecycleDeniedError,
} from '../../src/access/lifecycle.ts';
import { subjectSource } from '../../src/semantic/search-source.ts';
import { admittedAccess, authenticateAccount } from '../support/admitted-access.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL must name the migrated test database');
const pool = createReceiptTestPool(url);
const routeKey = new Uint8Array(32).fill(83);
const access = admittedAccess({ actions: LIFECYCLE_ACTIONS });
let instant = Date.now();
const clock = () => new Date(instant);
const proofs = new Map<
  object,
  { accountId: string; registrationId: string; authIdentityId: string; authnEpoch: number }
>();
const recovery = new Map<
  object,
  {
    accountId: string;
    receiptId: string;
    minimumAuthnEpoch: string;
    authnEpoch: number;
    establishmentId: string;
  }
>();
const internal = createLifecycleInternals({
  pool,
  routeKey,
  clock,
  provisioningEvidence: async (proof) => proofs.get(proof as object) ?? null,
  recoveryEvidence: async (proof) => recovery.get(proof as object) ?? null,
});
const commands = createLifecycleCommands({ pool, access, clock });
const key = () => Bun.randomUUIDv7();
const handle = () => `discovery_${key().replaceAll('-', '')}`;
afterAll(() => pool.end());

async function pending() {
  const registrationKey = key();
  const accountId = internal.registrationTarget(registrationKey);
  const spelling = handle();
  const claim = (await internal.reserveHandle({ accountId, handle: spelling, key: registrationKey })).value;
  await internal.createPending({ accountId, handle: spelling, reservationId: claim.reservationId, key: key() });
  const evidence = {};
  proofs.set(evidence, { accountId, registrationId: claim.reservationId, authIdentityId: accountId, authnEpoch: 1 });
  return { accountId, spelling, claim, evidence };
}
async function person() {
  const row = await pending();
  await internal.claimHandle({
    accountId: row.accountId,
    handle: row.spelling,
    reservationId: row.claim.reservationId,
    evidence: row.evidence,
    key: key(),
  });
  await internal.activate({ accountId: row.accountId, evidence: row.evidence, key: key() });
  return row;
}
async function context(accountId: string) {
  const deadline = Date.now() + 30_000;
  const account = await readAccount(pool, routeOf(accountId)!, accountId);
  const actor = await authenticateAccount(
    access,
    { pool, deadline },
    {
      accountId,
      clientId: 'discovery-native',
      scopes: [...LIFECYCLE_ACTIONS.keys()],
      requestedBy: null,
      authnEpoch: Number(account!.minimumAuthnEpoch),
    },
  );
  return { actor, account, deadline };
}
async function rename(accountId: string, oldHandle: string, newHandle: string) {
  const claim = (await internal.reserveHandle({ accountId, handle: newHandle, key: key() })).value;
  const input = {
    accountId,
    handle: newHandle,
    expectedHandle: oldHandle,
    reservationId: claim.reservationId,
    operationId: key(),
    key: key(),
  };
  await internal.holdHandle(input);
  await commands.transitionAccountHandle(await context(accountId), input);
  await internal.finalizeHandleTransition({ ...input, key: key() });
  await internal.redirectTransitionHandle({ ...input, key: key() });
  await internal.completeHandleTransition({ ...input, key: key() });
}
async function activeAt(id: string) {
  const route = routeOf(id)!;
  return withConnection(pool, (client) =>
    pageActiveAccounts(client, {
      afterRoute: route,
      afterAccountId: '00000000-0000-0000-0000-000000000000',
      limit: 100,
    }),
  );
}
const discovery = accountDiscoverySource(pool);
const indexed = async (id: string) => (await discovery.read(partitionOf(routeOf(id)!), [id])).accounts;

test('native creation, pending omission and attribution are separate from active unfenced enumeration', async () => {
  const p = await pending();
  const a = await person();
  expect(await indexed(p.accountId)).toEqual([]);
  expect(await indexed(a.accountId)).toMatchObject([{ id: a.accountId, handle: a.spelling }]);
  expect(await readPublicIdentities(pool, [routeOf(p.accountId)!], [p.accountId])).toEqual([]);
  expect(await activeAt(a.accountId)).toContainEqual({ route: routeOf(a.accountId)!, accountId: a.accountId });
  expect(await activeAt(p.accountId)).not.toContainEqual({ route: routeOf(p.accountId)!, accountId: p.accountId });
  await internal.raiseFence({ accountId: a.accountId, key: key() });
  expect(await indexed(a.accountId)).toEqual([]);
  expect(await activeAt(a.accountId)).not.toContainEqual({ route: routeOf(a.accountId)!, accountId: a.accountId });
  expect(await readPublicIdentities(pool, [routeOf(a.accountId)!], [a.accountId])).toMatchObject([
    { id: a.accountId, state: 'active' },
  ]);
  expect((await readPublicViews(pool, [a.accountId])).get(a.accountId)).toEqual({
    posts: false,
    reviews: false,
    collections: false,
  });
  const source = await subjectSource(pool, routeKey).read(partitionOf(routeOf(a.accountId)!), [a.accountId]);
  expect(source.subjects).toEqual([]);
});

test('native recovery evidence cannot lower a later fence; a current proof restores active enumeration', async () => {
  const a = await person();
  const first = (await internal.raiseFence({ accountId: a.accountId, key: key() })).value;
  const second = (await internal.raiseFence({ accountId: a.accountId, key: key() })).value;
  const proof = (receipt: typeof first) => {
    const evidence = {};
    recovery.set(evidence, {
      accountId: a.accountId,
      receiptId: receipt.receiptId,
      minimumAuthnEpoch: receipt.minimumAuthnEpoch,
      authnEpoch: Number(receipt.minimumAuthnEpoch),
      establishmentId: key(),
    });
    return evidence;
  };
  await expect(
    internal.clearFence({ accountId: a.accountId, key: key(), evidence: proof(first) }),
  ).rejects.toBeInstanceOf(LifecycleDeniedError);
  expect(await indexed(a.accountId)).toEqual([]);
  expect(await activeAt(a.accountId)).not.toContainEqual({ route: routeOf(a.accountId)!, accountId: a.accountId });
  await internal.clearFence({ accountId: a.accountId, key: key(), evidence: proof(second) });
  expect(await indexed(a.accountId)).toMatchObject([{ id: a.accountId }]);
  expect(await activeAt(a.accountId)).toContainEqual({ route: routeOf(a.accountId)!, accountId: a.accountId });
});

test('native rename forwards attribution while former spelling stays retired after its forwarding lifetime', async () => {
  const a = await person();
  const next = handle();
  await rename(a.accountId, a.spelling, next);
  expect(await indexed(a.accountId)).toMatchObject([{ id: a.accountId, handle: next }]);
  expect(await readPublicAccountByHandle(pool, a.spelling, clock())).toMatchObject([{ id: a.accountId, handle: next }]);
  instant += HANDLE_REDIRECT_TTL_MS + 1;
  expect(await readPublicAccountByHandle(pool, a.spelling, clock())).toEqual([]);
  const b = await person();
  await expect(
    internal.reserveHandle({ accountId: b.accountId, handle: a.spelling, key: key() }),
  ).rejects.toBeInstanceOf(LifecycleDeniedError);
  instant = Date.now();
});
