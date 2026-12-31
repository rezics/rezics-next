import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test';
import { LIBRARY_OPERATION_MARKERS } from '@rezics/operations/protocol';
import type { RegisteredPerson as Person } from '../support/registration-host.ts';

await import('reylo/register');
const { gateFixture } = await import('./gate-fixture.ts');
const { PLATFORM_RESOURCE } = await import('../../../src/access/bootstrap-governance.ts');
const accessModule = await import('../../../src/access/index.ts');
const { visibleOperations } = accessModule;
const { GEO_READ_GATE, GEO_IMPORT_GATE, GEO_MANAGE_GATE, requiresExplicitExposureGrant } =
  await import('../../../src/access/gates/catalogue.ts');
const { createMembershipInverseCommands } = await import('../../../src/access/membership-inverse.ts');
const { actionLabelOfMountedRoute } = await import('../../../src/http/request.ts');
const { canVideo, hostedMediaAuthorization } = await import('../../../src/content/video/authority.ts');
const { principalCommandIdentity, runCommand } = await import('../../../src/command/command.ts');
const { testRouteKey } = await import('../../support/test-kernel.ts');
const { newId, routeOf } = await import('../../../src/route/route.ts');

const tag = Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => String.fromCharCode(97 + (byte % 26))).join(
  '',
);
const group = 'fixture_group';
const groupAction = `gate:${group}`;
const fixtureAction = 'fixture:read';
const siblingAction = 'fixture:inspect';
const libraryScopes = [
  'follow:list',
  'library_entry:list',
  'library_entry:read',
  'library_entry:update',
  'library_entry:delete',
  'copy:list',
  'progress_session:list',
  'progress_session:read',
  'collection:read',
];
const clientScopes = [
  'access:grant',
  'exposure:open',
  'exposure:close',
  'gate:any',
  'gate:video_review',
  'geo:read',
  'video:review',
  'video:view',
  'video:master',
  fixtureAction,
  siblingAction,
  ...libraryScopes,
];
const fixtures = [
  { method: 'GET', path: '/v1/public-fixture', operationId: 'fixture.public_read', exposure: 'public' },
  { method: 'GET', path: '/v1/gated-fixture', operationId: 'fixture.gated_read', exposure: `gate:${group}` },
  { method: 'GET', path: '/v1/gated-sibling', operationId: 'fixture.gated_inspect', exposure: `gate:${group}` },
] as const;
const geoFixtures = [GEO_READ_GATE, GEO_IMPORT_GATE, GEO_MANAGE_GATE].map((group) => ({
  group,
  path: `/v1/${group}-gate-fixture`,
  operationId: `fixture.${group}`,
}));

type Contract = {
  paths: Record<string, Record<string, { operationId?: string }>>;
  components: unknown;
};
let clockTime = new Date('2026-06-01T12:00:00.000Z');
let staff: Person;
let ordinary: Person;
let gated: Person;
let principal: Person;
let bootstrapped = false;

const fixture = gateFixture('gate-discovery', 94, { domain: 'discovery', origin: `gate-discovery-${tag}` });
const { pool, person, issue, get, post, grant, delegatedBearer } = fixture;
type Resources = Awaited<ReturnType<typeof fixture.start>>;
let access: Resources['access'];
let kernel: Resources['kernel'];

function operationIds(document: Contract): string[] {
  const ids: string[] = [];
  for (const operations of Object.values(document.paths)) {
    for (const operation of Object.values(operations)) {
      if (typeof operation.operationId === 'string') ids.push(operation.operationId);
    }
  }
  return ids.sort();
}

function mountedOperations() {
  const operations = [];
  for (const route of kernel.routes) {
    const detail = route.hooks?.detail as Record<string, unknown> | undefined;
    if (!detail || detail.hide === true) continue;
    if (typeof detail.operationId !== 'string' || typeof detail['x-exposure'] !== 'string') continue;
    operations.push({
      operationId: detail.operationId,
      exposure: detail['x-exposure'],
      action: actionLabelOfMountedRoute(route),
      requiredActions: detail['x-required-actions'] as readonly string[] | undefined,
      requiredExposures: detail['x-required-exposures'] as readonly string[] | undefined,
    });
  }
  return operations;
}

