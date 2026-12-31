import { afterAll, beforeAll, expect, test } from 'bun:test';
import { decodeJwt } from 'jose';
import { Pool } from 'pg';
import type { RegisteredPerson as Person } from '../support/registration-host.ts';

await import('reylo/register');
const { gateFixture } = await import('./gate-fixture.ts');
const { PLATFORM_RESOURCE } = await import('../../../src/access/bootstrap-governance.ts');
const { withConnection } = await import('../../../src/database/pool.ts');
const { accessCheck } = await import('../../../src/request/access.ts');
const { createDeviceAuthorizationAdmission } =
  await import('../../../src/access/gates/device-authorization-admission.ts');
const { changeVaultGrant } = await import('../../../scripts/vault-grant.ts');
const { vaultGrantorRegistration, withVaultGrantor } = await import('../../../scripts/vault-grantor.ts');
const { captureVaultGrant, captureVaultRevocation, verifyVaultRevocation } =
  await import('../../../scripts/restore/revocation.ts');
const { readVaultGeneration, vaultGenerationFor } = await import('../../../src/access/gates/vault-admission.ts');
const { configureReceiptKeys, encodeReceiptKey, receiptKeysFor } = await import('../../../src/command/receipt-key.ts');
const { vaultAccessHandler } = await import('../../../src/vault-access.ts');
const { partitionOf, routeOf } = await import('../../../src/route/route.ts');
const { DEVICE_AUTHORIZATION_GATE_ACTION, DEVICE_AUTHORIZATION_GATE, readExposure } =
  await import('../../../src/access/gates/catalogue.ts');

const gates = ['gate:any', 'gate:moderation', 'gate:support'] as const;
const group = 'gate:moderation';
const otherGroup = 'gate:support';

const fixture = gateFixture('gate-grants', 81);
const { pool, person, issue, post } = fixture;
type Resources = Awaited<ReturnType<typeof fixture.start>>;
let access: Resources['access'];
let kernel: Resources['kernel'];
let staff: Person;
let delegate: Person;
let plain: Person;
let recipient: Person;
let carrier: Person;

function grantBody(accountId: string, actions: readonly string[]) {
  return {
    resource: PLATFORM_RESOURCE,
    subject: { kind: 'account' as const, id: accountId },
    actions: [...actions],
    valid: '(,)',
  };
}

async function call(bearer: string, path: string, body: unknown) {
  const result = await post(path, bearer, body);
  return { status: result.response.status, value: result.body };
}

async function grantRows(): Promise<number> {
  const result = await pool.query('SELECT count(*)::int AS n FROM access.resource_grant');
  return result.rows[0].n as number;
}

async function expectDenied(bearer: string, accountId: string, actions: readonly string[]) {
  const before = await grantRows();
  const result = await call(bearer, '/v1/grants', grantBody(accountId, actions));
  expect({ status: result.status, body: result.value }).toMatchObject({ status: 403 });
  expect(result.value).not.toHaveProperty('grant');
  expect(await grantRows()).toBe(before);
}

async function expectGranted(bearer: string, accountId: string, actions: readonly string[]) {
  const result = await call(bearer, '/v1/grants', grantBody(accountId, actions));
  expect({ status: result.status, body: result.value }).toEqual({
    status: 201,
    body: { grant: grantBody(accountId, actions) },
  });
  return result;
}

/** The installed formula's answer for one direct action at this transaction's T. */
async function formula(bearer: string, action: string): Promise<{ allowed: boolean; at: string }> {
  const deadline = Date.now() + 10_000;
  const actor = await access.authenticate(bearer, { pool, deadline });
  const check = await accessCheck(access, actor, action, PLATFORM_RESOURCE, { pool, deadline });
  return withConnection(pool, async (client) => {
    await client.query('BEGIN');
    try {
      const at = (await client.query('SELECT transaction_timestamp()::text AS at')).rows[0].at as string;
      return { allowed: await check(client), at };
    } finally {
      await client.query('ROLLBACK');
    }
  });
}

beforeAll(
  async () => {
    const broad = ['access:grant', 'gate:any', group, otherGroup, 'thread:create', 'gate:vault'];
    ({ kernel, access } = await fixture.start(broad, { gates }));
    // Staff can administer the group using gate:any despite not requesting that specific scope.
    staff = await person('gate_staff', ['access:grant', 'gate:any', 'thread:create']);
    delegate = await person('gate_delegate');
    plain = await person('gate_plain');
    recipient = await person('gate_recipient');
    carrier = await person('gate_carrier');
    await fixture.bootstrap(staff.accountId);
  },
  4 * 120_000 + 60_000,
);

afterAll(fixture.close, 60_000);

