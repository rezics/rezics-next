import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { suspendAccount } from '../support/native-suspension-driver.ts';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import { createCredentialCapability } from '../../src/access/auth-credential-capability.ts';
import { credentialWorkflowApprovals, createWorkflowApprovals } from '../../src/access/workflow-approvals.ts';
import {
  type CredentialEffectBinding,
  type CredentialAuthorizationInput,
  type CredentialEffectAuthorization,
} from '@rezics/auth';
import type { Pool, PoolClient } from 'pg';
import { createLifecycleInternals } from '../../src/access/lifecycle.ts';
import { readAccount } from '../../src/access/account-data.ts';
import { operatorFixture } from './support/operator-fixture.ts';

async function fixture(pool: Pool, authPool: Pool, url: string) {
  let capability: ReturnType<typeof createCredentialCapability>;
  let verified: CredentialEffectBinding;
  let pending: Omit<CredentialAuthorizationInput, 'human'>;
  let result: { authorization: CredentialEffectAuthorization };
  const operator = await operatorFixture(pool, authPool, url, {
    async consumeAuthorization(input) {
      result = await capability.consumeAuthAuthorization({ ...pending, human: input.human });
      // Stop before Auth writes: these tests prove kernel checks only.
      throw new Error('kernel-test-complete');
    },
  });
  const { actions, access, operators, referenceKeys, service, key, context, request, publicJwk } = operator;
  const approvals = createWorkflowApprovals({ pool, access, actions, referenceKeys });
  capability = createCredentialCapability({
    pool,
    access,
    operators,
    workflowApprovals: approvals,
    referenceKeys,
    accessTokenForProof: (proof) => service.internal.accessTokenForProof(proof),
    // Trusted host closure for a single staged effect. No caller digest establishes provenance.
    verifyCredentialEffect: async () => structuredClone(verified),
  });
  return {
    stage(subjectAccountId: string, actingHumanId: string, purpose: CredentialEffectBinding['purpose'] = 'add-key') {
      verified = {
        operationKey: key(),
        effectReference: key(),
        effectDigest: 'a'.repeat(64),
        subjectAccountId,
        purpose,
        actingHumanId,
        clientId: 'operator-web',
        scopes: ['account:manage'],
        credentialRowId: purpose === 'add-key' ? null : 'selected-row',
        credentialRowVersion: purpose === 'add-key' ? null : '1',
      };
      return structuredClone(verified);
    },
    verifyAs(binding: CredentialEffectBinding) {
      verified = structuredClone(binding);
    },
    async approve(headers: Headers, binding: CredentialEffectBinding) {
      const ctx = await context(headers);
      const current = await readAccount(pool, routeOf(binding.subjectAccountId)!, binding.subjectAccountId);
      if (current!.operatorAccountId) {
        const outcome = await operators.authorizeOpening(ctx, {
          operatorAccountId: current!.operatorAccountId,
          subjectAccountId: binding.subjectAccountId,
          purpose: 'credential-management',
          key: key(),
          credential: binding,
        });
        return {
          reference: capability.createOpeningReference({
            kind: 'operator-opening',
            operationKey: binding.operationKey,
            effectReference: binding.effectReference,
            effectDigest: binding.effectDigest,
            subjectAccountId: binding.subjectAccountId,
            purpose: binding.purpose,
            operatorAccountId: current!.operatorAccountId,
            receiptId: outcome.value.receiptId,
          }),
          expiresAt: outcome.value.expiresAt,
          receiptId: outcome.value.receiptId,
        };
      }
      const token = (await (await request('/token', {}, headers)).json()) as { access_token: string };
      const approval = await credentialWorkflowApprovals(approvals).approveCredential(token.access_token, binding, {
        pool,
        deadline: Date.now() + 3000,
      });
      return {
        reference: capability.createOpeningReference({
          kind: 'workflow-approval',
          operationKey: binding.operationKey,
          effectReference: binding.effectReference,
          effectDigest: binding.effectDigest,
          subjectAccountId: binding.subjectAccountId,
          purpose: binding.purpose,
          reference: approval.reference,
        }),
        expiresAt: approval.expiresAt,
        receiptId: '',
      };
    },
    async consume(reference: string, binding: CredentialEffectBinding, headers: Headers) {
      pending = {
        authorization: reference,
        subjectAccountId: binding.subjectAccountId,
        purpose: binding.purpose,
        operationKey: binding.operationKey,
        effectReference: binding.effectReference,
      };
      const kid = key();
      const staged = await service.internal.stageCredentialEffect({
        key: key(),
        subjectAccountId: binding.subjectAccountId,
        headers,
        credential: { kind: 'key', kid, publicJwk: { ...publicJwk, kid } },
      });
      try {
        await service.internal.applyCredentialEffect({
          authorization: reference,
          effectRef: staged.effectRef,
          key: staged.key,
          subjectAccountId: binding.subjectAccountId,
          headers,
        });
      } catch (error) {
        if (!(error instanceof Error) || error.message !== 'kernel-test-complete') throw error;
      }
      return result;
    },
    ...operator,
    capability,
  };
}