async function documentFor(bearer?: string, query = ''): Promise<{ response: Response; document: Contract }> {
  const response = await kernel.handle(
    new Request('http://kernel.test/v1/openapi.json' + query, {
      ...(bearer ? { headers: { authorization: `Bearer ${bearer}` } } : {}),
    }),
  );
  const document = (await response.json()) as Contract;
  return { response, document };
}

async function viewerFor(bearer?: string) {
  if (!bearer) return { kind: 'anonymous' as const };
  return access.authenticate(bearer, { pool, deadline: Date.now() + 15_000 });
}

async function discovered(bearer?: string) {
  const served = await documentFor(bearer);
  const viewer = await viewerFor(bearer);
  const visible = await visibleOperations({
    viewer,
    pool,
    access,
    routes: kernel.routes,
    deadline: Date.now() + 15_000,
    clock: () => new Date(clockTime),
  });
  return { served, visible };
}

beforeAll(async () => {
  ({ access, kernel } = await fixture.start(clientScopes, {
    clock: () => new Date(clockTime),
    modules: [
      (app) => {
        const security = [{ bearerAuth: [] }, {}];
        const gatedDetail = {
          operationId: 'fixture.gated_read',
          'x-action': fixtureAction,
          'x-exposure': `gate:${group}`,
          security,
        };
        const publicDetail = {
          operationId: 'fixture.public_read',
          'x-action': fixtureAction,
          'x-exposure': 'public',
          security,
        };
        app.get('/v1/gated-fixture', { detail: gatedDetail }, () => ({ value: 'gated' }));
        const siblingDetail = { ...gatedDetail, operationId: 'fixture.gated_inspect', 'x-action': siblingAction };
        app.get('/v1/gated-sibling', { detail: siblingDetail }, () => ({ value: 'sibling' }));
        app.get('/v1/public-fixture', { detail: publicDetail }, () => ({ value: 'public' }));
        for (const fixture of geoFixtures) {
          const detail = {
            operationId: fixture.operationId,
            'x-action': fixtureAction,
            'x-exposure': `gate:${fixture.group}`,
            security,
          };
          app.get(fixture.path, { detail }, () => ({ value: fixture.group }));
        }
      },
    ],
  }));

  staff = await person(`d${tag}staff`, clientScopes);
  ordinary = await person(`d${tag}ordinary`, [fixtureAction]);
  gated = await person(`d${tag}tester`, [fixtureAction]);
  principal = await person(`d${tag}principal`, [fixtureAction]);

  await fixture.bootstrap(staff.accountId);
  bootstrapped = true;
  await grant(staff.bearer, gated.accountId, groupAction);
  const closed = await post(`/v1/platform/exposure/${group}:close`, staff.bearer);
  expect(closed.response.status).toBe(200);
}, 120_000);

afterAll(async () => {
  try {
    if (bootstrapped && staff) {
      await pool.query('DELETE FROM access.resource_role_grant WHERE subject_id = $1 AND grant_role = $2', [
        staff.accountId,
        'platform.governance',
      ]);
      await pool.query('DELETE FROM access.governance_bootstrap WHERE account_id = $1', [staff.accountId]);
    }
  } finally {
    await fixture.close();
  }
}, 60_000);

test('anonymous callers and ordinary accounts receive only the public contract', async () => {
  const closed = mountedOperations().filter((operation) => operation.exposure.startsWith('gate:'));
  expect(closed.some((operation) => operation.operationId === 'fixture.gated_read')).toBe(true);
  expect(closed.some((operation) => operation.exposure === 'gate:personal_library')).toBe(true);
  expect(closed.some((operation) => operation.exposure === 'gate:reading_progress')).toBe(true);

  for (const bearer of [undefined, ordinary.bearer]) {
    const { served, visible } = await discovered(bearer);
    expect(served.response.status).toBe(200);
    expect(served.response.headers.get('cache-control')).toBe('no-store');
    const ids = operationIds(served.document);
    expect(ids).toEqual(visible.map((operation) => operation.operationId).sort());
    expect(ids).toContain('fixture.public_read');
    expect(ids).toContain('openapi.read');
    for (const operation of closed) expect(ids).not.toContain(operation.operationId);
  }
});

