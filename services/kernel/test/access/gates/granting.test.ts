import { afterAll, beforeAll, expect, test } from 'bun:test';
import { decodeJwt } from 'jose';
import type { RegisteredPerson as Person } from '../support/registration-host.ts';

await import('reylo/register');
const { gateFixture } = await import('./gate-fixture.ts');
const { PLATFORM_RESOURCE } = await import('../../../src/access/bootstrap-governance.ts');
const { withConnection } = await import('../../../src/database/pool.ts');
const { accessCheck } = await import('../../../src/request/access.ts');
const { createDeviceAuthorizationAdmission } =
  await import('../../../src/access/gates/device-authorization-admission.ts');
const { DEVICE_AUTHORIZATION_GATE_ACTION, DEVICE_AUTHORIZATION_GATE, readExposure } =
  await import('../../../src/access/gates/catalogue.ts');
const { createProtocolSessionInvalidation } = await import('../../../src/access/auth-barriers.ts');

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
    const broad = ['access:grant', 'gate:any', group, otherGroup, 'thread:create'];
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
     WHERE partition_no = 0 AND principal_id = $1 AND command_kind = 'access.grant.revoke'
       AND idempotency_key = $2`,
    [staff.accountId, `0:${revokeKey}`],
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

test('device authorization requires a direct Global grant and revokes a verified device source at the account floor', async () => {
  const admit = createDeviceAuthorizationAdmission(pool);
  const request = (person: Person, epoch = decodeJwt(person.bearer).authn_epoch as number) => ({
    accountId: person.accountId,
    authnEpoch: epoch,
    deadline: Date.now() + 10_000,
  });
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

  const deviceProof = Object.freeze({
    accountId: recipient.accountId,
    previousEpoch: request(recipient).authnEpoch,
    reason: 'session-revocation' as const,
    deviceSessionId: 'test-launcher-session',
  });
  const createInvalidator = (protocol: 'website' | 'device') =>
    createProtocolSessionInvalidation({ pool, access, protocol, verify: (input) => input === deviceProof });
  const invalidate = createInvalidator('device');
  const boundary = () => ({ pool, deadline: Date.now() + 10_000 });
  await expect(createInvalidator('website')(deviceProof)).rejects.toThrow('Auth binding denied');
  await expect(invalidate({ ...deviceProof, accountId: staff.accountId })).rejects.toThrow('Auth binding denied');
  expect(await access.authenticate(recipient.bearer, boundary())).toMatchObject({ accountId: recipient.accountId });
  const revoked = await invalidate(deviceProof);
  expect(revoked).toMatchObject({
    accountId: recipient.accountId,
    minimumAuthnEpoch: deviceProof.previousEpoch + 1,
  });
  expect(await invalidate(deviceProof)).toEqual(revoked);
  await expect(access.authenticate(recipient.bearer, boundary())).rejects.toMatchObject({ status: 401 });
  expect(await access.authenticate(staff.bearer, boundary())).toMatchObject({ accountId: staff.accountId });
  expect(await admit(request(recipient))).toBe(false);
  expect(await admit(request(recipient, revoked.minimumAuthnEpoch))).toBe(true);
}, 60_000);
