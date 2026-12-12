import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { createAuthService } from '@rezics/auth';
import { fromPlainText } from '@rezics/document';
import { exportJWK, generateKeyPair } from 'jose';
import { createHmac, randomUUID } from 'node:crypto';
import { encodeCursor } from '../../src/tokens/cursor.ts';
import { Pool } from 'pg';
import { createAccess } from '../../src/access/index.ts';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import resourceRoles from '../../src/access/resource-roles.json';
import { readAccount } from '../../src/access/account-data.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { applyReportEffect } from '../../src/content/report-effect.ts';
import { createTurnstileVerifier } from '../../src/content/turnstile.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { committedOpenApi } from '../support/committed-openapi.ts';
import { isProblemSchema } from '../../src/http/openapi.ts';
import { ProblemError, problemResponse } from '../../src/http/problem.ts';
import { actionCatalogue } from '../../src/http/request.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { anonymousCommandTarget } from '../../src/command/request.ts';
import { installRealmMember, provisionNativeDiscussionPlace } from './support/native-board-host.ts';
import { recordDiscussionPost } from './support/discussion-place-seed.ts';
import { checkGrowth, openGrowthDatabase } from '../support/growth.ts';
import { createAuthDatabase } from '../support/auth-database.ts';
import { trustedAccessPorts } from '../support/trusted-access.ts';
import { dropTestDatabase } from '../support/drop-test-database.ts';
import { configureTestReceiptKeys, testReceiptKeys } from '../support/receipt-keys.ts';
import { seedReportGrowth, type ReportGrowthRow } from './support/report-growth.ts';

const routeKey = new Uint8Array(32).fill(47);
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(48)]]) };
const receiptKeys = testReceiptKeys();
const secret = 'report-http-test-budget-secret-at-least-32-bytes';
const reportEvent = 'com.rezics.content.report.created.v1';
const paths = [
  '/v1/reports/{id}',
  '/v1/publication-places/{placeId}/reports',
  '/v1/realms/{realmId}/reports',
  '/v1/threads/{id}/reports',
  '/v1/posts/{id}/reports',
];

// This emulates remote Siteverify transport. Only opaque, one-use provider tokens
// succeed; JSON booleans never enter the trusted verifier contract.
function provider() {
  const issued = new Set<string>();
  let calls = 0;
  const verifier = createTurnstileVerifier({
    secret: 'provider-test-secret',
    hostname: 'kernel.test',
    action: 'report',
    fetch: async (url, init) => {
      calls++;
      expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
      const form = new URLSearchParams(String(init?.body));
      expect(form.get('secret')).toBe('provider-test-secret');
      expect(init?.signal).toBeDefined();
      const token = form.get('response')!;
      if (token === 'provider-unavailable') return new Response('', { status: 503 });
      return Response.json({ success: issued.delete(token), hostname: 'kernel.test', action: 'report' });
    },
  });
  return {
    verifier,
    get calls() {
      return calls;
    },
    mint() {
      const token = randomUUID();
      issued.add(token);
      return token;
    },
  };
}

test('report routes publish closed schemas, shared report cost, actions and problem responses', () => {
  const document = committedOpenApi();
  const post = document.paths['/v1/reports']?.post;
  expect(post).toBeDefined();
  expect(post?.['x-action']).toBe('report:create');
  expect(post?.['x-rate-limit']).toEqual({ family: 'report', units: 1 });
  expect(post?.security).toHaveLength(2);
  expect(post?.security).toContainEqual({ bearerAuth: [] });
  expect(post?.security).toContainEqual({});
  const body = post?.requestBody?.content?.['application/json']?.schema;
  expect(body).toMatchObject({ additionalProperties: false });
  expect(body).toHaveProperty('properties.botToken');
  expect(body).not.toHaveProperty('properties.verified');
  for (const code of [400, 401, 403, 404, 413, 422, 429, 500, 503])
    expect(
      isProblemSchema(
        post?.responses?.[code]?.content?.['application/problem+json']?.schema,
        document.components.schemas,
      ),
    ).toBe(true);
  for (const path of paths) {
    const get = document.paths[path]?.get;
    expect(get).toBeDefined();
    expect(get?.['x-action']).toBe(path === '/v1/reports/{id}' ? 'account:read' : 'moderation:read_reports');
    expect(get?.['x-rate-limit']).toBeUndefined();
    expect(get?.security).toEqual([{ bearerAuth: [] }]);
    expect(
      isProblemSchema(
        get?.responses?.[404]?.content?.['application/problem+json']?.schema,
        document.components.schemas,
      ),
    ).toBe(true);
  }
});

test('read_reports problems are read effects regardless of method', async () => {
  for (const method of ['GET', 'POST']) {
    const response = problemResponse(new ProblemError('not_found'), {
      method,
      id: randomUUID(),
      action: 'moderation:read_reports',
    });
    expect(await response.json()).toMatchObject({ effect_status: 'not_applicable', code: 'not_found' });
  }
});