test('compact and exact discovery reapply current exposure before selecting a contract', async () => {
  const index = await documentFor(undefined, '?view=index');
  expect(index.response.status).toBe(200);
  expect(index.response.headers.get('cache-control')).toBe('no-store');
  expect(operationIds(index.document)).toEqual(operationIds((await documentFor()).document));
  for (const methods of Object.values(index.document.paths)) {
    for (const entry of Object.values(methods)) {
      expect(entry).not.toHaveProperty('requestBody');
      expect(entry).not.toHaveProperty('responses');
      expect(entry).toHaveProperty('x-exposure');
    }
  }
  const exact = '?operationId=fixture.gated_read';
  const permitted = await documentFor(gated.bearer, exact);
  expect(operationIds(permitted.document)).toEqual(['fixture.gated_read']);
  expect(permitted.document.paths['/v1/gated-fixture']?.get).toHaveProperty('security');
  const hidden = await documentFor(ordinary.bearer, exact);
  expect(hidden.document.paths).toEqual({});
  expect(hidden.document).toEqual((await documentFor(ordinary.bearer, '?operationId=fixture.unknown')).document);
  expect((await documentFor(undefined, exact + '&view=index')).document.paths).toEqual({});
});

test('a gated tester sees only in-scope operations of the gates it holds', async () => {
  const { served, visible } = await discovered(gated.bearer);
  const ids = operationIds(served.document);
  expect(ids).toEqual(visible.map((operation) => operation.operationId).sort());
  expect(ids).toContain('fixture.gated_read');
  expect(ids).toContain('fixture.public_read');
  for (const operation of mountedOperations()) {
    const held =
      operation.exposure === 'public' || (operation.exposure === `gate:${group}` && operation.action === fixtureAction);
    expect(ids.includes(operation.operationId)).toBe(held);
  }
});

test('platform staff see public operations and in-scope ordinary gates through gate:any', async () => {
  const { served, visible } = await discovered(staff.bearer);
  const ids = operationIds(served.document);
  const mounted = mountedOperations()
    .filter(
      (operation) =>
        operation.exposure === 'public' ||
        ((operation.requiredActions ?? [operation.action]).every((action) => clientScopes.includes(action)) &&
          (operation.requiredExposures ?? [operation.exposure]).every(
            (exposure) => !requiresExplicitExposureGrant(exposure.slice(5)),
          )),
    )
    .map((operation) => operation.operationId)
    .sort();
  expect(ids).toEqual(mounted);
  expect(served.document.paths['/v1/libraryExports']?.post).toMatchObject({
    'x-required-actions': [
      'library_entry:list',
      'library_entry:read',
      'copy:list',
      'progress_session:list',
      'progress_session:read',
      'collection:read',
    ],
    'x-required-exposures': [
      'gate:library_portability',
      'gate:personal_library',
      'gate:reading_progress',
      'gate:collections',
    ],
  });
  const { body } = await get('/v1/platform/exposure', staff.bearer);
  for (const operation of LIBRARY_OPERATION_MARKERS) {
    expect(ids).toContain(operation);
    expect(body.admitted).toContain(operation);
  }
  expect(ids).toEqual(visible.map((operation) => operation.operationId).sort());
  expect(served.response.headers.get('cache-control')).toBe('no-store');
});

test('a closed Library operation needs the complete scope set even for a wildcard gate holder', async () => {
  const partial = await issue(staff.email, ['follow:list', 'library_entry:list', 'library_entry:update', 'copy:list']);
  const { document } = await documentFor(partial, '?view=index');
  const ids = operationIds(document);
  for (const id of ['library_entry.list', 'follow.list', 'library_bangumi.preview', 'library_copy_archive.page'])
    expect(ids).toContain(id);
  const { body } = await get('/v1/platform/exposure', partial);
  for (const id of [
    'library_completion.list',
    'library_continue.list',
    'library_record.followed',
    'library_export.create',
    'library_copy_archive.progress_page',
    'library_import_anilist.preview',
  ]) {
    expect(ids).not.toContain(id);
    expect(body.admitted).not.toContain(id);
  }
  const updateOnly = await issue(staff.email, ['library_entry:update']);
  const limited = operationIds((await documentFor(updateOnly, '?view=index')).document);
  expect(limited).toContain('library_bangumi.preview');
  expect(limited).not.toContain('library_bangumi.review');
});

