import { setFixtureAccountState } from '../support/native-suspension-driver.ts';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { deepStrictEqual } from 'node:assert';
import pg from 'pg';
import { readAccount } from '../../src/access/account-data.ts';
import { governanceReachUse, PLATFORM_RESOURCE, usedGovernanceReach } from '../../src/access/governance-reach.ts';
import { createAccess, checkPermission, checkDelegationBounds } from '../../src/access/permission.ts';
import {
  decideNativePermission,
  nativePolicyCatalogueForAccess,
  type NativePermissionProjection,
} from '../../src/access/policy-core.ts';
import { nativePermissionProjectionBound } from '../../src/access/permission-projection.ts';
import { AccessUnavailableError, createResourcePublicEligibility } from '../../src/access/index.ts';
import {
  accessCheck,
  accessExplicitCheck,
  prepareReadDecisions,
  type AccountActor,
  type Actor,
  type Resource,
} from '../../src/request/access.ts';
import { newId } from '../../src/route/route.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL must name the migrated test database');
// A single connection also detects any nested checkout during final authorization.
const pool = new pg.Pool({ connectionString: url, max: 1 });
configureTestReceiptKeys(pool);
afterAll(() => pool.end());
const id = (route: string, suffix: string) => `00000000-0000-7000-8000-${route}${suffix.padStart(8, '0')}`;
const actorId = id('1234', '1');
const principalId = id('2345', '2');
const otherId = id('3456', '3');
const orgId = id('4567', '4');
const otherOrgId = id('5678', '5');
const requestId = id('2345', '6');
const transactionId = id('1234', '7');
const resource: Resource = { route: 0x6789, id: id('6789', '8') };
const otherResource: Resource = { route: 0x789a, id: id('789a', '9') };
const action = 'subject:read';
const ownAccountAction = 'commerce_sale:list';
const actions = new Map([
  [action, { anonymous: false, 'x-resource-types': ['subject'] }],
  ['subject:update', { anonymous: false }],
  ['access:grant', { anonymous: false }],
  ['subject:public', { anonymous: true, 'x-resource-types': ['subject'] }],
  [ownAccountAction, { anonymous: false, authority: 'own-account' as const }],
  ['post:read', { anonymous: true }],
  ['post:revise', { anonymous: false }],
  ['post:delete', { anonymous: false }],
  ['media:create', { anonymous: false }],
  ['reaction:set', { anonymous: false }],
  ['report:create', { anonymous: false }],
]);
const identity = (overrides: Partial<AccountActor> = {}): AccountActor => ({
  kind: 'account',
  accountId: actorId,
  clientId: 'third-party',
  scopes: [action],
  authnEpoch: 1,
  requestedBy: `urn:rezics:request:${principalId}:${requestId}`,
  ...overrides,
});
const routeOf = (accountId: string) => Number.parseInt(accountId.slice(24, 28), 16);
const allTime = '(,)';

async function grant(subject = actorId, verb = action, target = resource, role = '', valid = allTime) {
  await pool.query(
    `INSERT INTO access.resource_grant
    (route, resource_id, subject_id, subject_role, action, valid, transaction_id)
    VALUES ($1,$2,$3,$4,$5,$6::tstzrange,$7)`,
    [target.route, target.id, subject, role, verb, valid, transactionId],
  );
}
async function deny(subject = actorId, valid = allTime, kind = 'resource', verb = action, role = '') {
  await pool.query(
    `INSERT INTO access.resource_denial
    (route, resource_id, subject_id, subject_role, action, reason, valid, transaction_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7::tstzrange,$8)`,
    [resource.route, resource.id, subject, role, verb, kind, valid, transactionId],
  );
}
async function removeGrant(subject: string) {
  await pool.query('DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3', [
    resource.route,
    resource.id,
    subject,
  ]);
}
async function membership(role = 'owner', member = actorId, organization = orgId, valid = allTime) {
  await pool.query(
    `INSERT INTO access.membership_inverse
    (route,account_id,kind,group_id,reservation_id,transaction_id)
    VALUES ($1,$2,'organization',$3,$4,$4) ON CONFLICT DO NOTHING`,
    [routeOf(member), member, organization, transactionId],
  );
  await pool.query(
    `INSERT INTO access.organization_member
    (route,organization_id,member_account_id,role,valid,transaction_id) VALUES ($1,$2,$3,$4,$5::tstzrange,$6)`,
    [routeOf(organization), organization, member, role, valid, transactionId],
  );
}
async function organizationGrant() {
  await removeGrant(actorId);
  await grant(orgId, action, resource, 'owner');
  await membership();
}
async function context(actor: Actor = identity(), deadline = Date.now() + 5000) {
  return {
    pool,
    deadline,
    account: actor.kind === 'account' ? await readAccount(pool, routeOf(actor.accountId), actor.accountId) : null,
  };
}
const resourceRoles = {
  roles: { 'fixture.subject.reader': [action] },
  types: { subject: { owner: 'fixture.subject.reader', standing: [] } },
};
const access = createAccess({
  actions,
  resourceRoles,
  accountEvidence: (_actor, ctx) => ctx.account,
});
async function prepare(actor: Actor = identity(), verb = action, target = resource, deadline?: number) {
  return accessCheck(access, actor, verb, target, await context(actor, deadline));
}
async function run(actor: Actor = identity(), verb = action, target = resource) {
  const check = await prepare(actor, verb, target);
  const client = await pool.connect();
  try {
    return await check(client);
  } finally {
    client.release();
  }
}
async function unavailable(table: string, body: () => Promise<void>) {
  await pool.query(`ALTER TABLE access.${table} RENAME TO unavailable`);
  try {
    await body();
  } finally {
    await pool.query(`ALTER TABLE access.unavailable RENAME TO ${table}`);
  }
}