let db: GrowthDatabase;
let f: Awaited<ReturnType<typeof fixture>>;
let human: string;
let subject: string;
let headers: Headers;
beforeAll(async () => {
  db = await openGrowthDatabase();
  process.env.KERNEL_RECEIPT_KEYS ??= workerTestEnv().KERNEL_RECEIPT_KEYS!;
  configureTestReceiptKeys(db.pool);
  db.pool.options.max = 1;
  f = await fixture(db.pool, db.openPool({ max: 2 }), db.url);
  human = await f.person();
  subject = await f.automate(human);
  headers = await f.login(human);
});
afterAll(async () => db?.close());

test('operator credential opening binds one purpose operation key and Auth commitment and a broad opening alone fails', async () => {
  const binding = f.stage(subject, human);
  const broad = await f.opening(headers, human, subject, 'credential-management');
  const ref = f.capability.createOpeningReference({
    kind: 'operator-opening',
    operationKey: binding.operationKey,
    effectReference: binding.effectReference,
    effectDigest: binding.effectDigest,
    subjectAccountId: subject,
    purpose: binding.purpose,
    operatorAccountId: human,
    receiptId: broad.outcome.value.receiptId,
  });
  await expect(f.consume(ref, binding, headers)).rejects.toThrow();
  await expect(
    db.admin.query(
      `UPDATE access.operator_opening_receipt
       SET credential_operation_key=$4,credential_effect_reference=$5,credential_effect_digest=$6
       WHERE route=$1 AND operator_account_id=$2 AND receipt_id=$3`,
      [
        routeOf(human)!,
        human,
        broad.outcome.value.receiptId,
        binding.operationKey,
        binding.effectReference,
        binding.effectDigest,
      ],
    ),
  ).rejects.toThrow('credential_binding_closed');
  const exact = await f.approve(headers, binding);
  for (const patch of [
    { purpose: 'remove-key' as const },
    { operationKey: f.key() },
    { effectReference: f.key() },
    { effectDigest: 'b'.repeat(64) },
  ]) {
    f.verifyAs({ ...binding, ...patch });
    await expect(f.consume(exact.reference, { ...binding, ...patch }, headers)).rejects.toThrow();
  }
  f.verifyAs(binding);
  const consumed = await f.consume(exact.reference, binding, headers);
  expect(consumed.authorization).toMatchObject({
    purpose: 'add-key',
    operationKey: binding.operationKey,
    effectDigest: binding.effectDigest,
  });
  await expect(f.consume(exact.reference, binding, headers)).rejects.toThrow();
});