test('Geo exposes only the exact group held directly by the actor and any delegated principal', async () => {
  const clock = clockTime;
  clockTime = new Date(Date.now() - 1000);
  const transactionId = Bun.randomUUIDv7();
  const readAction = `gate:${GEO_READ_GATE}`;
  const broadGrant = {
    resource: PLATFORM_RESOURCE,
    subject: { kind: 'active_accounts' },
    actions: [readAction],
    valid: '(,)',
  };
  async function expectGeo(bearer: string | undefined, allowed: readonly string[]) {
    const { served, visible } = await discovered(bearer);
    expect(served.response.status).toBe(200);
    expect(served.response.headers.get('cache-control')).toBe('no-store');
    const ids = operationIds(served.document);
    const exposure = await get('/v1/platform/exposure', bearer);
    expect(exposure.response.status).toBe(200);
    expect(exposure.response.headers.get('cache-control')).toBe('no-store');
    for (const { group, path, operationId } of geoFixtures) {
      const admitted = await get(path, bearer);
      const allowedHere = allowed.includes(group);
      expect(admitted.response.status, group).toBe(allowedHere ? 200 : 403);
      expect(admitted.body).toEqual(
        allowedHere ? { value: group } : expect.objectContaining({ code: 'platform_closed' }),
      );
      expect(ids.includes(operationId)).toBe(allowedHere);
      expect(visible.some((operation) => operation.operationId === operationId)).toBe(allowedHere);
      expect((exposure.body.admitted as string[]).includes(group)).toBe(allowedHere);
    }
  }
  try {
    for (const { group } of geoFixtures)
      expect((await post(`/v1/platform/exposure/${group}:open`, staff.bearer)).response.status).toBe(403);
    expect((await post('/v1/grants', staff.bearer, broadGrant)).response.status).toBe(403);
    await expectGeo(undefined, []);
    await expectGeo(staff.bearer, []);
    await grant(staff.bearer, gated.accountId, readAction);
    await expectGeo(gated.bearer, [GEO_READ_GATE]);
    await expectGeo(await issue(gated.email, ['access:grant']), []);

    // A broad row already in storage cannot satisfy a delegated principal's exact grant.
    await pool.query(
      `INSERT INTO access.resource_grant
         (route, resource_id, subject_kind, subject_id, subject_role, action, valid, transaction_id)
       VALUES (0, $1, 'active_accounts', '00000000-0000-0000-0000-000000000000', '', $2, '(,)', $3)`,
      [PLATFORM_RESOURCE.id, readAction, transactionId],
    );
    const delegated = await delegatedBearer(gated, principal.accountId);
    await expectGeo(delegated, []);
    await grant(staff.bearer, principal.accountId, readAction);
    await expectGeo(delegated, [GEO_READ_GATE]);

    const revoked = await post('/v1/grants:revoke', staff.bearer, {
      ...broadGrant,
      subject: { kind: 'account', id: principal.accountId },
    });
    expect(revoked.response.status).toBe(200);
    clockTime = new Date();
    await expectGeo(delegated, []);
    await expectGeo(gated.bearer, [GEO_READ_GATE]);
  } finally {
    await pool.query('DELETE FROM access.resource_grant WHERE transaction_id = $1', [transactionId]);
    clockTime = clock;
  }
}, 120_000);

test('the mounted Geo query observes a direct grant and revocation with private responses', async () => {
  const clock = clockTime;
  clockTime = new Date(Date.now() - 1000);
  const action = `gate:${GEO_READ_GATE}`;
  const revoke = () =>
    post('/v1/grants:revoke', staff.bearer, {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: ordinary.accountId },
      actions: [action],
      valid: '(,)',
    });
  let granted = false;
  try {
    const bearer = await issue(ordinary.email, ['geo:read']);
    async function expectQuery(status: number, code: string) {
      const result = await post('/v1/geo/query', bearer, { window: { kind: 'contains', point: [139.7, 35.6] } });
      expect(result.response.status).toBe(status);
      expect(result.response.headers.get('cache-control')).toBe('private, no-store');
      expect(result.body).toMatchObject({ code });
    }
    await expectQuery(403, 'platform_closed');

    await grant(staff.bearer, ordinary.accountId, action);
    granted = true;
    // This Kernel fixture omits the Geo producer, so reaching its reader yields dependency_unavailable.
    await expectQuery(503, 'dependency_unavailable');

    const revoked = await revoke();
    expect(revoked.response.status).toBe(200);
    granted = false;
    clockTime = new Date();
    await expectQuery(403, 'platform_closed');
  } finally {
    try {
      if (granted) await revoke();
    } finally {
      clockTime = clock;
    }
  }
}, 120_000);

