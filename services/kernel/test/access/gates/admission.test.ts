import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { RegisteredPerson as Person } from '../support/registration-host.ts';

// Root Bun runners need the SQL loader before linking the native test assembly.
await import('reylo/register');
const { gateFixture } = await import('./gate-fixture.ts');
const { PLATFORM_RESOURCE } = await import('../../../src/access/bootstrap-governance.ts');
const { withConnection } = await import('../../../src/database/pool.ts');
const { ProblemError } = await import('../../../src/http/problem.ts');
const { defineRateLimit } = await import('../../../src/http/route-metadata.ts');
const { deriveAccess } = await import('../../../src/access/derived-access.ts');
const { createGrantCommands } = await import('../../../src/access/grant-commands.ts');

const operationAction = 'fixture:create';
const groupAction = 'gate:fixture_group';
const group = 'fixture_group';
const clientScopes = ['access:grant', operationAction, 'exposure:open', 'exposure:close', 'gate:any', groupAction];

let clockTime = new Date();
let domainReads = 0;
let handlerCalls = 0;
let staff: Person;
let ordinary: Person;
let gated: Person;
let principal: Person;

const fixture = gateFixture('gate-admission', 91, {
  beforeRequest() {
    clockTime = new Date();
  },
});
const { pool, person, get, post, grant, delegatedBearer } = fixture;

beforeAll(async () => {
  const { access } = await fixture.start(clientScopes, {
    clock: () => new Date(clockTime),
    modules: [
      (app) => {
        const gatedDetail = {
          operationId: 'fixture.gated_read',
          'x-action': operationAction,
          'x-exposure': `gate:${group}`,
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
          security: [{ bearerAuth: [] }],
        };
        const publicDetail = {
          operationId: 'fixture.public_read',
          'x-action': 'fixture:read',
          'x-exposure': 'public',
          security: [{}],
        };
        app.get('/v1/gated-fixture', { detail: gatedDetail }, async ({ authorize }) => {
          handlerCalls++;
          const check = await authorize(PLATFORM_RESOURCE);
          if (!(await withConnection(pool, (client) => check(client)))) throw new ProblemError('forbidden');
          domainReads++;
          return { value: 'gated' };
        });
        app.get('/v1/public-fixture', { detail: publicDetail }, () => ({ value: 'public' }));
      },
    ],
  });

  staff = await person('gate_platform_staff', clientScopes);
  ordinary = await person('gate_ordinary_account', [operationAction]);
  gated = await person('gate_group_tester', [operationAction]);
  principal = await person('gate_ungranted_principal', [operationAction]);

  await fixture.bootstrap(staff.accountId);
  await grant(staff.bearer, gated.accountId, groupAction);
  // The native fixture owns this action; platform governance does not include it.
  // Seed staff once through the native command, retaining real account admission
  // and access:grant authorization. Later grants use the ordinary route.
  const fixtureAccess = deriveAccess(access, {
    async authorize(client, actor, action, resource, evidence, time) {
      if (
        actor.kind === 'account' &&
        actor.accountId === staff.accountId &&
        action === operationAction &&
        resource.route === PLATFORM_RESOURCE.route &&
        resource.id === PLATFORM_RESOURCE.id
      )
        return true;
      return access.authorize(client, actor, action, resource, evidence, time);
    },
  });
  const context = { pool, deadline: Date.now() + 20_000 };
  const actor = await access.authenticate(staff.bearer, context);
  const seeded = await createGrantCommands({ pool, access: fixtureAccess, managementAction: 'access:grant' }).create(
    { ...context, actor },
    {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: staff.accountId },
      actions: [operationAction],
      valid: '(,)',
      key: Bun.randomUUIDv7(),
    },
  );
  expect(seeded.value).toEqual({
    resource: PLATFORM_RESOURCE,
    subject: { kind: 'account', id: staff.accountId },
    actions: [operationAction],
    valid: '(,)',
  });
}, 90_000);

afterAll(fixture.close, 60_000);