beforeEach(async () => {
  await pool.query('TRUNCATE access.membership_inverse');
  await pool.query(`CREATE TABLE IF NOT EXISTS permission_public_fixture
    (route integer, id uuid, published boolean, valid tstzrange, PRIMARY KEY (route,id))`);
  await pool.query('DELETE FROM permission_public_fixture');
  for (const target of [resource, { ...resource, id: id('6789', '10') }])
    await pool.query("INSERT INTO permission_public_fixture VALUES ($1,$2,true,'(,)')", [target.route, target.id]);
  for (const table of ['resource_grant', 'resource_denial', 'principal_assignment', 'organization_member', 'account']) {
    await pool.query(`DELETE FROM access.${table}`);
  }
  for (const accountId of [actorId, principalId, otherId, orgId, otherOrgId]) {
    await pool.query(
      `INSERT INTO access.account (route,account_id,kind,state,transaction_id)
      VALUES ($1,$2,$3,'active',$4)`,
      [
        routeOf(accountId),
        accountId,
        [orgId, otherOrgId].includes(accountId) ? 'organization' : 'actor',
        transactionId,
      ],
    );
  }
  await pool.query(
    `INSERT INTO access.principal_assignment
    (route,principal_id,request_id,assigned_actor_id,valid,transaction_id) VALUES ($1,$2,$3,$4,'(,)',$5)`,
    [routeOf(principalId), principalId, requestId, actorId, transactionId],
  );
  await grant();
  await grant(principalId);
});

test('actor grant, verified consented scope and principal grant independently cap the same operation', async () => {
  async function decisions(actor: AccountActor, allowed: boolean) {
    expect(await run(actor)).toBe(allowed);
    expect(await (await accessExplicitCheck(access, actor, action, resource, await context(actor)))(pool)).toEqual({
      allowed,
      explicit: allowed,
    });
    const prepared = await prepareReadDecisions(access, {
      actor,
      context: await context(actor),
      actions: new Set([action]),
    });
    expect(await prepared.decide(pool, { action, resourceType: 'subject', ids: [resource.id] })).toEqual({
      [resource.id]: { allowed, explicit: allowed },
    });
  }
  await decisions(identity(), true);
  await removeGrant(actorId);
  await decisions(identity(), false);
  await grant();
  await decisions(identity({ scopes: [] }), false);
  await decisions(identity(), true);
  await removeGrant(principalId);
  await decisions(identity(), false);
  await decisions(identity({ requestedBy: null }), true);
});