test('review requires its own gate, scope and Global action even on replay through a delegated client', async () => {
  const clock = clockTime;
  clockTime = new Date(Date.now() - 1000);
  const deps = { pool, access, routeKey: testRouteKey(), clock: () => new Date(clockTime) };
  const deadline = () => Date.now() + 15_000;
  const gate = 'gate:video_review';
  const action = 'video:review';
  const aid = ordinary.accountId;
  const scopes = [action, 'video:view', 'video:master'];
  const revoke = (id: string, permission: string) =>
    post('/v1/grants:revoke', staff.bearer, {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id },
      actions: [permission],
      valid: '(,)',
    });
  try {
    const actor = await viewerFor(await issue(ordinary.email, scopes));
    const governor = await viewerFor(staff.bearer);
    expect((await post('/v1/platform/exposure/video_review:open', staff.bearer)).response.status).toBe(403);
    expect(await canVideo(deps, governor, action, deadline())).toBe(false);
    await grant(staff.bearer, aid, gate);
    expect(await canVideo(deps, actor, action, deadline())).toBe(false);
    await grant(staff.bearer, aid, action);
    expect(await canVideo(deps, actor, action, deadline())).toBe(true);
    expect(await canVideo(deps, await viewerFor(ordinary.bearer), action, deadline())).toBe(false);
    const bearer = await delegatedBearer({ ...ordinary, scopes }, staff.accountId);
    const delegated = await viewerFor(bearer);
    if (delegated.kind !== 'account') throw new Error('Expected a delegated account');
    expect(await canVideo(deps, delegated, action, deadline())).toBe(false);
    await grant(staff.bearer, staff.accountId, gate);
    expect(await canVideo(deps, governor, 'video:view', deadline())).toBe(false);
    expect(await canVideo(deps, governor, 'video:master', deadline())).toBe(false);
    expect(await canVideo(deps, delegated, action, deadline())).toBe(true);
    const discovery = await discovered(bearer);
    expect(discovery.visible.some((operation) => operation.action === action)).toBe(true);
    const key = Bun.randomUUIDv7();
    let eligible = true;
    const execute = () =>
      runCommand(
        pool,
        {
          ...principalCommandIdentity(delegated),
          partition: 91,
          deadline: deadline(),
          clock: deps.clock,
          authorization: hostedMediaAuthorization(deps, delegated, action, 91, deadline(), async () => eligible),
          receipt: { kind: 'test.video.review', key, digest: Buffer.alloc(32) },
        },
        async () => ({ value: { reviewed: true }, events: [{ type: 'com.rezics.fixture.reviewed.v1', data: {} }] }),
      );
    expect((await execute()).replayed).toBe(false);
    expect((await execute()).replayed).toBe(true);
    eligible = false;
    await expect(execute()).rejects.toMatchObject({ code: 'not_found' });
    eligible = true;
    expect((await revoke(staff.accountId, gate)).response.status).toBe(200);
    clockTime = new Date();
    await expect(execute()).rejects.toMatchObject({ code: 'platform_closed' });
    expect(await canVideo(deps, actor, action, deadline())).toBe(true);
    expect((await revoke(aid, action)).response.status).toBe(200);
    clockTime = new Date();
    expect(await canVideo(deps, actor, action, deadline())).toBe(false);
  } finally {
    clockTime = clock;
  }
}, 120_000);