describe('real migrated report HTTP and shared admission', () => {
  let db: Awaited<ReturnType<typeof openGrowthDatabase>>;
  let authPool: Pool;
  let auth: Awaited<ReturnType<typeof createAuthService>>;
  let app: ReturnType<typeof createKernel>;
  let noVerifier: ReturnType<typeof createKernel>;
  const remote = provider();
  const author = newId(0x1234);
  const moderator = newId(0x2345);
  const other = newId(0x3456);
  let first: Awaited<ReturnType<typeof discussion>>;
  let grantor: string;
  let grantorBearer: string;
  let peer = 0;
  const roleRanges = new Map<string, string>();
  const issuer = 'https://report-auth.test';
  const audience = 'https://kernel.test';
  const password = 'report fixture password for native issuance';
  const actions = [
    'report:create',
    'board:read',
    'thread:create',
    'moderation:read_reports',
    'moderation:takedown',
    'access:grant',
    'realm:create',
    'realm:manage',
    'realm:read',
    'realm:participate',
    'context:read',
    'thread:read',
    'post:read',
  ];
  const authDatabase = `reports_auth_${process.pid}`;
  const approvals = new Set<string>();
  const input = (targetId = first.threadId, kind: 'thread' | 'realm' = 'thread') => ({
    target: { kind, id: targetId },
    reason: 'spam',
    evidence: 'Report evidence',
  });

  beforeAll(async () => {
    db = await openGrowthDatabase();
    configureTestReceiptKeys(db.pool, receiptKeys);
    const authUrl = await createAuthDatabase(db.url, authDatabase);
    authPool = new Pool({ connectionString: authUrl });
    const signingKey = {
      ...(await exportJWK((await generateKeyPair('ES256', { extractable: true })).privateKey)),
      kid: 'report-http',
      alg: 'ES256',
    };
    auth = await createAuthService({
      database: authPool,
      issuer,
      audience,
      secret: 'report-auth-test-secret-at-least-32-bytes',
      signing: { activeKid: signingKey.kid, privateKeys: [signingKey] },
      trustedAccess: trustedAccessPorts({
        async readAccount(id) {
          const row = await readAccount(db.admin, routeOf(id)!, id);
          return (
            row && {
              accountId: row.accountId,
              kind: row.kind,
              state: row.state,
              authnEpoch: Number(row.minimumAuthnEpoch),
              automated: false,
            }
          );
        },
        async authorizeProvisioning(reference) {
          if (!approvals.delete(reference)) throw new Error('Missing fixture provisioning approval');
          return { accountId: reference };
        },
      }),
    });
    await auth.internal.registerClient({ clientId: 'web', firstParty: true, scopes: actions });
    const access = (config: Parameters<typeof createAccess>[0]) =>
      createAccess({
        ...config,
        resourceRoles: {
          roles: { ...resourceRoles.roles, 'report.moderator': ['moderation:read_reports'] },
          types: resourceRoles.types,
        },
        auth: {
          issuer,
          audience,
          jwksUrl: `${issuer}/.well-known/jwks.json`,
          fetch: async (url, init) => auth.handler(new Request(url, init)),
        },
      });
    const dependencies = {
      pool: db.pool,
      routeKey,
      tokens,
      receiptKeys,
      access,
      writeRate: createWriteRateLimiter({ secret }),
      // Distinct trusted network fixtures keep unrelated scenarios and seed
      // requests within native budgets without changing product limits.
      ratePeer: () => `2001:db8:${(++peer).toString(16)}::1`,
    };
    app = createKernel({ ...dependencies, reports: { anonymousVerifier: remote.verifier } });
    noVerifier = createKernel(dependencies);
    for (const id of [author, moderator, other]) await provision(id);
  });

  async function provision(id: string) {
    approvals.add(id);
    await db.admin.query(
      "INSERT INTO access.account (route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','pending',$2)",
      [routeOf(id), id],
    );
    await auth.internal.provisionPassword({ authorization: id, email: `${id}@example.test`, password });
    await db.admin.query("UPDATE access.account SET state='active' WHERE route=$1 AND account_id=$2", [
      routeOf(id),
      id,
    ]);
  }
  beforeEach(async () => {
    roleRanges.clear();
    grantor = newId(0x3467);
    await provision(grantor);
    await db.admin.query(
      `INSERT INTO access.resource_grant
         (route,resource_id,subject_kind,subject_id,subject_role,action,valid,transaction_id)
       SELECT $1,$2,'identity',$3,'',action,'(,)'::tstzrange,$4
       FROM unnest($5::text[]) AS action`,
      [PLATFORM_RESOURCE.route, PLATFORM_RESOURCE.id, grantor, randomUUID(), ['realm:create', 'context:read']],
    );
    grantorBearer = await issue(grantor);
    first = await discussion('Report A', 0x4567);
  });
  afterAll(async () => {
    await authPool?.end();
    if (db) {
      await dropTestDatabase(db.admin, authDatabase);
      await db.close();
    }
  });

  async function issue(id: string, scopes = actions) {
    const signed = await auth.handler(
      new Request(`${issuer}/signin`, {
        method: 'POST',
        headers: { origin: issuer, 'content-type': 'application/json' },
        body: JSON.stringify({ email: `${id}@example.test`, password, client_id: 'web', scope: scopes }),
      }),
    );
    expect(signed.status).toBe(200);
    const cookie = signed.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
    const issued = await auth.handler(
      new Request(`${issuer}/token`, {
        method: 'POST',
        headers: { origin: issuer, 'content-type': 'application/json', cookie },
        body: '{}',
      }),
    );
    expect(issued.status).toBe(200);
    return ((await issued.json()) as { access_token: string }).access_token;
  }
  async function call(
    method: string,
    path: string,
    body?: unknown,
    options: { key?: string | null; bearer?: string; kernel?: typeof app } = {},
  ) {
    const response = await (options.kernel ?? app).handle(
      new Request(`http://kernel.test${path}`, {
        method,
        headers: {
          ...(options.bearer ? { authorization: `Bearer ${options.bearer}` } : {}),
          ...(method === 'GET' || options.key === null
            ? {}
            : { 'idempotency-key': JSON.stringify(options.key ?? randomUUID()) }),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    return { response, body: await response.json() };
  }
  async function discussion(label: string, route: number) {
    const place = await provisionNativeDiscussionPlace(
      app,
      db.pool,
      { bearer: grantorBearer },
      {
        label,
        origin: 'http://kernel.test',
      },
    );
    // Use a fixed Thread route without standing grants so the explicit grant and scope remain independent.
    const { id: threadId } = await recordDiscussionPost(db.pool, place, {
      route,
      author: grantor,
      text: 'Reported content',
      at: new Date().toISOString(),
    });
    for (const id of [threadId, place.realmId, place.policyId]) {
      await db.admin.query(
        `INSERT INTO access.resource_grant
           (route,resource_id,subject_kind,subject_id,subject_role,action,valid,transaction_id)
         SELECT $1,$2,'identity',$3,'',action,'(,)'::tstzrange,$4
         FROM unnest($5::text[]) AS action ON CONFLICT DO NOTHING`,
        [
          routeOf(id),
          id,
          grantor,
          randomUUID(),
          ['access:grant', 'report:create', 'moderation:read_reports', 'thread:create', 'board:read'],
        ],
      );
    }
    return { ...place, threadId };
  }
  const anotherDiscussion = () => discussion('Report B', 0x789a);
  const queue = (realmId = first.realmId) => `/v1/publication-places/${realmId}/reports?kind=discussion`;

  function queueRow(targetKind: 'thread' | 'post', targetId: string, createdAt: string): ReportGrowthRow {
    return {
      reportId: newId(0x6234),
      reportRoute: 0x6234,
      targetKind,
      targetId,
      targetRoute: routeOf(targetId)!,
      createdAt,
      transactionId: randomUUID(),
      idempotencyKey: randomUUID(),
    };
  }

  async function seedQueue(rows: ReportGrowthRow[]) {
    await seedReportGrowth(db.admin, rows);
    await db.admin.query(
      `INSERT INTO content.publication_report_candidate (route,board_id,report_route,report_id,target_kind,target_id,created_at)
       SELECT $1,$2,report_route,report_id,target_kind,target_id,created_at FROM content.report_target
       WHERE report_id=ANY($3::uuid[])`,
      [routeOf(first.policyId), first.policyId, rows.map((row) => row.reportId)],
    );
  }

  async function effects() {
    // Administrative inspection is outside measured production operations.
    // Mounted fixture grants have their own receipts/effects. This snapshot
    // follows the report operation, including the actual private record table.
    return Promise.all(
      [
        { table: 'core.receipt', where: "WHERE command_kind='content.report.create'" },
        { table: 'core.outbox', where: `WHERE type='${reportEvent}'` },
        { table: 'content.report', where: '' },
        { table: 'content.thread', where: '' },
        { table: 'content.publication_policy', where: '' },
        { table: 'community.realm', where: '' },
      ].map(
        async ({ table, where }) =>
          (await db.admin.query(`SELECT to_jsonb(r) AS row FROM ${table} r ${where} ORDER BY to_jsonb(r)::text`)).rows,
      ),
    );
  }
  async function create(targetId = first.threadId, key: string = randomUUID(), kind: 'thread' | 'realm' = 'thread') {
    const proof = remote.mint();
    const before = remote.calls;
    const result = await call('POST', '/v1/reports', { ...input(targetId, kind), botToken: proof }, { key });
    expect(result.response.status).toBe(201);
    expect(Object.keys(result.body)).toEqual(['reportId']);
    expect(result.response.headers.get('location')).toBe(`/v1/reports/${result.body.reportId}`);
    expect(remote.calls - before).toBe(1);
    expect(JSON.stringify(await effects())).not.toContain(proof);
    return result.body.reportId as string;
  }
  async function permission(path: string, body: unknown) {
    const result = await call('POST', path, body, { bearer: grantorBearer });
    if (!result.response.ok)
      throw new Error(`Fixture permission ${path}: ${result.response.status} ${JSON.stringify(result.body)}`);
    return result.body as { grant: { valid: string } };
  }
  async function grant(id: string, action: string, target = first.threadId) {
    await permission('/v1/grants', {
      resource: { route: routeOf(target), id: target },
      subject: { kind: 'account', id },
      actions: [action],
      valid: '(,)',
    });
  }
  async function assignRole(enabled: boolean, role: string, target: string) {
    const rangeKey = `${target}:${role}`;
    if (!enabled && !roleRanges.has(rangeKey)) return;
    const result = await permission(enabled ? '/v1/roleGrants' : '/v1/roleGrants:revoke', {
      resource: { route: routeOf(target), id: target },
      subject: { kind: 'account', id: moderator },
      role,
      valid: enabled ? '(,)' : roleRanges.get(rangeKey),
    });
    if (enabled) roleRanges.set(rangeKey, result.grant.valid);
    else roleRanges.delete(rangeKey);
  }
  async function moderation(enabled: boolean, place = first) {
    for (const target of [place.realmId, place.threadId]) await assignRole(enabled, 'report.moderator', target);
  }
  async function barrier(reportId: string) {
    const rows = await db.admin.query(
      "SELECT * FROM core.outbox WHERE partition_no=$1 AND type=$2 AND data->>'reportId'=$3 ORDER BY position,event_seq",
      [partitionOf(routeOf(reportId)!), reportEvent, reportId],
    );
    expect(rows.rows).toHaveLength(1);
    for (const row of rows.rows) {
      const event: CloudEvent = {
        specversion: '1.0',
        id: row.id,
        source: `urn:rezics:log:${row.partition_no}.${row.epoch}`,
        type: reportEvent,
        subject: row.subject,
        time: row.recorded_at.toISOString(),
        datacontenttype: 'application/json',
        sequence: String(row.position).padStart(19, '0'),
        data: row.data,
      };
      await applyReportEffect(db.pool, event);
      await applyReportEffect(db.pool, event);
    }
  }

  test('anonymous proof missing invalid unavailable and absent verifier fail closed before receipts', async () => {
    expect(actionCatalogue(app).get('report:create')?.anonymous).toBe(true);
    const before = await effects();
    const key = randomUUID();
    for (const botToken of [undefined, 'invalid-proof', 'provider-unavailable']) {
      const result = await call('POST', '/v1/reports', { ...input(), ...(botToken ? { botToken } : {}) }, { key });
      expect(result.response.status).toBe(botToken === 'provider-unavailable' ? 503 : 403);
      expect(result.body.effect_status).toBe('not_applied');
      expect(result.body.reportId).toBeUndefined();
      expect(await effects()).toEqual(before);
    }
    const absent = await call(
      'POST',
      '/v1/reports',
      { ...input(), botToken: remote.mint() },
      { key, kernel: noVerifier },
    );
    expect(absent.response.status).toBe(404);
    expect(await effects()).toEqual(before);
    await create(first.threadId, key);
  });

  test('spoofed fields, oversized credentials, malformed targets and non-v4 anonymous keys reject without mutation', async () => {
    const before = await effects();
    for (const extra of [
      { verified: true },
      { actor: { kind: 'account', accountId: author } },
      { action: 'report:create' },
      { botToken: 'x'.repeat(2049) },
      { target: { kind: 'account', id: author } },
      { target: { kind: 'board', id: first.policyId } },
      { reason: '' },
      { evidence: 'x'.repeat(8193) },
    ]) {
      const result = await call('POST', '/v1/reports', { ...input(), botToken: remote.mint(), ...extra });
      expect(result.response.status).toBe(400);
    }
    for (const key of [null, 'bot-report', newId(0x1234)]) {
      const result = await call('POST', '/v1/reports', { ...input(), botToken: remote.mint() }, { key });
      expect(result.response.status).toBe(400);
    }
    expect(await effects()).toEqual(before);
  });

  test('fresh-proof case-normalized UUIDv4 replay has one record and effect; semantic changes conflict', async () => {
    const key = randomUUID();
    const second = await anotherDiscussion();
    const id = await create(first.threadId, key.toUpperCase());
    const before = await effects();
    expect(await create(first.threadId, key)).toBe(id);
    expect(await effects()).toEqual(before);
    for (const change of [
      { reason: 'other' },
      { evidence: 'Different evidence' },
      { target: { kind: 'thread', id: second.threadId } },
    ]) {
      const result = await call('POST', '/v1/reports', { ...input(), ...change, botToken: remote.mint() }, { key });
      expect(result.response.status).toBe(422);
      expect(result.body).toMatchObject({ code: 'idempotency_conflict', effect_status: 'not_applied' });
      expect(JSON.stringify(result.body)).not.toContain(id);
    }
    expect(await effects()).toEqual(before);
    await barrier(id);
  });

  test('revoked target public eligibility denies anonymous replay without stored report disclosure', async () => {
    const key = randomUUID();
    const id = await create(first.threadId, key);
    await db.admin.query("UPDATE community.realm SET visibility='protected' WHERE route=$1 AND realm_id=$2", [
      routeOf(first.realmId),
      first.realmId,
    ]);
    try {
      const before = await effects();
      const result = await call('POST', '/v1/reports', { ...input(), botToken: remote.mint() }, { key });
      expect(result.response.status).toBe(404);
      expect(result.body.code).toBe('not_found');
      expect(JSON.stringify(result.body)).not.toContain(id);
      expect(JSON.stringify(result.body)).not.toContain(input().evidence);
      expect(await effects()).toEqual(before);
    } finally {
      await db.admin.query("UPDATE community.realm SET visibility='public' WHERE route=$1 AND realm_id=$2", [
        routeOf(first.realmId),
        first.realmId,
      ]);
    }
  });

  test('account requires independent grant and scope without proof; invalid bearer never becomes anonymous', async () => {
    const before = await effects();
    const full = await issue(author);
    const denied = await call('POST', '/v1/reports', input(), { bearer: full, key: 'ordinary-account-key' });
    expect([403, 404]).toContain(denied.response.status);
    await grant(author, 'report:create');
    const noScope = await call('POST', '/v1/reports', input(), {
      bearer: await issue(author, ['board:read']),
      key: 'ordinary-account-key',
    });
    expect([403, 404]).toContain(noScope.response.status);
    const invalid = await call(
      'POST',
      '/v1/reports',
      { ...input(), botToken: remote.mint() },
      { bearer: 'invalid-token' },
    );
    expect(invalid.response.status).toBe(401);
    expect(invalid.body.code).toBe('invalid_credentials');
    expect(await effects()).toEqual(before);
    const calls = remote.calls;
    const positive = await call('POST', '/v1/reports', input(), { bearer: full, key: 'ordinary-account-key' });
    expect(positive.response.status).toBe(201);
    expect(remote.calls).toBe(calls);
  });

  test('report family exhaustion returns shared 429 without a second charge or command effects', async () => {
    const limited = createKernel({
      pool: db.pool,
      routeKey,
      tokens,
      receiptKeys,
      reports: { anonymousVerifier: remote.verifier },
      ratePeer: () => '198.51.100.147',
      writeRate: createWriteRateLimiter({
        secret,
        overrides: JSON.stringify({
          anonymous: { report: { maximum: 1, seconds: 86400 }, write: { maximum: 1, seconds: 86400 } },
        }),
      }),
    });
    const admitted = await call('POST', '/v1/reports', { ...input(), botToken: remote.mint() }, { kernel: limited });
    expect(admitted.response.status).toBe(201);
    const before = await effects();
    const calls = remote.calls;
    const second = await call('POST', '/v1/reports', { ...input(), botToken: remote.mint() }, { kernel: limited });
    expect(second.response.status).toBe(429);
    expect(second.response.headers.get('retry-after')).toMatch(/^[1-9][0-9]*$/);
    expect(second.body).toMatchObject({ code: 'rate_limited', effect_status: 'not_applied' });
    expect(await effects()).toEqual(before);
    expect(remote.calls).toBe(calls);
  });

  test('private inspection uses current moderator role, independently anchored reverse fill, and signed bounded pages', async () => {
    const second = await anotherDiscussion();
    let key = randomUUID();
    while (
      partitionOf(anonymousCommandTarget(routeKey, 'content.report.create', key).route) ===
      partitionOf(routeOf(first.threadId)!)
    )
      key = randomUUID();
    const id = await create(first.threadId, key);
    const otherId = await create(second.threadId);
    await barrier(id);
    await barrier(otherId);
    await moderation(true);
    await moderation(true, second);
    const bearer = await issue(moderator);
    const read = await call('GET', `/v1/reports/${id}`, undefined, { bearer });
    expect(read.response.status).toBe(200);
    expect(read.body.report).toMatchObject({ id, target: input().target, reason: input().reason });
    expect(partitionOf(routeOf(id)!)).not.toBe(partitionOf(routeOf(first.threadId)!));
    const page = await call('GET', `${queue()}&limit=1`, undefined, { bearer });
    expect(page.response.status).toBe(200);
    expect(page.body.reports).toHaveLength(1);
    expect(page.body.reports[0].target).toEqual(input().target);
    expect(page.body.reports.map((report: { id: string }) => report.id)).not.toContain(otherId);
    expect(page.body.next === null || typeof page.body.next === 'string').toBe(true);
    const invalidCursor = await call(
      'GET',
      `${queue()}&cursor=${encodeURIComponent(JSON.stringify({ id }))}`,
      undefined,
      { bearer },
    );
    expect(invalidCursor.response.status).toBe(400);
    expect((await call('GET', `${queue()}&limit=101`, undefined, { bearer })).response.status).toBe(400);
    await moderation(false);
    for (const credential of [bearer, await issue(author), await issue(other), undefined]) {
      for (const path of [`/v1/reports/${id}`, `/v1/reports/${newId(0xabcd)}`, queue()]) {
        const denied = await call('GET', path, undefined, { ...(credential ? { bearer: credential } : {}) });
        expect(denied.response.status).toBe(404);
        expect(denied.body).toMatchObject({ code: 'not_found', effect_status: 'not_applicable' });
        expect(JSON.stringify(denied.body)).not.toContain(input().evidence);
        expect(JSON.stringify(denied.body)).not.toContain(id);
      }
    }
  });

  test('a Realm moderator resolves only reports in the assigned Realm and loses replay access when authority is revoked', async () => {
    const second = await anotherDiscussion();
    expect(first.realmId).not.toBe(second.realmId);
    const selected = await create(first.realmId, undefined, 'realm');
    const outside = await create(second.realmId, undefined, 'realm');
    await barrier(selected);
    await barrier(outside);
    await assignRole(true, 'report.moderator', first.realmId);
    await assignRole(true, 'community.realm.moderator', first.realmId);
    const bearer = await issue(moderator);

    const selectedPage = await call('GET', `/v1/realms/${first.realmId}/reports`, undefined, { bearer });
    expect(selectedPage.response.status).toBe(200);
    expect(selectedPage.body.reports.map((report: { id: string }) => report.id)).toContain(selected);
    for (const request of [
      call('GET', `/v1/realms/${second.realmId}/reports`, undefined, { bearer }),
      call('GET', `/v1/reports/${outside}`, undefined, { bearer }),
      call('POST', `/v1/reports/${outside}:dismiss`, undefined, { bearer, key: 'outside-report-dismiss' }),
    ]) {
      const denied = await request;
      expect(denied.response.status).toBe(404);
      expect(denied.body.code).toBe('not_found');
      expect(JSON.stringify(denied.body)).not.toContain(outside);
    }

    const key = 'selected-realm-report-dismiss';
    const resolved = await call('POST', `/v1/reports/${selected}:dismiss`, undefined, { bearer, key });
    expect(resolved.response.status).toBe(200);
    expect(resolved.body).toEqual({ reportId: selected, outcome: 'dismissed' });
    const resolvedPage = await call('GET', `/v1/realms/${first.realmId}/reports?status=resolved`, undefined, {
      bearer,
    });
    expect(resolvedPage.response.status).toBe(200);
    expect(resolvedPage.body.reports.map((report: { id: string }) => report.id)).toContain(selected);

    await assignRole(false, 'community.realm.moderator', first.realmId);
    await assignRole(false, 'report.moderator', first.realmId);
    const replay = await call('POST', `/v1/reports/${selected}:dismiss`, undefined, { bearer, key });
    expect(replay.response.status).toBe(404);
    expect(replay.body).toMatchObject({ code: 'not_found', effect_status: 'not_applied' });
    expect(replay.body).not.toHaveProperty('outcome');
  });

  test('place report pages filter current outcomes, preserve sparse pages and bind order and reader to the cursor', async () => {
    const second = await anotherDiscussion();
    await moderation(true);
    const bearer = await issue(moderator);
    const rows = Array.from({ length: 22 }, (_, index) =>
      queueRow('thread', first.threadId, `2026-01-${String(index + 1).padStart(2, '0')}T00:00:00.000000Z`),
    );
    // Two equal timestamps require the report-id tie-break in both traversal directions.
    const tied = rows.slice(0, 2).sort((left, right) => left.reportId.localeCompare(right.reportId));
    rows[0] = tied[0]!;
    rows[1] = tied[1]!;
    rows[0]!.createdAt = '2026-01-01T00:00:00.000000Z';
    rows[1]!.createdAt = rows[0]!.createdAt;
    await seedQueue(rows);
    const read = (query = '', credential = bearer, realmId = first.realmId) =>
      call('GET', `${queue(realmId)}${query ? `&${query}` : ''}`, undefined, { bearer: credential });
    const initial = await read('status=pending');
    expect(initial.response.status).toBe(200);
    expect(initial.response.headers.get('cache-control')).toBe('private, no-store');
    expect(initial.body.reports.map((row: { id: string }) => row.id)).toEqual(
      rows
        .slice(2)
        .reverse()
        .map((row) => row.reportId),
    );
    // No candidate is rewritten: selection must use the now-resolved report, not projection state.
    await db.admin.query(
      `UPDATE content.report SET outcome=CASE WHEN report_id=$4 THEN 'actioned' ELSE 'dismissed' END,
         resolved_at=now(),resolved_by=$2,decision_id=CASE WHEN report_id=$4 THEN $5::uuid ELSE NULL END
       WHERE route=$1 AND report_id=ANY($3::uuid[])`,
      [0x6234, moderator, rows.slice(2).map((row) => row.reportId), rows[2]!.reportId, newId(0x4567)],
    );
    const sparse = await read('status=pending');
    expect(sparse.response.status).toBe(200);
    expect(sparse.body.reports).toEqual([]);
    expect(typeof sparse.body.next).toBe('string');
    const cursor = encodeURIComponent(sparse.body.next);
    const tail = await read(`status=pending&cursor=${cursor}`);
    expect(tail.body.reports.map((row: { id: string }) => row.id)).toEqual([rows[1]!.reportId, rows[0]!.reportId]);
    expect(tail.body.next).toBeNull();
    const resolved = await read('status=resolved&targetKind=thread');
    expect(resolved.body.reports.map((row: { id: string }) => row.id)).toEqual(
      rows
        .slice(2)
        .reverse()
        .map((row) => row.reportId),
    );
    const oldest = await read('order=oldest');
    expect(oldest.body.reports.map((row: { id: string }) => row.id)).toEqual(
      rows.slice(0, 20).map((row) => row.reportId),
    );
    const oldestTail = await read(`order=oldest&cursor=${encodeURIComponent(oldest.body.next)}`);
    expect(oldestTail.body.reports.map((row: { id: string }) => row.id)).toEqual(
      rows.slice(20).map((row) => row.reportId),
    );
    const oldestOne = await read('order=oldest&limit=1');
    expect(oldestOne.body.reports.map((row: { id: string }) => row.id)).toEqual([rows[0]!.reportId]);
    const oldestTwo = await read(`order=oldest&limit=1&cursor=${encodeURIComponent(oldestOne.body.next)}`);
    expect(oldestTwo.body.reports.map((row: { id: string }) => row.id)).toEqual([rows[1]!.reportId]);
    // Explicit defaults and omission bind identically; each changed selector refuses.
    const omitted = await read();
    expect(
      (await read(`status=all&targetKind=all&order=newest&limit=20&cursor=${encodeURIComponent(omitted.body.next)}`))
        .response.status,
    ).toBe(200);
    for (const change of [
      'status=resolved',
      'status=all',
      'status=pending&targetKind=thread',
      'status=pending&order=oldest',
      'status=pending&limit=19',
    ]) {
      const refused = await read(`${change}&cursor=${cursor}`);
      expect(refused.response.status).toBe(400);
      expect(refused.body.code).toBe('invalid_cursor');
    }
    await grant(other, 'moderation:read_reports', first.realmId);
    await grant(other, 'moderation:read_reports');
    for (const credential of [await issue(other), await issue(moderator, ['moderation:read_reports', 'realm:read'])])
      expect((await read(`status=pending&cursor=${cursor}`, credential)).body.code).toBe('invalid_cursor');
    await moderation(true, second);
    expect((await read(`status=pending&cursor=${cursor}`, bearer, second.realmId)).body.code).toBe('invalid_cursor');
    const legacyRing = {
      current: 1,
      keys: new Map([[1, createHmac('sha256', routeKey).update('content.report.cursor.v1').digest()]]),
    };
    const partition = await db.admin.query('SELECT epoch FROM core.partition WHERE partition_no=$1', [
      partitionOf(routeOf(first.policyId)!),
    ]);
    const legacy = encodeCursor(
      legacyRing,
      { operation: 'content.target-reports', parameters: { kind: 'board', id: first.policyId, actor: moderator } },
      { epoch: Number(partition.rows[0].epoch), after: [rows[2]!.createdAt, rows[2]!.reportId] },
    );
    expect((await read(`cursor=${encodeURIComponent(legacy)}`)).body.code).toBe('invalid_cursor');
    const typedEmpty = await read('targetKind=post');
    expect(typedEmpty.body.reports).toEqual([]);
    expect(typeof typedEmpty.body.next).toBe('string');
    for (const invalid of ['status=open', 'targetKind=document', 'order=random'])
      expect((await read(invalid)).response.status).toBe(400);
    const duplicateStatus = await read('status=pending&status=resolved');
    expect(duplicateStatus.response.status).toBe(400);
    expect(duplicateStatus.body.code).toBe('invalid_request');
    await moderation(false);
    const denied = await read(`status=pending&cursor=${cursor}`);
    const unknown = await read('status=pending', bearer, newId(0x4567));
    expect(denied.response.status).toBe(404);
    const { request_id: deniedRequest, ...deniedProblem } = denied.body;
    const { request_id: unknownRequest, ...unknownProblem } = unknown.body;
    expect(deniedProblem).toEqual(unknownProblem);
    expect(JSON.stringify(denied.body)).not.toContain(rows[0]!.reportId);
  });

  test('native target-kind selection intersects exact thread and post scopes and never widens them', async () => {
    await installRealmMember(db.pool, first.realmId, author);
    await grant(author, 'board:read', first.policyId);
    await grant(author, 'thread:create', first.realmId);
    const created = await call(
      'POST',
      '/v1/threads',
      {
        placeId: first.realmId,
        title: 'Reported thread',
        body: fromPlainText('Reported content'),
        licence: 'CC0-1.0',
        subjectIds: [],
        visibility: 'published',
      },
      { bearer: await issue(author) },
    );
    expect(created.response.status).toBe(201);
    const thread = created.body.thread.id as string;
    const post = created.body.thread.firstPost.id as string;
    for (const target of [thread, post]) {
      await db.admin.query(
        `INSERT INTO access.resource_grant (route,resource_id,subject_kind,subject_id,subject_role,action,valid,transaction_id)
         VALUES ($1,$2,'identity',$3,'','access:grant','(,)'::tstzrange,$4)`,
        [routeOf(target), target, grantor, randomUUID()],
      );
      await assignRole(true, 'report.moderator', target);
    }
    await moderation(true);
    const bearer = await issue(moderator);
    const targets = [
      { kind: 'thread', id: first.threadId },
      { kind: 'thread', id: thread },
      { kind: 'post', id: post },
    ] as const;
    const reports = targets.map((target) => queueRow(target.kind, target.id, '2026-01-01T00:00:00Z'));
    await seedQueue(reports);
    const ids = reports.map((report) => report.reportId);
    const placePosts = await call('GET', `${queue()}&targetKind=post`, undefined, { bearer });
    expect(placePosts.response.status).toBe(200);
    expect(placePosts.body.reports.map((row: { id: string }) => row.id)).toEqual([ids[2]]);
    for (const [scope, target, expected] of [
      ['threads', thread, ids[1]],
      ['posts', post, ids[2]],
    ] as const) {
      const exact = await call('GET', `/v1/${scope}/${target}/reports?status=pending&order=oldest`, undefined, {
        bearer,
      });
      expect(exact.response.status).toBe(200);
      expect(exact.body.reports.map((row: { id: string }) => row.id)).toEqual([expected]);
      const mismatch = await call('GET', `/v1/${scope}/${target}/reports?targetKind=board`, undefined, { bearer });
      expect(mismatch.response.status).toBe(200);
      expect(mismatch.body.reports).toEqual([]);
      expect(mismatch.body.next).toBeNull();
    }
  });

  test('checkGrowth proves constant report HTTP work with unrelated and hot-partition growth at three scales', async () => {
    const report = await checkGrowth(db, {
      // Verification itself uses no SQL. The HTTP create discloses the target through its Thread and Realm,
      // inserts one report and adds C (receipt, partition, write basis and outbox).
      // At fixed admitted input this is constant rows/statements and logarithmic indexed blocks.
      name: 'report HTTP admission and create',
      scales: [32, 256, 2048],
      bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
      async grow(database, scale, previous) {
        // At 64 rows per scale unit, target, policy, report and command indexes start with 2,048 rows.
        // Setup is unmeasured. Half the targets share the real target's route.
        const rows: ReportGrowthRow[] = [];
        const policies: string[] = [];
        for (let ordinal = previous * 64; ordinal < scale * 64; ordinal++) {
          const route = ordinal % 2 ? routeOf(first.threadId)! : (ordinal * 31) % 65536;
          const id = newId(route);
          policies.push(newId(ordinal % 2 ? routeOf(first.policyId)! : route));
          const reportRoute = (ordinal * 31) % 65536;
          rows.push({
            reportId: newId(reportRoute),
            reportRoute,
            targetKind: 'thread',
            targetId: id,
            targetRoute: route,
            createdAt: '2026-01-01T00:00:00.000Z',
            transactionId: randomUUID(),
            idempotencyKey: randomUUID(),
          });
        }
        await seedReportGrowth(database.admin, rows, policies, {
          authorId: grantor,
          projectTargets: false,
          commandEvents: { principalId: '00000000-0000-0000-0000-000000000000', principalKind: 'anonymous' },
        });
      },
      async operation(database) {
        expect(database.pool).toBe(db.pool);
        const proof = remote.mint();
        const result = await call('POST', '/v1/reports', { ...input(), botToken: proof }, { key: randomUUID() });
        expect(result.response.status).toBe(201);
        const id = result.body.reportId as string;
        const { rows } = await database.admin.query(
          `SELECT to_jsonb(r) AS report, to_jsonb(c) AS receipt, to_jsonb(e) AS event
           FROM content.report r
           JOIN core.receipt c ON c.partition_no=$3 AND c.transaction_id=r.recorded_transaction_id
           JOIN core.outbox e ON e.partition_no=c.partition_no AND e.position=c.position AND e.type=$4
           WHERE r.route=$1 AND r.report_id=$2`,
          [routeOf(id), id, partitionOf(routeOf(id)!), reportEvent],
        );
        expect(rows).toHaveLength(1);
        expect(JSON.stringify(rows)).not.toContain(proof);
      },
    });
    expect(report.rule).toBe('step');
    expect(report.samples).toHaveLength(3);
    for (const sample of report.samples) {
      expect(sample.cost.rows).toBeGreaterThan(0);
      expect(sample.cost.statements).toBeGreaterThan(0);
    }
    console.info(JSON.stringify(report));
  }, 180_000);
});