test('platform gates are granted and revoked through the ordinary grant routes', async () => {
  // A direct access:grant holding alone cannot grant either gate action.
  const beforePlainGrant = await grantRows();
  await expectGranted(staff.bearer, plain.accountId, ['access:grant']);
  expect(await grantRows()).toBe(beforePlainGrant + 1);
  expect(await formula(plain.bearer, 'access:grant')).toMatchObject({ allowed: true });
  await expectDenied(plain.bearer, recipient.accountId, [group]);
  await expectDenied(plain.bearer, carrier.accountId, ['gate:any']);

  // Bootstrap governance carries gate:any. It covers group grant administration,
  // while permission evaluation still treats the covering action as exact.
  expect(await formula(staff.bearer, 'gate:any')).toMatchObject({ allowed: true });
  // The formula does not treat gate:any as the group, even when the token names that group.
  const staffGroup = await issue(staff.email, ['access:grant', 'gate:any', group]);
  expect(await formula(staffGroup, group)).toMatchObject({ allowed: false });

  await expectGranted(staff.bearer, recipient.accountId, [group]);
  const granted = await formula(recipient.bearer, group);
  expect(granted.allowed).toBe(true);
  await expectDenied(staff.bearer, recipient.accountId, ['thread:create']);

  await expectGranted(staff.bearer, delegate.accountId, ['access:grant', group]);

  // One group's gate plus access:grant grants that gate and no other.
  await expectGranted(delegate.bearer, carrier.accountId, [group]);
  expect(await formula(carrier.bearer, group)).toMatchObject({ allowed: true });
  await expectDenied(delegate.bearer, carrier.accountId, [otherGroup]);
  await expectDenied(delegate.bearer, carrier.accountId, ['gate:any']);
  await expectDenied(delegate.bearer, carrier.accountId, ['thread:create']);

  // access:grant without the gate cannot grant it, and cannot grant gate:any.
  await expectDenied(plain.bearer, recipient.accountId, [group]);
  await expectDenied(plain.bearer, recipient.accountId, ['gate:any']);

  // A holder of gate:any can grant gate:any. The delegate, who lacks it, cannot.
  await expectGranted(staff.bearer, carrier.accountId, ['gate:any']);
  expect(await formula(carrier.bearer, 'gate:any')).toMatchObject({ allowed: true });
  await expectDenied(delegate.bearer, plain.accountId, ['gate:any']);

  const revokeKey = Bun.randomUUIDv7();
  const revoked = await kernel.handle(
    new Request('http://kernel.test/v1/grants:revoke', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${staff.bearer}`,
        'content-type': 'application/json',
        'idempotency-key': JSON.stringify(revokeKey),
      },
      body: JSON.stringify(grantBody(recipient.accountId, [group])),
    }),
  );
  expect(revoked.status).toBe(200);
  const receipt = await pool.query(
    `SELECT created_at::text AS at FROM core.receipt
     WHERE partition_no = 0 AND principal_kind = 'account' AND principal_id = $1
       AND command_kind = 'access.grant.revoke' AND idempotency_key = $2`,
    [
      staff.accountId,
      encodeReceiptKey(
        receiptKeysFor(pool),
        'access.grant.revoke',
        { kind: 'account', id: staff.accountId },
        `0:${revokeKey}`,
      ),
    ],
  );
  const ended = await formula(recipient.bearer, group);
  const order = await pool.query('SELECT $1::timestamptz >= $2::timestamptz AS at_revoke', [
    ended.at,
    receipt.rows[0].at,
  ]);
  const afterGrant = await pool.query('SELECT $1::timestamptz >= $2::timestamptz AS later', [ended.at, granted.at]);
  expect(ended.allowed).toBe(false);
  expect(order.rows[0].at_revoke).toBe(true);
  expect(afterGrant.rows[0].later).toBe(true);
  const still = await pool.query(
    `SELECT count(*)::int AS n FROM access.resource_grant
     WHERE route = $1 AND resource_id = $2 AND subject_id = $3 AND action = $4 AND valid @> $5::timestamptz`,
    [PLATFORM_RESOURCE.route, PLATFORM_RESOURCE.id, recipient.accountId, group, ended.at],
  );
  expect(still.rows[0].n).toBe(0);
}, 60_000);

test('ordinary Global delegation cannot extend Platform Agent to groups or automated accounts', async () => {
  const body = grantBody(recipient.accountId, ['gate:platform_agent']);
  for (const subject of [
    { kind: 'active_accounts' },
    { kind: 'organization', id: recipient.accountId, role: 'member' },
  ])
    expect(await call(staff.bearer, '/v1/grants', { ...body, subject })).toMatchObject({ status: 403 });

  const automated = await person('gate_automated');
  await pool.query('UPDATE access.account SET operator_account_id=$3 WHERE route=$1 AND account_id=$2', [
    routeOf(automated.accountId),
    automated.accountId,
    staff.accountId,
  ]);
  await expectDenied(staff.bearer, automated.accountId, ['gate:platform_agent']);
  await expectGranted(staff.bearer, automated.accountId, ['gate:economy']);
}, 60_000);

test('only Library requires the direct device grant, both clients require the live human epoch', async () => {
  const admit = createDeviceAuthorizationAdmission(pool);
  const request = (person: Person, epoch = decodeJwt(person.bearer).authn_epoch as number) => ({
    clientId: 'rezics-library' as const,
    accountId: person.accountId,
    authnEpoch: epoch,
    deadline: Date.now() + 10_000,
  });
  expect(await admit({ ...request(recipient), clientId: 'rezics-personal-agent' })).toBe(true);
  expect(
    await admit({ ...request(recipient, request(recipient).authnEpoch + 1), clientId: 'rezics-personal-agent' }),
  ).toBe(false);
  expect((await readExposure(pool, DEVICE_AUTHORIZATION_GATE, new Date(), Date.now() + 10_000)).open).toBe(false);
  expect(await admit(request(staff))).toBe(false);
  expect(await admit(request(recipient))).toBe(false);
  expect(
    await call(staff.bearer, '/v1/grants', {
      ...grantBody(recipient.accountId, [DEVICE_AUTHORIZATION_GATE_ACTION]),
      subject: { kind: 'active_accounts' },
    }),
  ).toMatchObject({ status: 403 });
  await expectGranted(staff.bearer, recipient.accountId, [DEVICE_AUTHORIZATION_GATE_ACTION]);
  expect(await admit(request(recipient))).toBe(true);
  expect(await admit(request(recipient, request(recipient).authnEpoch + 1))).toBe(false);
  expect(await admit(request(staff))).toBe(false);

  expect(
    await call(staff.bearer, '/v1/grants:revoke', grantBody(recipient.accountId, [DEVICE_AUTHORIZATION_GATE_ACTION])),
  ).toMatchObject({ status: 200 });
  expect(await admit(request(recipient))).toBe(false);
  await expectGranted(staff.bearer, recipient.accountId, [DEVICE_AUTHORIZATION_GATE_ACTION]);
  expect(await admit(request(recipient))).toBe(true);

  const boundary = () => ({ pool, deadline: Date.now() + 10_000 });
  expect(await access.authenticate(recipient.bearer, boundary())).toMatchObject({ accountId: recipient.accountId });
  expect(await access.authenticate(staff.bearer, boundary())).toMatchObject({ accountId: staff.accountId });
}, 60_000);

test('Vault fences earlier pairings after regrant or an account reset', async () => {
  const issuer = await fixture.registerClient(vaultGrantorRegistration);
  const target = await person('gate_vault', ['gate:vault']);
  const secret = Buffer.alloc(32, 7).toString('base64url');
  const handle = vaultAccessHandler(secret, (account, deadline) => readVaultGeneration(pool, account, deadline));
  const request = (account: string, token = secret) =>
    new Request('http://platform/internal/vault/access', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ account }),
    });
  const generation = async () => {
    const response = await handle(request(target.accountId));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { generation: string };
    expect(body).toEqual({ generation: expect.any(String) });
    return body.generation;
  };
  expect((await handle(request(staff.accountId))).status).toBe(403);
  expect(
    await call(staff.bearer, '/v1/grants', {
      ...grantBody(target.accountId, ['gate:vault']),
      subject: { kind: 'active_accounts' },
    }),
  ).toMatchObject({ status: 403 });
  const beforeReset = await withVaultGrantor(
    fixture.auth.issuer,
    staff.accountId,
    issuer.password,
    async (bearer) => {
      const change = (operation: 'grant' | 'revoke', key = Bun.randomUUIDv7()) =>
        changeVaultGrant(pool, bearer, operation, target.accountId, key, fixture.auth);
      const key = Bun.randomUUIDv7();
      await change('grant', key);
      expect((await handle(request(target.accountId, 'wrong'))).status).toBe(401);
      expect((await vaultAccessHandler(secret, undefined)(request(target.accountId))).status).toBe(503);
      const first = await generation();
      expect((await change('grant', key)).replayed).toBe(true);
      expect(await generation()).toBe(first);
      const capture = await captureVaultGrant(pool, staff.accountId, target.accountId);
      await change('revoke', capture.grantTransactionId);
      const revoked = await captureVaultRevocation(pool, capture);
      expect((await handle(request(target.accountId))).status).toBe(403);
      await change('grant');
      await expect(verifyVaultRevocation(pool, revoked)).rejects.toThrow('grant still active');
      const second = await generation();
      expect(second).not.toBe(first);
      await changeVaultGrant(pool, target.bearer, 'revoke', target.accountId, Bun.randomUUIDv7(), fixture.auth);
      expect((await handle(request(target.accountId))).status).toBe(403);
      await change('grant');
      return generation();
    },
    issuer.send,
  );
  const recipientKey = [routeOf(target.accountId), target.accountId];
  await pool.query('UPDATE access.account SET authn_fenced = true WHERE route = $1 AND account_id = $2', recipientKey);
  expect((await handle(request(target.accountId))).status).toBe(403);
  await pool.query(
    `UPDATE access.account SET authn_fenced = false, minimum_authn_epoch = minimum_authn_epoch + 1
     WHERE route = $1 AND account_id = $2`,
    recipientKey,
  );
  expect(await generation()).not.toBe(beforeReset);
}, 60_000);

test('restore requires the original post-capture Vault revoke for the same active reader', async () => {
  const issuer = await fixture.registerClient(vaultGrantorRegistration);
  const reader = await person('vault_rehearsal', ['gate:vault']);
  const readerId = reader.accountId;
  const recovery = new Pool({
    connectionString: process.env.DATABASE_URL!,
    options: '-c default_transaction_read_only=on',
    max: 1,
  });
  try {
    // Recovery must find the exact retained token even after the active receipt key changes.
    const keys = new Map([[2, new Uint8Array(32).fill(23)]]);
    configureReceiptKeys(recovery, { current: 2, keys });
    const evidence = await withVaultGrantor(
      fixture.auth.issuer,
      staff.accountId,
      issuer.password,
      async (bearer) => {
        const grant = await changeVaultGrant(pool, bearer, 'grant', readerId, Bun.randomUUIDv7(), fixture.auth);
        const capture = await captureVaultGrant(pool, staff.accountId, readerId);
        expect(capture.grantTransactionId).toBe(grant.transactionId);
        expect(capture.generation).toBe(await readVaultGeneration(pool, readerId, Date.now() + 10_000));
        await expect(captureVaultRevocation(recovery, capture)).rejects.toThrow('Unverified post-capture');
        const revoked = await changeVaultGrant(
          pool,
          bearer,
          'revoke',
          readerId,
          capture.grantTransactionId,
          fixture.auth,
        );
        const original = await captureVaultRevocation(pool, capture);
        expect(original.transactionId).toBe(revoked.transactionId);
        expect(await readVaultGeneration(pool, readerId, Date.now() + 10_000)).toBeNull();
        await expect(verifyVaultRevocation(recovery, original)).rejects.toThrow('Unverified post-capture');
        configureReceiptKeys(recovery, { current: 2, keys: new Map([...keys, ...receiptKeysFor(pool).keys]) });
        await verifyVaultRevocation(recovery, original);

        // A null read and a genuine receipt for somebody else cannot establish revocation.
        const other = {
          ...capture,
          readerId: plain.accountId,
          generation: vaultGenerationFor(plain.accountId, capture.grantTransactionId, capture.minimumAuthnEpoch),
        };
        await expect(verifyVaultRevocation(recovery, { ...original, capture: other })).rejects.toThrow(
          'Unverified post-capture',
        );
        await expect(captureVaultRevocation(recovery, { ...capture, position: original.position })).rejects.toThrow(
          'Unverified post-capture',
        );
        for (const change of [
          { storedKey: 'different' },
          { requestDigest: capture.generation },
          { transactionId: grant.transactionId },
          { epoch: original.epoch + 1 },
          { position: capture.position },
        ]) {
          await expect(verifyVaultRevocation(recovery, { ...original, ...change })).rejects.toThrow(
            'differs from the source',
          );
        }

        return original;
      },
      issuer.send,
    );
    const route = routeOf(readerId)!;
    const home = partitionOf(route);
    await pool.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [home]);
    try {
      await expect(verifyVaultRevocation(recovery, evidence)).rejects.toThrow();
    } finally {
      await pool.query("UPDATE core.partition SET write_state='active' WHERE partition_no=$1", [home]);
    }
    const key = [route, readerId];
    await pool.query('UPDATE access.account SET authn_fenced = true WHERE route = $1 AND account_id = $2', key);
    await expect(verifyVaultRevocation(recovery, evidence)).rejects.toThrow('Vault reader changed');
    await pool.query(
      `UPDATE access.account SET authn_fenced = false, minimum_authn_epoch = minimum_authn_epoch + 1
       WHERE route = $1 AND account_id = $2`,
      key,
    );
    await expect(verifyVaultRevocation(recovery, evidence)).rejects.toThrow('Vault reader changed');
  } finally {
    await recovery.end();
  }
}, 60_000);