test('closed gate returns the same platform_closed to anonymous and ordinary accounts before domain reads', async () => {
  const before = { handlerCalls, domainReads };
  const anonymous = await get('/v1/gated-fixture');
  const account = await get('/v1/gated-fixture', ordinary.bearer);
  expect(anonymous.response.status).toBe(403);
  expect(account.response.status).toBe(403);
  expect(anonymous.body).toMatchObject({
    type: 'https://rezics.com/problems/platform_closed',
    status: 403,
    code: 'platform_closed',
  });
  expect(account.body).toMatchObject({
    type: 'https://rezics.com/problems/platform_closed',
    status: 403,
    code: 'platform_closed',
  });
  expect(handlerCalls).toBe(before.handlerCalls);
  expect(domainReads).toBe(before.domainReads);

  const invalid = await get('/v1/gated-fixture', 'not-a-valid-bearer');
  expect(invalid.response.status).toBe(401);
  expect(invalid.body).toMatchObject({ status: 401, code: 'invalid_credentials' });
  expect(invalid.response.headers.get('www-authenticate')).toBe('Bearer error="invalid_token"');
  expect(handlerCalls).toBe(before.handlerCalls);
  expect(domainReads).toBe(before.domainReads);
  const publicRoute = await get('/v1/public-fixture');
  expect(publicRoute.response.status).toBe(200);
  expect(publicRoute.body).toEqual({ value: 'public' });
});

test('a gate grant admits the account but still requires operation authorization and the principal gate', async () => {
  const noOperationGrant = await get('/v1/gated-fixture', gated.bearer);
  expect(noOperationGrant.response.status).toBe(403);
  expect(noOperationGrant.body).toMatchObject({ code: 'forbidden' });
  expect(handlerCalls).toBe(1);
  expect(domainReads).toBe(0);

  const delegated = await delegatedBearer(gated, principal.accountId);
  const noPrincipalGate = await get('/v1/gated-fixture', delegated);
  expect(noPrincipalGate.response.status).toBe(403);
  expect(noPrincipalGate.body).toMatchObject({ code: 'platform_closed' });
  expect(handlerCalls).toBe(1);
  expect(domainReads).toBe(0);

  await grant(staff.bearer, gated.accountId, operationAction);
  const authorized = await get('/v1/gated-fixture', gated.bearer);
  expect(authorized.response.status).toBe(200);
  expect(authorized.body).toEqual({ value: 'gated' });
  expect(domainReads).toBe(1);
});

test('opening is public from T, close restores denial, and gate:any admits platform staff', async () => {
  const open = await post(`/v1/platform/exposure/${group}:open`, staff.bearer);
  const openedAt = clockTime.getTime();
  expect(open.response.status).toBe(200);
  expect(open.body).toMatchObject({ exposure: { group, open: true, changed: true } });
  const openNoop = await post(`/v1/platform/exposure/${group}:open`, staff.bearer);
  expect(openNoop.response.status).toBe(200);
  expect(openNoop.body).toMatchObject({ exposure: { group, open: true, changed: false } });

  const publicWhileOpen = await get('/v1/gated-fixture');
  expect(publicWhileOpen.response.status).toBe(403);
  expect(publicWhileOpen.body).toMatchObject({ code: 'forbidden' });

  const staffRead = await get('/v1/gated-fixture', staff.bearer);
  expect(staffRead.response.status).toBe(200);
  expect(staffRead.body).toEqual({ value: 'gated' });

  const close = await post(`/v1/platform/exposure/${group}:close`, staff.bearer);
  expect(clockTime.getTime()).toBeGreaterThan(openedAt);
  expect(close.response.status).toBe(200);
  expect(close.body).toMatchObject({ exposure: { group, open: false, changed: true } });
  const closedAgain = await get('/v1/gated-fixture');
  expect(closedAgain.response.status).toBe(403);
  expect(closedAgain.body).toMatchObject({ code: 'platform_closed' });
  const closeNoop = await post(`/v1/platform/exposure/${group}:close`, staff.bearer);
  expect(closeNoop.response.status).toBe(200);
  expect(closeNoop.body).toMatchObject({ exposure: { group, open: false, changed: false } });
  const staffGateAny = await get('/v1/gated-fixture', staff.bearer);
  expect(staffGateAny.response.status).toBe(200);
  expect(staffGateAny.body).toEqual({ value: 'gated' });
});