test('an opened group appears for everyone from T and disappears again at close', async () => {
  // Command T must precede the evidence deadline, which sits a request budget past wall-clock now.
  const opening = new Date(Date.now() - 180_000 - (tag.charCodeAt(0) % 40) * 1000);
  clockTime = new Date(opening);
  let opened = false;
  try {
    const before = await discovered();
    expect(operationIds(before.served.document)).not.toContain('fixture.gated_read');

    const open = await post(`/v1/platform/exposure/${group}:open`, staff.bearer);
    expect(open.response.status, JSON.stringify(open.body)).toBe(200);
    expect(open.body).toMatchObject({ exposure: { group, open: true, changed: true } });
    opened = true;

    for (const bearer of [undefined, ordinary.bearer, gated.bearer]) {
      const view = await discovered(bearer);
      expect(operationIds(view.served.document)).toContain('fixture.gated_read');
      expect(view.visible.some((operation) => operation.operationId === 'fixture.gated_read')).toBe(true);
      const admitted = await get('/v1/gated-fixture', bearer);
      expect(admitted.response.status).toBe(200);
      expect(admitted.body).toEqual({ value: 'gated' });
    }

    clockTime = new Date(opening.getTime() - 1);
    const earlier = await discovered();
    expect(operationIds(earlier.served.document)).not.toContain('fixture.gated_read');
    const earlyAdmission = await get('/v1/gated-fixture');
    expect(earlyAdmission.response.status).toBe(403);
    expect(earlyAdmission.body).toMatchObject({ code: 'platform_closed' });

    clockTime = new Date(opening.getTime() + 1);
    const close = await post(`/v1/platform/exposure/${group}:close`, staff.bearer);
    expect(close.response.status).toBe(200);
    expect(close.body).toMatchObject({ exposure: { group, open: false, changed: true } });
    opened = false;
    const restored = await discovered(ordinary.bearer);
    expect(operationIds(restored.served.document)).not.toContain('fixture.gated_read');
    const closedAgain = await get('/v1/gated-fixture', ordinary.bearer);
    expect(closedAgain.response.status).toBe(403);
    expect(closedAgain.body).toMatchObject({ code: 'platform_closed' });
  } finally {
    if (opened) {
      clockTime = new Date(opening.getTime() + 1);
      await post(`/v1/platform/exposure/${group}:close`, staff.bearer);
    }
    clockTime = new Date('2026-06-01T12:00:00.000Z');
  }
});

test('ordinary Library opening leaves the mounted personal portability routes closed', async () => {
  const bearer = await issue(ordinary.email, libraryScopes);
  const opening = new Date(Date.now() - 180_000);
  const opened: string[] = [];
  const originalClock = clockTime;
  clockTime = opening;
  try {
    for (const group of ['personal_library', 'reading_progress']) {
      const result = await post(`/v1/platform/exposure/${group}:open`, staff.bearer);
      expect(result.response.status, JSON.stringify(result.body)).toBe(200);
      opened.push(group);
      if (group === 'personal_library') {
        const partial = await documentFor(bearer, '?view=index');
        expect(operationIds(partial.document)).toContain('library_entry.list');
        expect(operationIds(partial.document)).not.toContain('library_completion.list');
        expect(operationIds(partial.document)).not.toContain('library_continue.list');
        expect(operationIds(partial.document)).not.toContain('library_record.followed');
        expect((await get('/v1/libraryContinue', bearer)).body).toMatchObject({ code: 'platform_closed' });
        expect((await get('/v1/libraryCompletions', bearer)).body).toMatchObject({ code: 'platform_closed' });
      }
    }

    const { body } = await get('/v1/platform/exposure', bearer);
    expect(body.admitted).toContain('library_completion.list');
    expect(body.admitted).toContain('library_continue.list');
    expect(body.admitted).not.toContain('library_record.followed');
    // Opening both groups publishes the contract. The credential still needs both list scopes.
    const partial = await issue(ordinary.email, ['library_entry:list']);
    const index = await documentFor(partial, '?view=index&operationId=library_continue.list');
    expect(index.document.paths['/v1/libraryContinue']?.get).toEqual({
      operationId: 'library_continue.list',
      'x-action': 'library_entry:list',
      'x-exposure': 'gate:personal_library',
      'x-required-actions': ['library_entry:list', 'progress_session:list'],
      'x-required-exposures': ['gate:personal_library', 'gate:reading_progress'],
    });
    const missing = await get('/v1/libraryContinue', partial);
    expect(missing.body).toMatchObject({ code: 'forbidden' });
    expect(missing.response.headers.get('www-authenticate')).toContain('insufficient_scope');
    expect((await get('/v1/platform/exposure', partial)).body.admitted).not.toContain('library_continue.list');
    expect((await get('/v1/libraryCompletions', partial)).body).toMatchObject({ code: 'forbidden' });
    expect((await get('/v1/platform/exposure', partial)).body.admitted).not.toContain('library_completion.list');
    expect(body.admitted).toContain('personal_library');
    expect(body.admitted).not.toContain('library_portability');

    const { document } = await documentFor(bearer);
    const visible = operationIds(document);
    for (const operation of ['library_entry.list', 'follow.list', 'library_continue.list'])
      expect(visible).toContain(operation);
    const portability = mountedOperations().filter(({ operationId }) =>
      /^library_(export|import_anilist|import_goodreads|bangumi|mal|vndb|vndb_labels)\./.test(operationId),
    );
    expect(portability.length).toBeGreaterThan(6);
    for (const { operationId, exposure } of portability) {
      expect(exposure, operationId).toBe('gate:library_portability');
      expect(visible).not.toContain(operationId);
    }

    const id = newId(routeOf(ordinary.accountId)!);
    for (const path of [
      `/v1/libraryExports/${id}`,
      `/v1/libraryImports/anilist/${id}`,
      `/v1/libraryImports/bangumi/${id}`,
      `/v1/libraryImports/mal/${id}`,
      `/v1/libraryImports/vndb/${id}`,
      `/v1/libraryImports/vndb/${id}/labels`,
    ]) {
      const denied = await get(path, bearer);
      expect(denied.response.status, path).toBe(403);
      expect(denied.body, path).toMatchObject({ code: 'platform_closed' });
    }
  } finally {
    clockTime = new Date(opening.getTime() + 1);
    for (const group of opened) await post(`/v1/platform/exposure/${group}:close`, staff.bearer);
    clockTime = originalClock;
  }
});

