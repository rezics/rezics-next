import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test';
import { decodeJwt, importJWK, SignJWT } from 'jose';
import { authoritativeTimeValue } from '../../src/command/command.ts';
import { createGrantCommands } from '../../src/access/grant-commands.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { actionCatalogue } from '../../src/http/request.ts';
import { bootstrapGovernance, PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { ACCESS_EVENTS } from '../../src/access/events.ts';
import { EVENT_TYPES } from '../../src/events/log.ts';
import { Value } from 'typebox/value';
import { readPublicAccount } from '../../src/access/public-identity.ts';
import { suspensionFixture } from './support/suspension-fixture.ts';

const fixture = suspensionFixture('suspension');
const { person, issue, call, context, effects, account } = fixture;
type Resources = Awaited<ReturnType<typeof fixture.start>>;
let db: Resources['db'];
let access: Resources['access'];
let lifecycle: Resources['lifecycle'];
let kernel: Resources['kernel'];
let signingKey: Resources['signingKey'];
let root: Awaited<ReturnType<typeof person>>;
let grantor: typeof root;
let recipient: typeof root;
let grants: ReturnType<typeof createGrantCommands>;
// Auth provisioning has a 120 s command budget; each of three registrations
// waits up to 30 s for pending, credential and activation.
const setupTimeout = 120_000 + 3 * 3 * 30_000;
const inputFor = (accountId: string, actions = ['account:suspend']) => ({
  resource: PLATFORM_RESOURCE,
  subject: { kind: 'account' as const, id: accountId },
  actions,
  valid: '(,)',
});

beforeAll(async () => {
  ({ db, access, lifecycle, kernel, signingKey } = await fixture.start());
  grants = createGrantCommands({ pool: db.pool, access, managementAction: 'access:grant' });
  root = await person('grant_root');
  grantor = await person('grant_grantor');
  recipient = await person('grant_recipient');
  await bootstrapGovernance(db.pool, root.accountId);
}, setupTimeout);
afterAll(fixture.close);

const pathFor = (accountId: string) => `/v1/accounts/${accountId}:suspend`;

test('native Auth and mounted platform suspension commit the real terminal state and revoke cached actors', async () => {
  expect(actionCatalogue(kernel).get('account:suspend')).toEqual({ anonymous: false });
  const mounted = kernel.routes.filter((route) => route.path === '/v1/accounts/:accountId/$suspend');
  expect(mounted).toHaveLength(1);
  expect(mounted[0]!.hooks.detail).toMatchObject({
    operationId: 'account.suspend',
    'x-action': 'account:suspend',
    'x-rate-limit': { family: 'write', units: 1 },
    security: [{ bearerAuth: [] }],
  });
  const target = await person('suspend_target');
  await grants.create(await context(root.bearer), {
    ...inputFor(target.accountId, ['account:suspend']),
    key: Bun.randomUUIDv7(),
  });
  const cached = await context(target.bearer);
  const { createSuspensionCommands } = await import('../../src/access/suspension.ts');
  const commands = createSuspensionCommands({ pool: db.pool, access, clock: () => new Date(fixture.now) });
  const victim = await person('cached_victim');
  const cachedInput = { accountId: victim.accountId, key: Bun.randomUUIDv7() };
  expect((await commands.suspend(cached, cachedInput)).replayed).toBe(false);
  const before = await account(target.accountId);
  const key = Bun.randomUUIDv7();
  const reason = 'private moderation evidence';
  const result = await call(root.bearer, pathFor(target.accountId), { reason }, key);
  expect(result.response.status).toBe(200);
  expect(Object.keys(result.value)).toEqual(['suspension']);
  const after = await account(target.accountId);
  expect(after).toMatchObject({
    state: 'suspended',
    minimum_authn_epoch: String(Number(before.minimum_authn_epoch) + 1),
    authn_fenced: true,
    suspension_reason: reason,
  });
  for (const field of ['handle', 'display_name', 'biography', 'operator_account_id'])
    expect(after[field]).toEqual(before[field]);
  const receipt = (
    await db.admin.query(
      'SELECT * FROM access.lifecycle_fence_receipt WHERE route=$1 AND account_id=$2 AND receipt_id=$3',
      [after.route, target.accountId, after.fence_receipt_id],
    )
  ).rows[0]!;
  expect(receipt).toMatchObject({
    kind: 'fence',
    minimum_authn_epoch: after.minimum_authn_epoch,
    transaction_id: after.transaction_id,
  });
  const stored = (await db.admin.query('SELECT * FROM core.receipt WHERE transaction_id=$1', [after.transaction_id]))
    .rows;
  expect(stored).toHaveLength(1);
  expect(stored[0].response).toEqual(result.value.suspension);
  const audit = (
    await db.admin.query('SELECT * FROM core.outbox WHERE partition_no=$1 AND position=$2', [
      stored[0].partition_no,
      stored[0].position,
    ])
  ).rows;
  expect(audit).toHaveLength(1);
  expect(JSON.stringify(audit)).not.toContain(reason);
  expect(JSON.stringify(result.value)).not.toContain(reason);
  expect(audit[0].type).toBe('com.rezics.access.account.suspended.v1');
  const schema = ACCESS_EVENTS()['com.rezics.access.account.suspended.v1'];
  expect(EVENT_TYPES()['com.rezics.access.account.suspended.v1']).toBe(schema);
  expect(Value.Check(schema, audit[0].data)).toBe(true);
  expect(Value.Check(schema, { ...audit[0].data, reason })).toBe(false);
  expect(JSON.stringify(await readPublicAccount(db.pool, after.route, target.accountId))).not.toContain(reason);
  expect(JSON.stringify(stored[0])).not.toContain(reason);
  const effectsAfter = await effects();
  expect((await call(root.bearer, pathFor(target.accountId), { reason }, key)).value).toEqual(result.value);
  expect(await effects()).toEqual(effectsAfter);
  expect(await account(target.accountId)).toEqual(after);
  await expect(
    access.authenticate(target.bearer, { pool: db.pool, deadline: Date.now() + 10000 }),
  ).rejects.toMatchObject({ status: 401 });
  expect((await call(target.bearer, pathFor(recipient.accountId), {})).response.status).toBe(401);
  await expect(commands.suspend(cached, cachedInput)).rejects.toThrow();
  await expect(commands.suspend(cached, { accountId: recipient.accountId, key: Bun.randomUUIDv7() })).rejects.toThrow();
  const unaffected = await person('unaffected_actor');
  await grants.create(await context(root.bearer), { ...inputFor(unaffected.accountId), key: Bun.randomUUIDv7() });
  const unrelated = await person('unrelated_victim');
  expect((await call(unaffected.bearer, pathFor(unrelated.accountId), {})).response.status).toBe(200);
});

test('the mounted action checks Global Context at the sole clock and independently denies actor, scope and principal ceilings', async () => {
  const target = await person('ceilings_target');
  const noScope = await issue('grant_root@suspension.test', ['context:create']);
  const requestId = newId(routeOf(recipient.accountId)!);
  await db.admin.query(
    `INSERT INTO access.principal_assignment(route,principal_id,creator_principal_id,request_id,assigned_actor_id,valid,transaction_id) VALUES($1,$2,$2,$3,$4,'(,)',$5)`,
    [routeOf(recipient.accountId), recipient.accountId, requestId, root.accountId, Bun.randomUUIDv7()],
  );
  const delegated = await new SignJWT({
    ...decodeJwt<Record<string, unknown>>(root.bearer),
    requested_by: `urn:rezics:request:${recipient.accountId}:${requestId}`,
  })
    .setProtectedHeader({ alg: 'ES256', kid: signingKey.kid, typ: 'at+jwt' })
    .sign(await importJWK(signingKey, 'ES256'));
  for (const bearer of [recipient.bearer, noScope, delegated]) {
    const before = await effects();
    const row = await account(target.accountId);
    expect((await call(bearer, pathFor(target.accountId), {})).response.status).toBe(403);
    expect(await effects()).toEqual(before);
    expect(await account(target.accountId)).toEqual(row);
  }
  const observed: { action: string; resource: unknown; time: string }[] = [];
  const authorize = access.authorize.bind(access);
  const observation = spyOn(access, 'authorize').mockImplementation(
    (client, actor, action, resource, evidence, time) => {
      if (time) observed.push({ action, resource, time: authoritativeTimeValue(time) });
      return authorize(client, actor, action, resource, evidence, time);
    },
  );
  try {
    expect(
      (await call(root.bearer, pathFor(target.accountId), {}, Bun.randomUUIDv7(), { 'x-command-time': '1990-01-01' }))
        .response.status,
    ).toBe(200);
  } finally {
    observation.mockRestore();
  }
  expect(Date.parse(observed[0]!.time)).toBe(fixture.now);
  expect(observed).toEqual([{ action: 'account:suspend', resource: PLATFORM_RESOURCE, time: observed[0]!.time }]);
});

test('replay checks current governance and consent scopes before disclosing stored results', async () => {
  const target = await person('replay_target');
  const rights = inputFor(grantor.accountId, ['account:suspend']);
  expect((await call(root.bearer, '/v1/grants', rights)).response.status).toBe(201);
  const key = Bun.randomUUIDv7();
  expect((await call(grantor.bearer, pathFor(target.accountId), {}, key)).response.status).toBe(200);
  const before = await effects();
  const limited = await issue('grant_grantor@suspension.test', ['context:create']);
  expect((await call(limited, pathFor(target.accountId), {}, key)).response.status).toBe(403);
  expect(await effects()).toEqual(before);
  expect((await call(root.bearer, '/v1/grants:revoke', rights)).response.status).toBe(200);
  const revoked = await effects();
  expect((await call(grantor.bearer, pathFor(target.accountId), {}, key)).response.status).toBe(403);
  expect(await effects()).toEqual(revoked);
});

test('strict input, anonymous requests and wrong-resource authority have zero effects', async () => {
  const target = await person('invalid_target');
  for (const body of [
    { reason: '' },
    { reason: 'x'.repeat(2001) },
    { reason: 1 },
    { accountId: target.accountId },
    { state: 'suspended' },
    { resource: PLATFORM_RESOURCE },
  ]) {
    const before = await effects();
    const spent = fixture.spends;
    expect((await call(root.bearer, pathFor(target.accountId), body)).response.status).toBe(400);
    expect(fixture.spends).toBe(spent);
    expect(await effects()).toEqual(before);
  }
  expect((await call('', pathFor(target.accountId), {})).response.status).toBe(401);
  expect((await call(root.bearer, pathFor('bad-id'), {})).response.status).toBe(400);
  const wrong = {
    ...inputFor(recipient.accountId, ['account:suspend']),
    resource: { route: routeOf(target.accountId)!, id: target.accountId },
  };
  await expect(grants.create(await context(root.bearer), { ...wrong, key: Bun.randomUUIDv7() })).rejects.toThrow();
  expect((await call(recipient.bearer, pathFor(target.accountId), {})).response.status).toBe(403);
});

test('suspension preserves membership, first-owner and operator reservations indefinitely', async () => {
  const owner = await person('held_owner');
  const member = await person('held_member');
  const operator = await person('held_operator');
  const organizationId = newId(0x7310);
  const held = await lifecycle.reserveCoordination({
    accountId: owner.accountId,
    relatedAccountId: organizationId,
    purpose: 'membership',
    key: Bun.randomUUIDv7(),
  });
  await lifecycle.createOrganization({
    organizationId,
    ownerAccountId: owner.accountId,
    ownerReservationId: held.value.reservationId,
    key: Bun.randomUUIDv7(),
  });
  await lifecycle.reserveCoordination({
    accountId: member.accountId,
    relatedAccountId: organizationId,
    purpose: 'membership',
    key: Bun.randomUUIDv7(),
  });
  await lifecycle.reserveCoordination({
    accountId: operator.accountId,
    relatedAccountId: newId(0x7311),
    purpose: 'operator',
    key: Bun.randomUUIDv7(),
  });
  for (const subject of [owner, member, operator]) {
    const before = await account(subject.accountId);
    const effectsBefore = await effects();
    expect((await call(root.bearer, pathFor(subject.accountId), {})).response.status).toBe(200);
    const after = await account(subject.accountId);
    expect(after).toMatchObject({
      ...before,
      discovery_revision: expect.any(String),
      public_changed_at: expect.any(Date),
      state: 'suspended',
      authn_fenced: true,
      minimum_authn_epoch: String(Number(before.minimum_authn_epoch) + 1),
      fence_receipt_id: expect.any(String),
      transaction_id: expect.any(String),
    });
    expect(BigInt(after.discovery_revision)).toBeGreaterThan(BigInt(before.discovery_revision));
    expect(after.public_changed_at.getTime()).toBeGreaterThanOrEqual(before.public_changed_at.getTime());
    const effectsAfter = (await effects())[0]!;
    expect(effectsAfter).toEqual({
      ...effectsBefore[0]!,
      receipts: effectsBefore[0]!.receipts + 1,
      events: effectsBefore[0]!.events + 1,
    });
    expect(
      (
        await db.admin.query(
          'SELECT count(*)::int AS count FROM access.lifecycle_coordination WHERE route=$1 AND account_id=$2',
          [routeOf(subject.accountId), subject.accountId],
        )
      ).rows,
    ).toEqual([{ count: 1 }]);
  }
  expect(
    (
      await db.admin.query(
        'SELECT role FROM access.organization_member WHERE route=$1 AND organization_id=$2 AND member_account_id=$3',
        [routeOf(organizationId), organizationId, owner.accountId],
      )
    ).rows,
  ).toEqual([{ role: 'owner' }]);
});

test('concurrent retries have one effect; a different command cannot transition a suspended or pending account', async () => {
  const target = await person('concurrent_target');
  const key = Bun.randomUUIDv7();
  const before = await account(target.accountId);
  db.pool.options.max = 4;
  const results = await Promise.all(
    Array.from({ length: 4 }, () => call(root.bearer, pathFor(target.accountId), {}, key)),
  );
  db.pool.options.max = 1;
  expect(results.map((r) => r.response.status)).toEqual([200, 200, 200, 200]);
  expect(results.every((r) => JSON.stringify(r.value) === JSON.stringify(results[0]!.value))).toBe(true);
  expect((await account(target.accountId)).minimum_authn_epoch).toBe(String(Number(before.minimum_authn_epoch) + 1));
  const effectsBefore = await effects();
  expect((await call(root.bearer, pathFor(target.accountId), {})).response.status).toBe(403);
  expect(await effects()).toEqual(effectsBefore);
  const pending = newId(0x7312);
  const reservation = await lifecycle.reserveHandle({
    accountId: pending,
    handle: 'pending_suspension',
    key: Bun.randomUUIDv7(),
  });
  await lifecycle.createPending({
    accountId: pending,
    handle: 'pending_suspension',
    reservationId: reservation.value.reservationId,
    key: Bun.randomUUIDv7(),
  });
  const pendingBefore = await account(pending);
  expect((await call(root.bearer, pathFor(pending), {})).response.status).toBe(403);
  expect(await account(pending)).toEqual(pendingBefore);
});

test('a native responsibility reservation races suspension and cannot block the safety transition', async () => {
  const subject = await person('reservation_race');
  const before = await account(subject.accountId);
  const { createSuspensionCommands } = await import('../../src/access/suspension.ts');
  const commands = createSuspensionCommands({ pool: db.pool, access, clock: () => new Date(fixture.now) });
  const authority = await context(root.bearer);
  db.pool.options.max = 4;
  const [suspended, reserved] = await Promise.allSettled([
    commands.suspend(authority, { accountId: subject.accountId, key: Bun.randomUUIDv7() }),
    lifecycle.reserveCoordination({
      accountId: subject.accountId,
      relatedAccountId: newId(0x7311),
      purpose: 'operator',
      key: Bun.randomUUIDv7(),
    }),
  ]);
  db.pool.options.max = 1;
  const after = await account(subject.accountId);
  expect(suspended.status).toBe('fulfilled');
  expect(after).toMatchObject({
    state: 'suspended',
    authn_fenced: true,
    minimum_authn_epoch: String(Number(before.minimum_authn_epoch) + 1),
  });
  const holds = (
    await db.admin.query(
      'SELECT reservation_id::text FROM access.lifecycle_coordination WHERE route=$1 AND account_id=$2',
      [routeOf(subject.accountId), subject.accountId],
    )
  ).rows;
  if (reserved.status === 'fulfilled') {
    expect(holds).toEqual([{ reservation_id: reserved.value.value.reservationId }]);
  } else {
    expect(holds).toEqual([]);
  }
});