test('own human credential approval uses account manage through the formula and is consumed once within 60 seconds', async () => {
  const binding = f.stage(human, human);
  const opening = await f.approve(headers, binding);
  expect(Date.parse(opening.expiresAt) - Date.now()).toBeLessThanOrEqual(60000);
  const consumed = await f.consume(opening.reference, binding, headers);
  expect(consumed.authorization.operatorAccountId).toBeNull();
  await expect(f.consume(opening.reference, binding, headers)).rejects.toThrow();
  const next = f.stage(human, human);
  const approval = await f.approve(headers, next);
  await db.admin.query(
    "DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND action='account:manage'",
    [routeOf(human)!, human],
  );
  await expect(f.consume(approval.reference, next, headers)).rejects.toThrow();
  await expect(f.approve(headers, next)).rejects.toThrow();
  await f.operators.provisionManagementDefaults({ operatorAccountId: human, key: f.key() });
  const noScope = await f.login(human, ['read']);
  await expect(f.approve(noScope, next)).rejects.toThrow();
  const denied = await f.approve(headers, next);
  await db.admin.query(
    `INSERT INTO access.resource_denial
      (route,resource_id,subject_id,subject_role,action,reason,valid,transaction_id)
     VALUES ($1,$2,$2,'','account:manage','resource','(,)',$2)`,
    [routeOf(human)!, human],
  );
  await expect(f.consume(denied.reference, next, headers)).rejects.toThrow();
  await db.admin.query('DELETE FROM access.resource_denial WHERE route=$1 AND resource_id=$2', [
    routeOf(human)!,
    human,
  ]);
});

test('every consume rechecks formula state fence floor and operator relation', async () => {
  for (const [target, change] of [
    ['human', "state='suspended'"],
    ['subject', 'authn_fenced=true'],
    ['subject', 'minimum_authn_epoch=2'],
  ]) {
    const h = await f.person();
    const s = await f.automate(h);
    const cookie = await f.login(h);
    const binding = f.stage(s, h);
    const opening = await f.approve(cookie, binding);
    const id = target === 'human' ? h : s;
    if (change === "state='suspended'") await suspendAccount(db.admin, id);
    else
      await db.admin.query(`UPDATE access.account SET ${change} WHERE route=$1 AND account_id=$2`, [routeOf(id)!, id]);
    await expect(f.consume(opening.reference, binding, cookie)).rejects.toThrow();
  }
  {
    const h = await f.person();
    const s = await f.automate(h);
    const cookie = await f.login(h);
    const binding = f.stage(s, h);
    const opening = await f.approve(cookie, binding);
    const other = await f.person();
    const held = await f.operators.reserveResponsibility({
      operatorAccountId: other,
      subjectAccountId: s,
      key: f.key(),
    });
    await f.operators.recordOperatorRelation({
      ...held.value,
      expectedOperatorAccountId: h,
      expectedVersion: '1',
      key: f.key(),
    });
    await expect(f.consume(opening.reference, binding, cookie)).rejects.toThrow();
  }
  const binding = f.stage(subject, human);
  const opening = await f.approve(headers, binding);
  await db.admin.query(
    "UPDATE access.operator_opening_receipt SET expires_at=clock_timestamp()-interval '1 second' WHERE route=$1 AND operator_account_id=$2 AND receipt_id=$3",
    [routeOf(human)!, human, opening.receiptId],
  );
  await expect(f.consume(opening.reference, binding, headers)).rejects.toThrow();
});