test('served OpenAPI and visibleOperations agree with admission on every fixture route', async () => {
  const delegated = await delegatedBearer(gated, principal.accountId);
  const personas: { bearer?: string; name: string; allowed: readonly string[] }[] = [
    { name: 'anonymous', allowed: [] },
    { name: 'ordinary', bearer: ordinary.bearer, allowed: [] },
    { name: 'tester', bearer: gated.bearer, allowed: ['fixture.gated_read'] },
    { name: 'tester-without-operation-scopes', bearer: await issue(gated.email, ['access:grant']), allowed: [] },
    { name: 'staff', bearer: staff.bearer, allowed: ['fixture.gated_read', 'fixture.gated_inspect'] },
    { name: 'delegated', bearer: delegated, allowed: [] },
  ];

  async function agree(name: string, bearer: string | undefined, allowed: readonly string[]) {
    const { served, visible } = await discovered(bearer);
    expect(served.response.status).toBe(200);
    const ids = operationIds(served.document);
    expect(ids, name).toEqual(visible.map((operation) => operation.operationId).sort());
    for (const fixture of fixtures) {
      const admission = await get(fixture.path, bearer);
      const listed = ids.includes(fixture.operationId);
      const shown = visible.some((operation) => operation.operationId === fixture.operationId);
      const expected = fixture.exposure === 'public' || allowed.includes(fixture.operationId);
      expect(admission.response.status, `${name} ${fixture.operationId}`).toBe(expected ? 200 : 403);
      if (expected) {
        expect(listed, `${name} ${fixture.operationId}`).toBe(true);
        expect(shown, `${name} ${fixture.operationId}`).toBe(true);
      } else {
        expect(admission.response.status, name).toBe(403);
        expect(admission.body, name).toMatchObject({ code: 'platform_closed' });
        expect(listed, `${name} ${fixture.operationId}`).toBe(false);
        expect(shown, `${name} ${fixture.operationId}`).toBe(false);
      }
    }
  }

  for (const persona of personas) await agree(persona.name, persona.bearer, persona.allowed);

  await grant(staff.bearer, principal.accountId, groupAction);
  await agree('delegated-with-principal', delegated, ['fixture.gated_read']);

  const organizationId = newId(0x3456);
  const organizationRoute = routeOf(organizationId)!;
  const transactionId = Bun.randomUUIDv7();
  await pool.query(
    `INSERT INTO access.account (route, account_id, kind, state, transaction_id)
     VALUES ($1, $2, 'organization', 'active', $3)`,
    [organizationRoute, organizationId, transactionId],
  );
  await createMembershipInverseCommands({ pool }).reserve({
    accountId: ordinary.accountId,
    principal: { kind: 'organization', id: organizationId },
    key: `discovery-${organizationId}`,
  });
  await pool.query(
    `INSERT INTO access.organization_member
       (route, organization_id, member_account_id, role, valid, transaction_id)
     VALUES ($1, $2, $3, 'member', '(,)', $4)`,
    [organizationRoute, organizationId, ordinary.accountId, transactionId],
  );
  const roleGrant = await post('/v1/grants', staff.bearer, {
    resource: PLATFORM_RESOURCE,
    subject: { kind: 'organization', id: organizationId, role: 'member' },
    actions: [groupAction],
    valid: '(,)',
  });
  expect(roleGrant.response.status, JSON.stringify(roleGrant.body)).toBe(201);
  const organizationBearer = await issue(ordinary.email, [fixtureAction, siblingAction]);
  await agree('organization-role-only', organizationBearer, ['fixture.gated_read', 'fixture.gated_inspect']);

  await grant(staff.bearer, ordinary.accountId, groupAction);
  await pool.query(
    `INSERT INTO access.resource_denial
       (route, resource_id, subject_id, subject_role, action, reason, valid, transaction_id)
     VALUES (0, $1, $2, 'member', $3, 'resource', '(,)', $4)`,
    [PLATFORM_RESOURCE.id, organizationId, groupAction, transactionId],
  );
  await agree('organization-role-denial-with-direct-grant', organizationBearer, []);

  const invalid = await kernel.handle(
    new Request('http://kernel.test/v1/openapi.json', { headers: { authorization: 'Bearer not-a-token' } }),
  );
  expect(invalid.status).toBe(401);
});