test('scalar, explicit and batched decisions admit 1000 inverse entries per operand and fail closed beyond coverage', async () => {
  const groups = Array.from({ length: 1001 }, () => newId(0x4567));
  await pool.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id)
     SELECT $1,id,'organization','active',$3 FROM unnest($2::uuid[]) id`,
    [0x4567, groups, transactionId],
  );
  async function resetInverse() {
    // Fixture reset uses the same TRUNCATE as beforeEach. Production DELETE
    // remains guarded by the authoritative terminal-compensation proof.
    await pool.query('TRUNCATE access.membership_inverse');
    for (const subject of [actorId, principalId])
      await pool.query(
        `INSERT INTO access.membership_inverse(route,account_id,kind,group_id,reservation_id,transaction_id)
         SELECT $1,$2,'organization',id,id,$4 FROM unnest($3::uuid[]) id`,
        [routeOf(subject), subject, groups.slice(0, 1000), transactionId],
      );
  }
  for (const subject of [actorId, principalId]) {
    await removeGrant(subject);
    // Only the last admitted group supplies authority. The other 999 rows are
    // admission evidence, with real negative organization membership proofs.
    await membership('owner', subject, groups[999]!);
  }
  await resetInverse();
  await grant(groups[999]!, action, resource, 'owner');
  const ordinary = identity({ requestedBy: null });
  const delegated = identity();
  async function decisions(actor: AccountActor, allowed: boolean) {
    const ctx = await context(actor);
    expect(await (await accessCheck(access, actor, action, resource, ctx))(pool)).toBe(allowed);
    expect(await (await accessExplicitCheck(access, actor, action, resource, await context(actor)))(pool)).toEqual({
      allowed,
      explicit: allowed,
    });
    const input = { actor, context: await context(actor), actions: new Set([action]) };
    if (!allowed) {
      await expect(prepareReadDecisions(access, input)).rejects.toBeInstanceOf(AccessUnavailableError);
      return;
    }
    const prepared = await prepareReadDecisions(access, input);
    expect(
      await prepared.decide(pool, { action, resourceType: 'subject', ids: [resource.id, otherResource.id] }),
    ).toEqual({
      [resource.id]: { allowed: true, explicit: true },
      [otherResource.id]: { allowed: false, explicit: false },
    });
  }
  await decisions(ordinary, true);
  await decisions(delegated, true);
  for (const subject of [actorId, principalId]) {
    const actor = subject === actorId ? ordinary : delegated;
    await pool.query(
      `INSERT INTO access.membership_inverse(route,account_id,kind,group_id,reservation_id,transaction_id)
       VALUES ($1,$2,'organization',$3,$3,$4)`,
      [routeOf(subject), subject, groups[1000], transactionId],
    );
    await decisions(actor, false);
    await resetInverse();
    await pool.query('UPDATE access.account SET membership_inverse_complete=false WHERE route=$1 AND account_id=$2', [
      routeOf(subject),
      subject,
    ]);
    await decisions(actor, false);
    await pool.query('UPDATE access.account SET membership_inverse_complete=true WHERE route=$1 AND account_id=$2', [
      routeOf(subject),
      subject,
    ]);
    await decisions(actor, true);
  }
  // A cached actor observation cannot stand in for missing inverse coverage.
  const ctx = await context(ordinary);
  await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [routeOf(actorId), actorId]);
  expect(await (await accessCheck(access, ordinary, action, resource, ctx))(pool)).toBe(false);
  expect(await (await accessExplicitCheck(access, ordinary, action, resource, ctx))(pool)).toEqual({
    allowed: false,
    explicit: false,
  });
  await expect(
    prepareReadDecisions(access, { actor: ordinary, context: ctx, actions: new Set([action]) }),
  ).rejects.toBeInstanceOf(AccessUnavailableError);
}, 30000);

test('resource, actor and action must match; operators and first-party preconsent supply no grants', async () => {
  expect(await run()).toBe(true);
  await removeGrant(actorId);
  await grant(otherId);
  await grant(actorId, action, otherResource);
  await grant(actorId, 'subject:update');
  await pool.query('UPDATE access.account SET operator_account_id=$3 WHERE route=$1 AND account_id=$2', [
    routeOf(actorId),
    actorId,
    principalId,
  ]);
  expect(await run()).toBe(false);
  expect(await run(identity({ clientId: 'first-party' }))).toBe(false);
  await grant();
  expect(await run(identity({ scopes: [action, 'unknown:action'] }), 'unknown:action')).toBe(false);
  expect(await run(identity({ scopes: [action, 'arbitrary:read'] }), 'arbitrary:read')).toBe(false);
});

test('current deadline and delegated assignment remain required even when the grant facts are positive', () => {
  const catalogue = nativePolicyCatalogueForAccess(access)!;
  const projection: NativePermissionProjection = {
    ...nativePermissionProjectionBound,
    assignmentValid: true,
    deadlineLive: true,
    actorActionGrant: true,
    principalActionGrant: true,
  };
  const input = {
    action,
    resourceType: 'subject',
    anonymous: false,
    hasPrincipal: false,
    authenticatedBenefit: false,
    scope: true,
    floor: false,
    mode: 'ordinary' as const,
  };
  const decide = (row: NativePermissionProjection, hasPrincipal = false) =>
    decideNativePermission(catalogue, { ...input, hasPrincipal }, row).decision;
  expect(decide(projection)).toBe('allow');
  expect(decide({ ...projection, deadlineLive: null })).toBe('unavailable');
  // The native projection supplies a complete assignment proof, including ordinary bearers.
  expect(decide({ ...projection, assignmentValid: null })).toBe('unavailable');
  expect(decide(projection, true)).toBe('allow');
  expect(decide({ ...projection, assignmentValid: null }, true)).toBe('unavailable');
});

test('exact own-account and registered Global profiles retain their native ceilings and provenance', async () => {
  const ownActor = identity({ scopes: [ownAccountAction], requestedBy: null });
  const ownResource = { route: routeOf(actorId), id: actorId };
  expect(await run(ownActor, ownAccountAction, ownResource)).toBe(true);
  expect(await run(ownActor, ownAccountAction, { route: routeOf(principalId), id: principalId })).toBe(false);

  const ownBatch = await prepareReadDecisions(access, {
    actor: ownActor,
    context: await context(ownActor),
    actions: new Set([ownAccountAction]),
  });
  await expect(
    ownBatch.decide(pool, { action: ownAccountAction, resourceType: 'access.account', ids: [principalId] }),
  ).rejects.toBeInstanceOf(RangeError);
  expect(
    await ownBatch.decide(pool, { action: ownAccountAction, resourceType: 'access.account', ids: [actorId] }),
  ).toEqual({ [actorId]: { allowed: true, explicit: true } });

  const governor = identity({ scopes: ['post:delete'], requestedBy: null });
  await grant(actorId, 'post:delete', PLATFORM_RESOURCE);
  const evidence = await access.prepare!(governor, 'post:delete', resource, await context(governor));
  expect(await checkPermission(pool, governor, 'post:delete', resource, evidence)).toBe(true);
  expect(usedGovernanceReach(evidence)).toBe(true);
  expect(governanceReachUse(evidence, governor, 'post:delete', resource)?.resources).toEqual([resource]);

  await pool.query('DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2', [
    PLATFORM_RESOURCE.route,
    PLATFORM_RESOURCE.id,
  ]);
  await removeGrant(actorId);
  await removeGrant(principalId);
  await grant(actorId, action, PLATFORM_RESOURCE);
  const noGlobalReach = identity({ requestedBy: null });
  expect(await run(noGlobalReach, action)).toBe(false);
});

test('the already-read actor state and epoch fail closed without an actor reread', async () => {
  expect(await run()).toBe(true);
  for (const state of ['pending', 'suspended', 'deleted']) {
    await setFixtureAccountState(pool, actorId, state);
    expect(await run()).toBe(false);
  }
  await pool.query("UPDATE access.account SET state='active',minimum_authn_epoch=2 WHERE route=$1 AND account_id=$2", [
    routeOf(actorId),
    actorId,
  ]);
  expect(await run()).toBe(false);
  expect(await run(identity({ authnEpoch: 2 }))).toBe(true);
  const actor = identity({ authnEpoch: 2, requestedBy: null });
  const ctx = await context(actor);
  await unavailable('account', async () => {
    const check = await accessCheck(access, actor, action, resource, ctx);
    expect(await check(pool)).toBe(true);
  });
  expect(await access.authorize(pool, actor, action, resource)).toBe(false);
  const missing = createAccess({ actions, resourceRoles, accountEvidence: () => null });
  expect(await (await accessCheck(missing, actor, action, resource, ctx))(pool)).toBe(false);
});

test('missing evidence denies access and unavailable permission tables propagate dependency failure', async () => {
  expect(await run()).toBe(true);
  await unavailable('account', async () => {
    const missing = createAccess({
      actions,
      resourceRoles,
      accountEvidence: () => {
        throw new Error('unresolved account');
      },
    });
    expect(
      await (
        await accessCheck(missing, identity(), action, resource, { pool, deadline: Date.now() + 5000 })
      )(pool),
    ).toBe(false);
  });
  for (const table of ['resource_grant', 'resource_denial', 'principal_assignment']) {
    await unavailable(table, async () => {
      await expect(run()).rejects.toBeInstanceOf(AccessUnavailableError);
    });
  }
  await organizationGrant();
  expect(await run()).toBe(true);
  await unavailable('organization_member', async () => {
    await expect(run()).rejects.toBeInstanceOf(AccessUnavailableError);
  });
  await pool.query('DELETE FROM access.account WHERE route=$1 AND account_id=$2', [routeOf(principalId), principalId]);
  expect(await run()).toBe(false);
});

test('an unassigned self-account read observes current grants, mounted roles and denials on the resource client', async () => {
  const verb = 'account:read';
  const role = 'fixture.account.viewer';
  const self = { route: routeOf(actorId), id: actorId };
  const actor = identity({ scopes: [verb], requestedBy: null });
  let at = '2030-01-01T12:00:00Z';
  const api = createAccess({
    actions: new Map([[verb, { anonymous: false }]]),
    resourceRoles: { roles: { [role]: [verb] }, types: { account: { owner: role, standing: [] } } },
    clock: () => new Date(at),
    accountEvidence: (_actor, ctx) => ctx.account,
  });
  const ctx = await context(actor);
  const ordinary = await accessCheck(api, actor, verb, self, ctx);
  const general = await accessExplicitCheck(api, actor, verb, self, ctx);
  async function decisions(allowed: boolean, explicit = false) {
    expect(await ordinary(pool)).toBe(allowed);
    expect(await general(pool)).toEqual({ allowed, explicit });
  }

  await decisions(false);
  await pool.query(
    `INSERT INTO access.resource_role_grant(route,resource_id,subject_id,grant_role,valid,transaction_id)
     VALUES ($1,$2,$2,$3,'[2030-01-01,2030-01-02)',$4)`,
    [self.route, self.id, role, transactionId],
  );
  try {
    await decisions(true);
    at = '2030-01-02T00:00:00Z';
    await decisions(false);
    await grant(actorId, verb, self);
    await decisions(true, true);
    await pool.query(
      `INSERT INTO access.resource_denial(route,resource_id,subject_id,subject_role,action,reason,valid,transaction_id)
       VALUES ($1,$2,$2,'',$3,'resource','[2030-01-02,2030-01-03)',$4)`,
      [self.route, self.id, verb, transactionId],
    );
    await decisions(false);
    at = '2030-01-03T00:00:00Z';
    await decisions(true, true);
    await unavailable('principal_assignment', async () => {
      await expect(ordinary(pool)).rejects.toBeInstanceOf(AccessUnavailableError);
    });
  } finally {
    await pool.query('DELETE FROM access.resource_role_grant WHERE route=$1 AND resource_id=$2 AND grant_role=$3', [
      self.route,
      self.id,
      role,
    ]);
  }
});

test('direct discussion checks keep both grant keys, denials, exact buyer and deadline operands', async () => {
  const general = (await import('../../src/access/permission-check.sql')).default;
  const direct = (await import('../../src/access/permission-discussion-read.sql')).default;
  const role = 'content.post.owner';
  await grant(actorId, 'post:read', resource, '', '[2030-01-01,2030-01-02)');
  await deny(actorId, '[2030-01-03,2030-01-04)', 'resource', 'post:read');
  await pool.query(
    `INSERT INTO access.resource_role_grant
       (route,resource_id,subject_kind,subject_id,subject_role,grant_role,valid,transaction_id)
     VALUES ($1,$2,'active_accounts','00000000-0000-0000-0000-000000000000','',$3,'[2030-01-02,2030-01-03)',$4)`,
    [resource.route, resource.id, role, transactionId],
  );
  try {
    for (const policy_core of [false, true]) {
      for (const [day, buyer, target, floor, deadline] of [
        ['01', otherId, resource.id, false, 'infinity'],
        ['02', actorId, otherResource.id, false, 'infinity'],
        ['03', actorId, resource.id, true, 'infinity'],
        ['04', actorId, resource.id, false, 'infinity'],
        ['04', actorId, otherResource.id, false, 'infinity'],
        ['04', otherId, resource.id, true, '-infinity'],
      ] as const) {
        const input = {
          route: resource.route,
          resource_ids: [resource.id],
          action: 'post:read',
          actor_id: actorId,
          principal_id: '',
          anonymous: false,
          roles: [],
          grant_roles: [role],
          at: `2030-01-${day}T00:00:00Z`,
          include_explicit: false,
          include_global: false,
          authenticated_benefit_kind: 'content-post',
          authenticated_resource_id: target,
          authenticated_buyer_ids: [buyer],
          policy_core,
          floor,
          deadline,
        };
        const expected = await general.run(pool, input);
        expect(expected).toHaveLength(1);
        const observed = await direct.run(pool, input);
        deepStrictEqual(observed, expected[0]);
      }
    }
  } finally {
    await pool.query('DELETE FROM access.resource_role_grant WHERE route=$1 AND resource_id=$2 AND grant_role=$3', [
      resource.route,
      resource.id,
      role,
    ]);
  }
});

test('anonymous grants and missing branches match the native formula for every requested target', async () => {
  const general = (await import('../../src/access/permission-check.sql')).default;
  const anonymous = (await import('../../src/access/permission-check-anonymous.sql')).default;
  for (const batch of [false, true]) {
    for (const include_global of [false, true]) {
      for (const policy_core of [false, true]) {
        for (const floor of [false, true]) {
          for (const deadline of ['infinity', '-infinity']) {
            const input = {
              route: resource.route,
              resource_ids: batch ? [resource.id, otherId] : [resource.id],
              action,
              actor_id: '',
              principal_id: '',
              anonymous: true,
              roles: [],
              at: '2030-01-01T00:00:00Z',
              include_explicit: false,
              include_public: batch,
              batch,
              include_global,
              policy_core,
              floor,
              deadline,
            };
            const byId = (a: { resourceId: string | null }, b: { resourceId: string | null }) =>
              String(a.resourceId).localeCompare(String(b.resourceId));
            const expected = await general.run(pool, input);
            deepStrictEqual((await anonymous.run(pool, input)).sort(byId), expected.sort(byId));
          }
        }
      }
    }
  }
});

test('grant ranges use exact inclusive start and exclusive end at the final database authority time', async () => {
  for (const subject of [actorId, principalId]) {
    await removeGrant(subject);
    await grant(subject, action, resource, '', '[2030-01-01,2030-01-02)');
    const statement = (await import('../../src/access/permission-check.sql')).default;
    const sql = statement.sql.replace('transaction_timestamp()', '$99::timestamptz');
    // Replace the clock expression only; all grant/denial decisions remain the production SQL.
    const parameters = {
      route: resource.route,
      resource_ids: [resource.id],
      include_global: false,
      action,
      actor_id: actorId,
      principal_id: principalId,
      anonymous: false,
      floor: false,
      at: null,
      roles: '[]',
      deadline: 'infinity',
    };
    const values = statement.params.map((key) => parameters[key as keyof typeof parameters]);
    const atParameter = values.length + 1;
    for (const [at, allowed] of [
      ['2029-12-31T23:59:59.999999Z', false],
      ['2030-01-01T00:00:00Z', true],
      ['2030-01-01T23:59:59.999999Z', true],
      ['2030-01-02T00:00:00Z', false],
    ] as const) {
      const result = await pool.query(sql.replace('$99', `$${atParameter}`), [...values, at]);
      expect(result.rows[0].allowed).toBe(allowed);
    }
    await removeGrant(subject);
    await grant(subject);
  }
});

test('native WITHOUT OVERLAPS rejects overlapping grant intervals and invalid range forms', async () => {
  await removeGrant(actorId);
  await grant(actorId, action, resource, '', '[2030-01-01,2030-01-02)');
  expect(await grant(actorId, action, resource, '', '[2030-01-01,2030-01-03)').catch((e) => e.code)).toBe('23P01');
  await grant(actorId, action, resource, '', '[2030-01-02,2030-01-03)');
  for (const interval of ['empty', '(2031-01-01,2031-01-02]', '[2031-01-01,2031-01-02]']) {
    expect(await grant(actorId, action, resource, '', interval).catch((e) => e.code)).toBe('23514');
  }
  const result = await pool.query(`SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
    WHERE conrelid='access.resource_grant'::regclass AND contype='p'`);
  expect(result.rows[0].definition).toContain('WITHOUT OVERLAPS');
});

test('future and expired explicit resource/Realm denials do not block; active bans override either operand', async () => {
  for (const subject of [actorId, principalId]) {
    await deny(subject, '[2099-01-01,2100-01-01)');
    await deny(subject, '[2000-01-01,2001-01-01)');
    expect(await run()).toBe(true);
    await deny(subject, '(,)', 'realm_ban');
    expect(await run()).toBe(false);
    await pool.query('DELETE FROM access.resource_denial WHERE route=$1', [resource.route]);
  }
  for (const reason of ['resource', 'suspension', 'realm_ban']) {
    await deny(actorId, '(,)', reason);
    expect(await run()).toBe(false);
    await pool.query('DELETE FROM access.resource_denial WHERE route=$1', [resource.route]);
  }
});

test('an empty membership inverse still requires each native candidate ACL source', async () => {
  const actor = identity({ requestedBy: null });
  expect(await run(actor)).toBe(true);
  for (const table of ['resource_grant', 'resource_role_grant', 'resource_denial']) {
    await unavailable(table, async () => {
      await expect(run(actor)).rejects.toBeInstanceOf(AccessUnavailableError);
    });
  }
  await deny();
  expect(await run(actor)).toBe(false);
  await pool.query('DELETE FROM access.resource_denial WHERE route=$1', [resource.route]);
  await organizationGrant();
  expect(await run(actor)).toBe(true);
  await pool.query('DELETE FROM access.membership_inverse_coverage WHERE route=$1 AND account_id=$2', [
    routeOf(actorId),
    actorId,
  ]);
  expect(await run(actor)).toBe(false);
});

test('organization evidence is separately anchored, role-specific and excludes automated members', async () => {
  await organizationGrant();
  expect(await run()).toBe(true);
  for (const [role, member, organization, valid] of [
    ['member', actorId, orgId, allTime],
    ['owner', otherId, orgId, allTime],
    ['owner', actorId, otherOrgId, allTime],
    ['owner', actorId, orgId, '[2000-01-01,2001-01-01)'],
    ['owner', actorId, orgId, '[2099-01-01,2100-01-01)'],
  ]) {
    await pool.query('DELETE FROM access.organization_member');
    await membership(role, member, organization, valid);
    expect(await run()).toBe(false);
  }
  await pool.query('DELETE FROM access.organization_member');
  await membership();
  expect(await run()).toBe(true);
  await pool.query('UPDATE access.account SET operator_account_id=$3 WHERE route=$1 AND account_id=$2', [
    routeOf(actorId),
    actorId,
    principalId,
  ]);
  expect(await run()).toBe(false);
  expect(await run(identity({ accountId: orgId, requestedBy: null }))).toBe(false);
});

test('principal-created assignments bind canonical requestedBy, principal state and assigned actor', async () => {
  expect(await run()).toBe(true);
  for (const requestedBy of [
    principalId,
    `urn:rezics:request:${otherId}:${requestId}`,
    `urn:rezics:request:${principalId}:${actorId}`,
    `urn:rezics:request:${principalId}:${requestId}:extra`,
  ]) {
    expect(await run(identity({ requestedBy }))).toBe(false);
  }
  await pool.query('UPDATE access.principal_assignment SET assigned_actor_id=$2 WHERE route=$1', [
    routeOf(principalId),
    otherId,
  ]);
  expect(await run()).toBe(false);
  await pool.query('UPDATE access.principal_assignment SET assigned_actor_id=$2 WHERE route=$1', [
    routeOf(principalId),
    actorId,
  ]);
  for (const state of ['suspended', 'deleted']) {
    await setFixtureAccountState(pool, principalId, state);
    expect(await run()).toBe(false);
  }
});

test('prepared evidence is opaque, bound to identity/action/resource/deadline and expires on delayed attempts', async () => {
  const actor = identity();
  const ctx = await context(actor);
  const evidence = await access.prepare!(actor, action, resource, ctx);
  expect(await checkPermission(pool, actor, action, resource, evidence)).toBe(true);
  expect(await access.authorize(pool, actor, action, resource, {})).toBe(false);
  expect(await access.authorize(pool, actor, action, resource, { ...(evidence as object) })).toBe(false);
  expect(await access.authorize(pool, identity({ clientId: 'other' }), action, resource, evidence)).toBe(false);
  expect(await access.authorize(pool, actor, 'subject:update', resource, evidence)).toBe(false);
  expect(await access.authorize(pool, actor, action, otherResource, evidence)).toBe(false);
  await expect(prepare(actor, action, resource, Date.now() - 1)).rejects.toBeInstanceOf(AccessUnavailableError);
  const delayed = await prepare(actor, action, resource, Date.now() + 80);
  expect(await delayed(pool)).toBe(true);
  await Bun.sleep(100);
  await expect(delayed(pool)).rejects.toBeInstanceOf(AccessUnavailableError);
});

test('every final attempt rechecks grants and denials on its resource client without pool reads', async () => {
  const check = await prepare();
  const client = await pool.connect();
  try {
    expect(await check(client)).toBe(true);
    await client.query('DELETE FROM access.resource_grant WHERE route=$1 AND subject_id=$2', [resource.route, actorId]);
    expect(await check(client)).toBe(false);
  } finally {
    client.release();
  }
  await grant();
  const repeated = await prepare();
  expect(await repeated(pool)).toBe(true);
  await deny();
  expect(await repeated(pool)).toBe(false);
});

test('membership and assignment expiry cannot be bypassed by prepared evidence on retry', async () => {
  await organizationGrant();
  await pool.query(`UPDATE access.organization_member SET valid=tstzrange(clock_timestamp()-interval '1 second',
    clock_timestamp()+interval '250 milliseconds','[)')`);
  const check = await prepare();
  expect(await check(pool)).toBe(true);
  await Bun.sleep(280);
  expect(await check(pool)).toBe(false);
  await pool.query("UPDATE access.organization_member SET valid='(,)'::tstzrange");
  await pool.query(`UPDATE access.principal_assignment SET valid=tstzrange(clock_timestamp()-interval '1 second',
    clock_timestamp()+interval '250 milliseconds','[)')`);
  const assignment = await prepare();
  expect(await assignment(pool)).toBe(true);
  await Bun.sleep(280);
  expect(await assignment(pool)).toBe(false);
});

test('known anonymous metadata needs current publication and retains targeted final denials', async () => {
  const anonymous: Actor = { kind: 'anonymous' };
  const published: Resource = {
    ...resource,
    eligibility: createResourcePublicEligibility({
      resource,
      action: 'subject:public',
      async prepare({ pool: source }) {
        const targets = [resource, { ...resource, id: id('6789', '10') }];
        for (const target of targets) {
          const { rows } = await source.query('SELECT id FROM permission_public_fixture WHERE route=$1 AND id=$2', [
            target.route,
            target.id,
          ]);
          if (rows.length !== 1) return null;
        }
        return targets;
      },
      async verify({ client, at, evidence }) {
        for (const target of evidence) {
          const { rows } = await client.query(
            `SELECT published AND valid @> $3::timestamptz AS current
            FROM permission_public_fixture WHERE route=$1 AND id=$2`,
            [target.route, target.id, at],
          );
          if (rows.length !== 1 || rows[0].current !== true) return false;
        }
        return true;
      },
    }),
  };
  expect(await run(anonymous, 'subject:public', published)).toBe(true);
  expect(await run(anonymous, 'subject:public')).toBe(false);
  expect(await run(anonymous, action)).toBe(false);
  expect(await run(anonymous, 'arbitrary:read')).toBe(false);
  expect(await run(identity({ scopes: [] }), 'subject:public', published)).toBe(true);
  await deny(actorId, '(,)', 'resource', 'subject:public');
  expect(await run(identity({ scopes: [] }), 'subject:public', published)).toBe(false);
  expect(await run(anonymous, 'subject:public', published)).toBe(true);
  await pool.query('UPDATE permission_public_fixture SET published=false WHERE id=$1', [resource.id]);
  expect(await run(anonymous, 'subject:public', published)).toBe(false);
});

test('delegation bounds check every proposed action against the grantor effective permissions', async () => {
  const actor = identity({ requestedBy: null, scopes: [action, 'subject:update', 'access:grant'] });
  await grant(actorId, 'subject:update');
  await grant(actorId, 'access:grant');
  const ctx = await context(actor);
  const bound = await checkDelegationBounds(access, actor, [action, 'subject:update'], resource, ctx);
  expect(await bound(pool)).toBe(true);
  await pool.query('DELETE FROM access.resource_grant WHERE route=$1 AND action=$2', [
    resource.route,
    'subject:update',
  ]);
  expect(await bound(pool)).toBe(false);
  expect(await (await checkDelegationBounds(access, actor, ['unknown:action'], resource, ctx))(pool)).toBe(false);
  expect(await (await checkDelegationBounds(access, actor, [], resource, ctx))(pool)).toBe(false);
});