test('credential floor hook requires an exact committed floor receipt', async () => {
  const h = await f.person();
  const s = await f.automate(h);
  const cookie = await f.login(h);
  const binding = f.stage(s, h, 'remove-key');
  const opening = await f.approve(cookie, binding);
  const { authorization } = await f.consume(opening.reference, binding, cookie);
  const input = {
    stage: binding,
    consumedOpening: authorization,
    expectedPreviousFloor: 1,
    key: binding.operationKey,
    purpose: binding.purpose,
  };
  await expect(
    f.capability.advanceCredentialFloor({
      ...input,
      consumedOpening: { ...authorization, receiptId: newId(routeOf(h)!) },
    }),
  ).rejects.toThrow();
  await expect(f.capability.advanceCredentialFloor({ ...input, key: f.key() })).rejects.toThrow();
  const receipt = await f.capability.advanceCredentialFloor(input);
  expect(receipt).toMatchObject({
    accountId: s,
    minimumAuthnEpoch: 2,
    previousFloor: 1,
    openingReceiptId: authorization.receiptId,
    fenced: false,
  });
  expect(await f.capability.advanceCredentialFloor(input)).toEqual(receipt);
  const row = (
    await db.admin.query(
      'SELECT minimum_authn_epoch,authn_fenced FROM access.account WHERE route=$1 AND account_id=$2',
      [routeOf(s)!, s],
    )
  ).rows[0];
  expect(Number(row.minimum_authn_epoch)).toBe(2);
  expect(row.authn_fenced).toBe(false);
  await db.admin.query(
    'DELETE FROM access.credential_floor_receipt WHERE route=$1 AND account_id=$2 AND opening_receipt_id=$3',
    [routeOf(s)!, s, authorization.receiptId],
  );
  await expect(f.capability.advanceCredentialFloor(input)).rejects.toThrow();

  const person = await f.person();
  const ownCookie = await f.login(person);
  const ownBinding = f.stage(person, person, 'remove-password');
  const ownApproval = await f.approve(ownCookie, ownBinding);
  const own = await f.consume(ownApproval.reference, ownBinding, ownCookie);
  const ownInput = {
    stage: ownBinding,
    consumedOpening: own.authorization,
    expectedPreviousFloor: 1,
    key: ownBinding.operationKey,
    purpose: ownBinding.purpose,
  };
  const ownReceipt = await f.capability.advanceCredentialFloor(ownInput);
  expect(ownReceipt.minimumAuthnEpoch).toBe(2);
  expect(await f.capability.advanceCredentialFloor(ownInput)).toEqual(ownReceipt);
  await db.admin.query(
    "DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND action='account:manage'",
    [routeOf(person)!, person],
  );
  await expect(f.capability.advanceCredentialFloor(ownInput)).rejects.toThrow();
  await f.operators.provisionManagementDefaults({ operatorAccountId: person, key: f.key() });
  const authenticatedAgain = await f.login(person);
  await expect(f.approve(authenticatedAgain, { ...ownBinding, effectDigest: 'b'.repeat(64) })).rejects.toThrow();
  const resumed = await f.approve(authenticatedAgain, ownBinding);
  expect((await f.consume(resumed.reference, ownBinding, authenticatedAgain)).authorization.subjectEpoch).toBe(2);
});

test('legacy unbound credential inputs fail unavailable before any I/O in both capabilities', async () => {
  const input = { purpose: 'add-key' as const, authorization: 'legacy', subjectAccountId: subject, human: {} as never };
  await expect(f.capability.consumeAuthAuthorization(input as never)).rejects.toThrow('unavailable');
  await expect(f.session.consumeAuthAuthorization(input as never)).rejects.toThrow('unavailable');
});

test('lost committed credential consumption acknowledgement leaves the opening spent', async () => {
  const binding = f.stage(subject, human);
  const opening = await f.approve(headers, binding);
  let target: PoolClient | undefined;
  let lost = false;
  const client = await db.pool.connect();
  const query = client.query.bind(client);
  client.query = ((...args: Parameters<typeof query>) => {
    const raw = args[0] as string | { text: string };
    const sql = typeof raw === 'string' ? raw : raw.text;
    if (sql.includes('UPDATE access.operator_opening_receipt')) target = client;
    const value = (query as (...args: unknown[]) => Promise<unknown>)(...args);
    return client === target && sql === 'COMMIT' && !lost
      ? value.then(() => {
          lost = true;
          throw new Error('lost acknowledgement');
        })
      : value;
  }) as typeof client.query;
  client.release();
  try {
    await expect(f.consume(opening.reference, binding, headers)).rejects.toThrow();
  } finally {
    client.query = query;
  }
  expect(lost).toBe(true);
  expect(
    (
      await db.admin.query(
        'SELECT consumed_at FROM access.operator_opening_receipt WHERE route=$1 AND operator_account_id=$2 AND receipt_id=$3',
        [routeOf(human)!, human, opening.receiptId],
      )
    ).rows[0].consumed_at,
  ).not.toBeNull();
  await expect(f.consume(opening.reference, binding, headers)).rejects.toThrow();
});