test('discovery checks each eligible closed group once at the openings clock', async () => {
  const source = kernel.routes.find((route) => route.path === '/v1/gated-fixture')!;
  const detail = source.hooks!.detail!;
  const openGroup = `discovery_open_${tag}`;
  await pool.query(
    `INSERT INTO access.exposure_opening ("group", valid, transaction_id)
     VALUES ($1, '[2026-06-01,2026-06-02)', $2)`,
    [openGroup, Bun.randomUUIDv7()],
  );
  const routes = [
    ...kernel.routes.filter((route) => fixtures.some((fixture) => fixture.path === route.path)),
    {
      ...source,
      path: '/v1/discovery-out-of-scope',
      hooks: {
        ...source.hooks,
        detail: {
          ...detail,
          operationId: 'fixture.out_of_scope',
          'x-action': 'fixture:other',
          'x-exposure': 'gate:discovery_unscoped',
        },
      },
    },
    {
      ...source,
      path: '/v1/discovery-open',
      hooks: {
        ...source.hooks,
        detail: { ...detail, operationId: 'fixture.open_group', 'x-exposure': `gate:${openGroup}` },
      },
    },
  ];
  const viewer = await viewerFor(staff.bearer);
  const deadline = Date.now() + 15_000;
  const clock = () => new Date('2026-06-01T12:00:00.000Z');
  const formula = spyOn(accessModule, 'authorizePlatformGate').mockResolvedValue(true);
  try {
    const visible = await visibleOperations({ viewer, pool, access, routes, deadline, clock });
    expect(visible.map((operation) => operation.operationId).sort()).toEqual([
      'fixture.gated_inspect',
      'fixture.gated_read',
      'fixture.open_group',
      'fixture.public_read',
    ]);
    expect(formula).toHaveBeenCalledTimes(1);
    expect(formula).toHaveBeenCalledWith(
      access,
      viewer,
      [groupAction, 'gate:any'],
      fixtureAction,
      PLATFORM_RESOURCE,
      { pool, deadline },
      clock().toISOString(),
      undefined,
    );
  } finally {
    formula.mockRestore();
  }
});
