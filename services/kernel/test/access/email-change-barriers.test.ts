import { afterAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import type { EmailChangeBarrierProof, EmailChangeCompletionProof, EmailChangeProofPort } from '@rezics/auth-contract';
import { createEmailChangeBarrierCapabilities } from '../../src/access/email-change-barriers.ts';
import { createEmailChangeManagement } from '../../src/access/email-change-management.ts';
import { createAccess as createPermissionAccess } from '../../src/access/permission.ts';
import { createLifecycleInternals } from '../../src/access/lifecycle.ts';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';
import { newId, routeOf, partitionOf } from '../../src/route/route.ts';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
configureTestReceiptKeys(pool);
afterAll(() => pool.end());

const actions = new Map([
  ['account:manage', { anonymous: false }],
  ['gate:any', { anonymous: false }],
]);
const mounted = createPermissionAccess({ actions, accountEvidence: () => undefined });
const management = createEmailChangeManagement({ pool, access: mounted, actions });

async function fixture(options: { grant?: boolean; scopes?: string[] } = {}) {
  const accountId = newId(915);
  await pool.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id)
    VALUES ($1,$2,'actor','active',$2)`,
    [routeOf(accountId), accountId],
  );
  if (options.grant !== false)
    await pool.query(
      `INSERT INTO access.resource_grant
    (route,resource_id,subject_id,action,valid,transaction_id) VALUES ($1,$2,$2,'account:manage','(,)',$2)`,
      [routeOf(accountId), accountId],
    );
  let now = new Date();
  const lifecycle = createLifecycleInternals({
    pool,
    routeKey: new Uint8Array(32),
    clock: () => now,
    provisioningEvidence: async () => null,
    recoveryEvidence: async () => null,
  });
  const request = { accountId, previousEpoch: 1, operationKey: `email:${accountId}`, proofReference: 'a'.repeat(64) };
  let barrier: EmailChangeBarrierProof | null = {
    ...request,
    purpose: 'email-change',
    principal: {
      accountId,
      clientId: 'security',
      scopes: options.scopes ?? ['account:manage'],
      requestedBy: null,
      authnEpoch: 1,
    },
    digest: 'b'.repeat(64),
    expiresAt: new Date(now.getTime() + 60_000).toISOString(),
  };
  let applied: EmailChangeCompletionProof | null = null;
  let reads = 0;
  // These injected proof readers establish native Access behaviour only. Auth's
  // mailbox/claim/CAS provenance is exercised by its separate native issuer suite.
  const proofs: EmailChangeProofPort = {
    async verifyBarrier() {
      reads++;
      return barrier;
    },
    async verifyCompletion() {
      reads++;
      return applied;
    },
  };
  const access = createEmailChangeBarrierCapabilities({ lifecycle, proofs, management });
  return {
    accountId,
    request,
    lifecycle,
    access,
    proofs,
    management,
    reads: () => reads,
    expire() {
      now = new Date(now.getTime() + 120_000);
    },
    setBarrier(value: EmailChangeBarrierProof | null) {
      barrier = value;
    },
    barrier: () => barrier!,
    apply(receipt: Awaited<ReturnType<typeof access.authorizeEmailChange>>) {
      applied = { ...request, ...receipt, purpose: 'email-change-completion', digest: 'c'.repeat(64) };
      return { ...request, ...receipt };
    },
    setApplied(value: EmailChangeCompletionProof | null) {
      applied = value;
    },
    applied: () => applied!,
  };
}

const floor = (f: Awaited<ReturnType<typeof fixture>>) => f.lifecycle.readFenceState(f.accountId);

test('email cutover fences exactly once; lost acknowledgement resumes after admission expiry and only exact applied CAS clears it', async () => {
  const f = await fixture();
  const receipt = await f.access.authorizeEmailChange(f.request);
  expect(receipt).toMatchObject({ accountId: f.accountId, minimumAuthnEpoch: 2 });
  expect(await floor(f)).toMatchObject({ minimumAuthnEpoch: '2', fenced: true, receiptId: receipt.receiptId });
  expect(f.reads()).toBeGreaterThanOrEqual(2);
  expect(await f.access.confirmEmailChange({ ...f.request, ...receipt })).toBe(true);
  await expect(f.access.completeEmailChange({ ...f.request, ...receipt })).rejects.toThrow();
  expect((await floor(f))!.fenced).toBe(true);
  f.expire();
  expect(await f.access.authorizeEmailChange(f.request)).toEqual(receipt);
  const completion = f.apply(receipt);
  await f.access.completeEmailChange(completion);
  await f.access.completeEmailChange(completion);
  const event = (
    await pool.query(
      `SELECT data FROM core.outbox WHERE partition_no=$1 AND subject=$2
    AND type='com.rezics.access.authentication-established.v1'`,
      [partitionOf(routeOf(f.accountId)!), f.accountId],
    )
  ).rows;
  expect(event).toHaveLength(1);
  expect(event[0].data).toEqual({ accountId: f.accountId, receiptId: receipt.receiptId, minimumAuthnEpoch: '2' });
  expect(await floor(f)).toMatchObject({ minimumAuthnEpoch: '2', fenced: false, receiptId: receipt.receiptId });
  // Completion makes sign-in possible, not an old-epoch session or a renewed mailbox proof.
  expect(await f.access.authorizeEmailChange(f.request)).toEqual(receipt);
  expect(
    (
      await pool.query(
        `SELECT barrier_purpose FROM access.lifecycle_fence_receipt
    WHERE route=$1 AND account_id=$2 AND receipt_id=$3`,
        [routeOf(f.accountId), f.accountId, receipt.receiptId],
      )
    ).rows[0],
  ).toEqual({ barrier_purpose: 'email-change' });
});

test('expired, missing, mismatched and changing Auth claims never start a native cutover', async () => {
  const f = await fixture();
  const original = f.barrier();
  for (const value of [
    null,
    { ...original, accountId: newId(915) },
    { ...original, previousEpoch: 2 },
    { ...original, operationKey: 'different' },
    { ...original, proofReference: 'd'.repeat(64) },
    { ...original, digest: 'not-a-digest' },
    { ...original, expiresAt: 'invalid' },
  ]) {
    f.setBarrier(value);
    await expect(f.access.authorizeEmailChange(f.request)).rejects.toThrow();
    expect(await floor(f)).toMatchObject({ minimumAuthnEpoch: '1', fenced: false });
  }
  f.setBarrier(original);
  let calls = 0;
  const changing = createEmailChangeBarrierCapabilities({
    lifecycle: f.lifecycle,
    management,
    proofs: {
      ...f.proofs,
      async verifyBarrier() {
        return ++calls === 1 ? original : { ...original, digest: 'f'.repeat(64) };
      },
    },
  });
  await expect(changing.authorizeEmailChange(f.request)).rejects.toThrow();
  const failure = new Error('Auth claim storage unavailable');
  const unavailable = createEmailChangeBarrierCapabilities({
    lifecycle: f.lifecycle,
    management,
    proofs: {
      ...f.proofs,
      async verifyBarrier() {
        throw failure;
      },
    },
  });
  await expect(unavailable.authorizeEmailChange(f.request)).rejects.toBe(failure);
  f.expire();
  await expect(f.access.authorizeEmailChange(f.request)).rejects.toThrow();
  expect(await floor(f)).toMatchObject({ minimumAuthnEpoch: '1', fenced: false });
});

test('concurrent email attempts have one native winner and exact replay never substitutes a foreign operation', async () => {
  const f = await fixture();
  const second = { ...f.request, operationKey: `second:${f.accountId}`, proofReference: 'd'.repeat(64) };
  const secondAccess = createEmailChangeBarrierCapabilities({
    lifecycle: f.lifecycle,
    management,
    proofs: {
      ...f.proofs,
      async verifyBarrier(input) {
        return { ...f.barrier(), ...input };
      },
    },
  });
  const results = await Promise.allSettled([
    f.access.authorizeEmailChange(f.request),
    secondAccess.authorizeEmailChange(second),
  ]);
  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
  expect(await floor(f)).toMatchObject({ minimumAuthnEpoch: '2', fenced: true });
  const winner = results[0]!.status === 'fulfilled' ? f.request : second;
  const winnerAccess = results[0]!.status === 'fulfilled' ? f.access : secondAccess;
  expect(await winnerAccess.authorizeEmailChange(winner)).toEqual(
    results.find((result) => result.status === 'fulfilled')!.value,
  );
});

test('recovery and consent cannot replace or advance a pending email fence even with new-floor source evidence', async () => {
  const f = await fixture();
  const receipt = await f.access.authorizeEmailChange(f.request);
  for (const purpose of ['recovery', 'consent-reduction'] as const) {
    for (const expectedMinimumAuthnEpoch of [1, 2]) {
      await expect(
        f.lifecycle.advanceAuthenticationFloor(
          {
            accountId: f.accountId,
            key: `${purpose}:${expectedMinimumAuthnEpoch}`,
            purpose,
            expectedMinimumAuthnEpoch,
            proofReference: 'd'.repeat(64),
            proofDigest: 'e'.repeat(64),
            proofExpiresAt: f.barrier().expiresAt,
          },
          async () => true,
        ),
      ).rejects.toThrow();
      expect(await floor(f)).toMatchObject({ minimumAuthnEpoch: '2', fenced: true, receiptId: receipt.receiptId });
    }
  }
  // The original winning email operation is still usable after the losing calls.
  await f.access.completeEmailChange(f.apply(receipt));
  expect((await floor(f))!.fenced).toBe(false);
});

test('a recovery which already committed owns its floor and the losing old email review cannot replace its receipt', async () => {
  const f = await fixture();
  await f.lifecycle.raiseFence({ accountId: f.accountId, key: 'recovery-protection' });
  const recovery = (
    await f.lifecycle.advanceAuthenticationFloor(
      {
        accountId: f.accountId,
        key: 'winning-recovery',
        purpose: 'recovery',
        expectedMinimumAuthnEpoch: 2,
        proofReference: 'd'.repeat(64),
        proofDigest: 'e'.repeat(64),
        proofExpiresAt: f.barrier().expiresAt,
      },
      async () => true,
    )
  ).value;
  const old = { ...f.request, previousEpoch: 2 };
  f.setBarrier({ ...f.barrier(), ...old });
  await expect(f.access.authorizeEmailChange(old)).rejects.toThrow();
  expect(await floor(f)).toMatchObject({ minimumAuthnEpoch: '3', fenced: true, receiptId: recovery.receiptId });
});

test('completion compares every native binding and cannot clear a later protective fence or terminal account', async () => {
  const f = await fixture();
  const receipt = await f.access.authorizeEmailChange(f.request);
  const input = f.apply(receipt);
  const proof = f.applied();
  for (const change of [
    { accountId: newId(915) },
    { previousEpoch: 2 },
    { operationKey: 'foreign' },
    { proofReference: 'd'.repeat(64) },
    { receiptId: newId(915) },
    { minimumAuthnEpoch: 3 },
    { digest: 'wrong' },
  ]) {
    f.setApplied({ ...proof, ...change });
    await expect(f.access.completeEmailChange(input)).rejects.toThrow();
    expect((await floor(f))!.fenced).toBe(true);
  }
  f.setApplied(proof);
  await f.lifecycle.raiseFence({ accountId: f.accountId, key: 'later-security-fence' });
  const later = await floor(f);
  expect(await f.access.confirmEmailChange(input)).toBe(false);
  await expect(f.access.authorizeEmailChange(f.request)).rejects.toThrow();
  await expect(f.access.completeEmailChange(input)).rejects.toThrow();
  expect(await floor(f)).toEqual(later);
  // Terminal-state fixture exercises the same native admission as deletion after
  // its authoritative tombstone; this is not proof of Auth deletion orchestration.
  await pool.query(`UPDATE access.account SET state='deleted' WHERE route=$1 AND account_id=$2`, [
    routeOf(f.accountId),
    f.accountId,
  ]);
  await expect(f.access.completeEmailChange(input)).rejects.toThrow();
  expect(await floor(f)).toEqual(later);
});

test('fresh new-floor recovery can protect an unfenced human after email completion', async () => {
  const f = await fixture();
  const email = await f.access.authorizeEmailChange(f.request);
  await f.access.completeEmailChange(f.apply(email));
  const recovery = (
    await f.lifecycle.advanceAuthenticationFloor(
      {
        accountId: f.accountId,
        key: 'new-address-recovery',
        purpose: 'recovery',
        expectedMinimumAuthnEpoch: 2,
        proofReference: 'd'.repeat(64),
        proofDigest: 'e'.repeat(64),
        proofExpiresAt: f.barrier().expiresAt,
      },
      async () => true,
    )
  ).value;
  expect(await floor(f)).toMatchObject({ minimumAuthnEpoch: '3', fenced: true, receiptId: recovery.receiptId });
  expect(await f.access.confirmEmailChange({ ...f.request, ...email })).toBe(false);
});

test('email and proven recovery competing from an active human share one native winner', async () => {
  const f = await fixture();
  const competing = await Promise.allSettled([
    f.access.authorizeEmailChange(f.request),
    f.lifecycle.advanceAuthenticationFloor(
      {
        accountId: f.accountId,
        key: 'competing-recovery',
        purpose: 'recovery',
        expectedMinimumAuthnEpoch: 1,
        proofReference: 'd'.repeat(64),
        proofDigest: 'e'.repeat(64),
        proofExpiresAt: f.barrier().expiresAt,
      },
      async () => true,
    ),
  ]);
  expect(competing.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  expect(competing.filter((result) => result.status === 'rejected')).toHaveLength(1);
  expect(await floor(f)).toMatchObject({ minimumAuthnEpoch: '2', fenced: true });
});

test('an Auth claim and account:manage scope do not replace a native account management grant', async () => {
  const noGrant = await fixture({ grant: false });
  await expect(noGrant.access.authorizeEmailChange(noGrant.request)).rejects.toThrow();
  expect(await floor(noGrant)).toMatchObject({ minimumAuthnEpoch: '1', fenced: false });
  const noScope = await fixture({ scopes: [] });
  await expect(noScope.access.authorizeEmailChange(noScope.request)).rejects.toThrow();
  expect(await floor(noScope)).toMatchObject({ minimumAuthnEpoch: '1', fenced: false });
});

test('native explicit denial and grant revocation after preparation refuse email floor advancement', async () => {
  const denied = await fixture();
  await pool.query(
    `INSERT INTO access.resource_denial
    (route,resource_id,subject_id,action,reason,valid,transaction_id)
    VALUES ($1,$2,$2,'account:manage','resource','(,)',$2)`,
    [routeOf(denied.accountId), denied.accountId],
  );
  await expect(denied.access.authorizeEmailChange(denied.request)).rejects.toThrow();
  expect(await floor(denied)).toMatchObject({ minimumAuthnEpoch: '1', fenced: false });
  const revoked = await fixture();
  const raced = createEmailChangeBarrierCapabilities({
    lifecycle: revoked.lifecycle,
    proofs: revoked.proofs,
    management(proof) {
      const native = management(proof);
      return {
        async prepare(attempt) {
          const prepared = await native.prepare(attempt);
          await pool.query(
            `DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2
            AND subject_id=$2 AND action='account:manage'`,
            [routeOf(revoked.accountId), revoked.accountId],
          );
          return prepared;
        },
        authorize: native.authorize,
      };
    },
  });
  await expect(raced.authorizeEmailChange(revoked.request)).rejects.toThrow();
  expect(await floor(revoked)).toMatchObject({ minimumAuthnEpoch: '1', fenced: false });
});