test('activation grants self account manage to persons only', async () => {
  const id = newId(0x9300);
  const handle = `activation_${f.key().replaceAll('-', '_')}`;
  const claim = await f.internal.reserveHandle({ accountId: id, handle, key: f.key() });
  await f.internal.createPending({ accountId: id, handle, reservationId: claim.value.reservationId, key: f.key() });
  const proof = { accountId: id, registrationId: claim.value.reservationId, authIdentityId: id, authnEpoch: 1 };
  const internal = createLifecycleInternals({
    pool: db.pool,
    routeKey: new Uint8Array(32).fill(32),
    provisioningEvidence: async () => proof,
    recoveryEvidence: async () => null,
  });
  await internal.activate({ accountId: id, key: f.key(), evidence: {} });
  const grants = await db.admin.query(
    "SELECT action FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$2 AND subject_role='' AND action='account:manage'",
    [routeOf(id)!, id],
  );
  expect(grants.rows).toEqual([{ action: 'account:manage' }]);
  const automated = newId(0x9301);
  const held = await f.operators.reserveResponsibility({
    operatorAccountId: human,
    subjectAccountId: automated,
    key: f.key(),
  });
  const autoHandle = `automated_${f.key().replaceAll('-', '_')}`;
  const registration = await f.internal.reserveHandle({ accountId: automated, handle: autoHandle, key: f.key() });
  await f.internal.createPending({
    accountId: automated,
    handle: autoHandle,
    reservationId: registration.value.reservationId,
    key: f.key(),
  });
  await f.operators.recordOperatorRelation({
    ...held.value,
    expectedOperatorAccountId: null,
    expectedVersion: '0',
    key: f.key(),
  });
  const autoProof = {
    accountId: automated,
    registrationId: registration.value.reservationId,
    authIdentityId: automated,
    authnEpoch: 1,
  };
  const autoInternal = createLifecycleInternals({
    pool: db.pool,
    routeKey: new Uint8Array(32).fill(32),
    provisioningEvidence: async () => autoProof,
    recoveryEvidence: async () => null,
  });
  await autoInternal.activate({ accountId: automated, key: f.key(), evidence: {} });
  expect(
    (
      await db.admin.query(
        "SELECT action FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$2 AND subject_role='' AND action='account:manage'",
        [routeOf(automated)!, automated],
      )
    ).rows,
  ).toEqual([]);
  const organization = newId(0x9310);
  const owner = await f.internal.reserveCoordination({
    accountId: human,
    relatedAccountId: organization,
    purpose: 'membership',
    key: f.key(),
  });
  await f.internal.createOrganization({
    organizationId: organization,
    ownerAccountId: human,
    ownerReservationId: owner.value.reservationId,
    key: f.key(),
  });
  expect(
    (
      await db.admin.query(
        "SELECT action FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$2 AND subject_role='' AND action='account:manage'",
        [routeOf(organization)!, organization],
      )
    ).rows,
  ).toEqual([]);
});

test('native bindings install the credential capability beside the unchanged session capability', async () => {
  const { createNativeAccountBindings } = await import('../../src/access/native-account-bindings.ts');
  const bindings = createNativeAccountBindings({
    pool: db.pool,
    access: f.access,
    actions: new Map([['account:manage', { anonymous: false }]]),
    routeKey: new Uint8Array(32).fill(32),
    referenceKeys: f.referenceKeys,
    auth: () => f.service,
    proofs: {
      provisioning: { resolve: async () => null } as never,
      barriers: { verify: async () => null } as never,
      workflow: {
        recordPending: async () => {},
        pendingReference: async () => null,
        provisioningEvidence: async () => null,
      },
    },
  });
  expect(typeof bindings.trustedAccess.advanceCredentialFloor).toBe('function');
  await expect(
    bindings.trustedAccess.consumeAuthorization!({
      purpose: 'add-key',
      authorization: 'legacy',
      subjectAccountId: subject,
      human: {} as never,
    } as never),
  ).rejects.toThrow('unavailable');
});
