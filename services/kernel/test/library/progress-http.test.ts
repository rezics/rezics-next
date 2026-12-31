import { suspendAccount } from '../support/native-suspension-driver.ts';
import { createAccess } from '../../src/access/index.ts';
import { sealHistoryAccount } from '../../src/history/adapters/gates.ts';
import { ACCOUNT_ROLE_BITS as R, encodeLocator, HistorySealedError } from '../../src/history/contract/index.ts';
import { createSessionCommands } from '../../src/library/sessions.ts';
import type { Access } from '../../src/request/access.ts';
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { migratePlatform } from '../../scripts/migrations.ts';
import { readMainAuthClosure } from '../../src/access/main-auth-closure.ts';
import { platformMainAuthority } from '../../src/access/main-authority.ts';
import { readMainLifecycle } from '../../src/access/main-lifecycle.ts';
import { enableMainErasureReceiving, receiveMainErasureEvidence } from '../../src/access/main-erasure.ts';
import suspendStatement from '../../src/access/suspension-update.sql';
import createAssignment from '../../src/access/delegation-create.sql';
import revokeAssignment from '../../src/access/delegation-revoke.sql';
import { bindMainAuthority, mainTicket, type MainProposal } from '../../src/command/main-protocol.ts';
import { activeMainRecovery, mainReconciliation } from '../../src/command/main-reconciliation.ts';
import { receiptKeyCandidates } from '../../src/command/receipt-key.ts';
import { idempotencyKeyOf } from '../../src/http/idempotency-key.ts';
import { preparedName } from '../../src/command/main-stage.ts';
import { connectMainAuthority, mainAuthorityHandler } from '../../src/composition/main-transport.ts';
import { createPool } from '../../src/database/pool.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createKernel } from '../../src/http/kernel.ts';
import { bindLibraryDomain, composeLibraryDomain, requireLibraryDomain } from '../../src/composition/library.ts';
import { committedOpenApi } from '../support/committed-openapi.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { releaseDigest } from '@rezics/definitions';
import { parseReaderPosition, reviewReaderPosition } from '@rezics/progress';
import { compileCatalogue } from '@rezics/definitions/compile';
import { bundledRelease, bundledSources } from '@rezics/definitions/bundled';
import {
  LIBRARY_LOCALES,
  libraryLabels,
  libraryProfile,
  unitData,
} from '../../../../packages/definitions/test/support/library-profiles.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { revisionResource } from '../../src/semantic/authorship.ts';
import { capture, costOf, openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';

const issuer = 'https://auth.progress.test';
const audience = 'https://kernel.progress.test';
const accountRoute = 0x2600;
const owner = newId(accountRoute);
const other = newId(accountRoute);
const suspended = newId(accountRoute);
const PROGRESS_TEST_TYPE = 'ex:ProgressHttpSubject';
const PROGRESS_TEST_PROFILE = 'fixture.progress-http';
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(19)]]) };
const scopes = [
  'subject:create',
  'subject:read',
  'progress_session:create',
  'progress_session:list',
  'progress_session:read',
  'progress_session:update',
  'published_log:create',
  'published_log:read',
  'published_log:delete',
];
const credentials = new Map<string, string>();
let db: GrowthDatabase;
let nativeAccess: Access;
let issueToken: (accountId: string, requestedBy?: string) => Promise<string>;
let app: ReturnType<typeof createKernel>;
let buildApp: (pool: Pool) => typeof app;
let progressTestReleaseDigest: string;
let serial = 0;

const key = () => JSON.stringify(`progress-http-${++serial}`);

async function request(
  as: 'owner' | 'other' | 'suspended' | 'anonymous',
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body?: unknown,
  requestKey?: string,
  context: { origin?: string; language?: string; app?: typeof app } = {},
) {
  const headers: Record<string, string> = {};
  const account = as === 'owner' ? owner : as === 'other' ? other : as === 'suspended' ? suspended : null;
  if (account) headers.authorization = `Bearer ${credentials.get(account)!}`;
  if (method !== 'GET') headers['idempotency-key'] = requestKey ?? key();
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (context.language !== undefined) headers['accept-language'] = context.language;
  const response = await (context.app ?? app).handle(
    new Request(`${context.origin ?? 'https://kernel.test'}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  return { response, body: (await response.json()) as Record<string, any> };
}

function expectStatus(result: Awaited<ReturnType<typeof request>>, status: number) {
  expect(result.response.status, JSON.stringify(result.body)).toBe(status);
}

async function progressHttpRelease() {
  const profile = libraryProfile(PROGRESS_TEST_PROFILE);
  profile.progress.allowed = [
    {
      mode: 'scalar_amount',
      units: ['minute', 'chapter', 'volume'].map((unit) => unitData(unit, 'scalar_amount')),
    },
    { mode: 'cursor_position', units: [unitData('page', 'cursor_position')] },
    {
      mode: 'completed_units',
      units: ['volume', 'chapter', 'episode'].map((unit) => unitData(unit, 'completed_units')),
    },
  ];

  const sources = bundledSources();
  const root = Bun.YAML.parse(sources.schemas[sources.root]!) as { imports: string[] };
  root.imports = [...root.imports, 'progress-http'];
  sources.schemas[sources.root] = Bun.YAML.stringify(root);
  sources.schemas['progress-http.yaml'] = JSON.stringify({
    id: 'https://example.org/progress-http',
    name: 'progress-http',
    version: '1',
    prefixes: { linkml: 'https://w3id.org/linkml/', ex: 'https://example.org/progress-http/' },
    imports: ['linkml:types'],
    classes: {
      ProgressHttpSubject: {
        class_uri: PROGRESS_TEST_TYPE,
        annotations: { library: profile },
      },
    },
  });
  for (const locale of LIBRARY_LOCALES) {
    sources.presentation[`progress-http/${locale}`] = JSON.stringify({
      types: { [PROGRESS_TEST_TYPE]: 'progress test subject' },
      libraryProfiles: { [profile.id]: libraryLabels(profile, locale) },
    });
  }

  const release = await compileCatalogue(sources);
  expect(release.types['schema:Book']).toEqual(bundledRelease.types['schema:Book']);
  expect(release.libraryProfiles?.['book.reading']).toEqual(bundledRelease.libraryProfiles?.['book.reading']);
  expect(release.types[PROGRESS_TEST_TYPE]?.library).toEqual({ profileId: PROGRESS_TEST_PROFILE });
  expect(
    release.libraryProfiles?.[PROGRESS_TEST_PROFILE]?.progress?.allowed.map(({ mode, units }) => ({
      mode,
      units: units.map(({ id, totalPolicy }) => ({ id, totalPolicy })),
    })),
  ).toEqual([
    {
      mode: 'scalar_amount',
      units: [
        { id: 'minute', totalPolicy: 'optional' },
        { id: 'chapter', totalPolicy: 'optional' },
        { id: 'volume', totalPolicy: 'optional' },
      ],
    },
    { mode: 'cursor_position', units: [{ id: 'page', totalPolicy: 'forbidden' }] },
    {
      mode: 'completed_units',
      units: [
        { id: 'volume', totalPolicy: 'forbidden' },
        { id: 'chapter', totalPolicy: 'forbidden' },
        { id: 'episode', totalPolicy: 'forbidden' },
      ],
    },
  ]);
  return release;
}

async function createSubject(
  as: 'owner' | 'other' | 'suspended' = 'owner',
  type = PROGRESS_TEST_TYPE,
): Promise<string> {
  const label = `Progress subject ${serial}`;
  const created = await request(as, 'POST', '/v1/subjects', {
    type,
    labels: { en: label },
  });
  expectStatus(created, 201);
  const subject = created.body.subject as Record<string, any>;
  expect(subject).toMatchObject({
    id: expect.any(String),
    type,
    revision: 1,
    context: GLOBAL_CONTEXT,
    labels: { en: label },
    descriptions: {},
    aliases: {},
    statements: {},
  });
  const subjectId = subject.id as string;
  const firstRevision = revisionResource(subjectId, 1);
  const creator = as === 'other' ? other : as === 'suspended' ? suspended : owner;
  const initialized = await db.admin.query<{
    resource_id: string;
    resource_type: string;
    creator_id: string;
    initialized: boolean;
  }>(
    `SELECT resource_id::text, resource_type, creator_id::text,
            initialized_at IS NOT NULL AS initialized
     FROM access.resource_initialization
     WHERE route=$1 AND resource_id=ANY($2::uuid[])
     ORDER BY resource_type`,
    [routeOf(subjectId), [firstRevision.id, subjectId]],
  );
  expect(initialized.rows).toEqual([
    {
      resource_id: firstRevision.id,
      resource_type: 'semantic.revision',
      creator_id: creator,
      initialized: true,
    },
    {
      resource_id: subjectId,
      resource_type: 'semantic.subject',
      creator_id: creator,
      initialized: true,
    },
  ]);
  return subjectId;
}

async function start(
  subjectId: string,
  mode: string,
  unit: string,
  extras: Record<string, unknown> = {},
  as: 'owner' | 'other' = 'owner',
) {
  const result = await request(as, 'POST', '/v1/progressSessions', { subjectId, mode, unit, ...extras });
  expectStatus(result, 201);
  return result.body.progressSession as Record<string, any>;
}

async function session(id: string) {
  const result = await request('owner', 'GET', `/v1/progressSessions/${id}`);
  expectStatus(result, 200);
  return result.body.progressSession as Record<string, any>;
}

async function nativeSessionBinding(id: string) {
  const result = await db.admin.query<{
    accountId: string;
    pin: { provenance: string; releaseDigest: string; acceptingType: string; profileId: string };
  }>(
    `SELECT account_id::text AS "accountId", library_profile_pin AS pin
     FROM library.progress_session WHERE route=$1 AND session_id=$2`,
    [accountRoute, id],
  );
  expect(result.rows).toHaveLength(1);
  return result.rows[0]!;
}

async function expectRecordHistory(sessionId: string, roles: { account_id: string; roles: number }[]) {
  const source = await db.admin.query<{ partition_no: number; position: string; idempotency_key: string }>(
    `SELECT r.partition_no,r.position::text,r.idempotency_key
     FROM library.progress_session s
     JOIN core.receipt r ON r.partition_no=(s.route >> 4) AND r.transaction_id=s.transaction_id
     JOIN core.outbox e ON e.partition_no=r.partition_no AND e.position=r.position
     WHERE s.route=$1 AND s.session_id=$2 AND s.account_id=$3 AND r.command_kind='progress_session.record'
       AND r.principal_kind='account' AND r.principal_id=s.account_id AND e.subject=s.account_id::text
       AND e.type='com.rezics.library.progress_session.updated.v1' AND e.event_seq=0 AND e.event_count=1
       AND e.data->>'sessionId'=s.session_id::text`,
    [accountRoute, sessionId, owner],
  );
  expect(source.rows).toHaveLength(1);
  const { partition_no: partition, idempotency_key, position } = source.rows[0]!;
  const [namespace, version, token] = idempotency_key.split('.');
  expect(namespace).toBe('rk1');
  const receipt = encodeLocator({
    artifactType: 'command-receipt/v1',
    partitionNo: partition,
    principalKind: 'account',
    principalId: owner,
    commandKindId: 4005,
    keyVersion: Number(version),
    keyToken: Buffer.from(token!, 'base64url').toString('hex'),
  });
  const event = encodeLocator({
    artifactType: 'outbox-event/v1',
    partitionNo: partition,
    position: BigInt(position),
    eventSeq: 0,
  });
  for (const [type, locator] of [
    ['command-receipt/v1', receipt],
    ['outbox-event/v1', event],
  ] as const) {
    const result = await db.admin.query(
      `SELECT account_id,roles FROM core.history_locator
       WHERE partition_no=$1 AND artifact_type=$2 AND locator=$3 AND minimizer_version=1 AND state='pending'
       ORDER BY account_id`,
      [partition, type, Buffer.from(locator)],
    );
    expect(result.rows).toEqual(roles.toSorted((a, b) => a.account_id.localeCompare(b.account_id)));
  }
}

async function authoritativeProgressRows() {
  const result = await db.admin.query<{ kind: string; row: Record<string, unknown> }>(
    `SELECT kind, row FROM (
       SELECT 'session' AS kind, to_jsonb(session) AS row FROM library.progress_session session
       UNION ALL
       SELECT 'unit', to_jsonb(unit) FROM library.progress_unit unit
       UNION ALL
       SELECT 'change', to_jsonb(change) FROM library.progress_change change
     ) AS rows
     ORDER BY kind, row::text`,
  );
  return result.rows;
}

async function progressPage<T>(
  path: string,
  plural: string,
  as: 'owner' | 'other' | 'suspended' | 'anonymous' = 'owner',
) {
  const result = await request(as, 'GET', path);
  expect(result.response.status).toBe(200);
  expect(Object.keys(result.body).sort()).toEqual([plural, 'next'].sort());
  expect(Array.isArray(result.body[plural])).toBe(true);
  return result.body[plural] as T[];
}

function stableProblem(body: Record<string, unknown>) {
  const { request_id: _requestId, ...stable } = body;
  return stable;
}

beforeAll(async () => {
  db = await openGrowthDatabase();
  db.pool.options.max = 1;
  const release = await progressHttpRelease();
  progressTestReleaseDigest = releaseDigest(release);
  await bootstrapRelease(db.pool, release);

  const signing = await generateKeyPair('ES256', { extractable: true });
  const jwk = { ...(await exportJWK(signing.publicKey)), kid: 'progress-http', alg: 'ES256' };
  const auth = { issuer, audience, jwksUrl: `${issuer}/jwks`, fetch: async () => Response.json({ keys: [jwk] }) };
  const routeKey = new Uint8Array(32).fill(23);
  buildApp = (pool) =>
    createKernel({
      pool,
      routeKey,
      tokens,
      receiptKeys: testReceiptKeys(),
      access: (config) => createAccess({ ...config, auth }),
      onAccessReady(access) {
        if (pool === db.pool) nativeAccess = access;
        composeLibraryDomain({ pool, access, routeKey });
      },
      writeRate: {
        async spend() {
          return { allowed: true as const };
        },
      },
    });
  app = buildApp(db.pool);

  for (const [accountId, state] of [
    [owner, 'active'],
    [other, 'active'],
    [suspended, 'active'],
  ] as const) {
    await db.admin.query(
      `INSERT INTO access.account(route, account_id, kind, state, transaction_id, membership_inverse_complete)
       VALUES ($1, $2, 'actor', $3, $2, true)`,
      [routeOf(accountId), accountId, state],
    );
  }
  await installIdentityGrants(db.admin, GLOBAL_CONTEXT, owner, ['subject:create']);
  await installIdentityGrants(db.admin, GLOBAL_CONTEXT, other, ['subject:create']);
  issueToken = (accountId, requestedBy) =>
    new SignJWT({
      client_id: 'web',
      ...(requestedBy ? { requested_by: requestedBy } : {}),
      scope: scopes.join(' '),
      authn_epoch: 1,
      auth_time: Math.floor(Date.now() / 1000),
      amr: ['pwd'],
    })
      .setProtectedHeader({ alg: 'ES256', kid: 'progress-http', typ: 'at+jwt' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(accountId)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(signing.privateKey);
  for (const accountId of [owner, other, suspended]) credentials.set(accountId, await issueToken(accountId));
  await suspendAccount(db.admin, suspended);
  await db.admin.query(
    `INSERT INTO access.exposure_opening ("group", valid, transaction_id)
     VALUES ('reading_progress', tstzrange('2020-01-01T00:00:00Z', NULL, '[)'), $1)`,
    [randomUUID()],
  );
});

afterAll(async () => {
  await db?.close();
});

beforeEach(async () => {
  const accountIds = [owner, other, suspended];
  await db.admin.query(
    `DELETE FROM library.progress_unit AS child
     USING library.progress_session AS session
     WHERE child.route = session.route AND child.session_id = session.session_id
       AND session.account_id = ANY($1::uuid[])`,
    [accountIds],
  );
  await db.admin.query(
    `DELETE FROM library.progress_change AS child
     USING library.progress_session AS session
     WHERE child.route = session.route AND child.session_id = session.session_id
       AND session.account_id = ANY($1::uuid[])`,
    [accountIds],
  );
  await db.admin.query(
    `DELETE FROM library.progress_episode AS child
     USING library.progress_session AS session
     WHERE child.route = session.route AND child.session_id = session.session_id
       AND session.account_id = ANY($1::uuid[])`,
    [accountIds],
  );
  await db.admin.query('DELETE FROM library.published_log WHERE account_id = ANY($1::uuid[])', [accountIds]);
  await db.admin.query('DELETE FROM library.progress_session WHERE account_id = ANY($1::uuid[])', [accountIds]);
  await db.admin.query('DELETE FROM library.progress_head WHERE account_id = ANY($1::uuid[])', [accountIds]);
  await db.admin.query('DELETE FROM library.progress_discovery_generation WHERE account_id = ANY($1::uuid[])', [
    accountIds,
  ]);
});

test('progress HTTP mounts each reading progress operation with its gate exposure', () => {
  const operationIds = [
    'progress_session.create',
    'progress_session.list',
    'progress_session.discovery',
    'progress_session.read',
    'progress_session.record',
    'progress_session.complete',
    'progress_session.abandon',
    'progress_session.units',
    'progress_session.changes',
    'published_log.create',
    'published_log.read',
    'published_log.list',
    'published_log.delete',
  ];
  const added = app.routes.filter((route) => {
    const detail = route.hooks?.detail as Record<string, unknown> | undefined;
    return typeof detail?.operationId === 'string' && operationIds.includes(detail.operationId);
  });
  expect(added).toHaveLength(operationIds.length);
  expect(new Set(added.map((route) => `${route.method} ${route.path}`)).size).toBe(added.length);
  expect(added.map((route) => (route.hooks?.detail as Record<string, unknown>).operationId).sort()).toEqual(
    [...operationIds].sort(),
  );
  for (const route of added) {
    expect((route.hooks?.detail as Record<string, unknown>)['x-exposure']).toBe('gate:reading_progress');
  }

  const document = committedOpenApi();
  const operations = Object.values(document.paths).flatMap((path) => Object.values(path));
  for (const operation of operations) {
    if (operationIds.includes(operation.operationId as string))
      expect(operation['x-exposure']).toBe('gate:reading_progress');
  }
  expect(operations.filter((operation) => operationIds.includes(operation.operationId as string))).toHaveLength(
    operationIds.length,
  );
});

test('owners start and record every mode, page units and changes, and publish an immutable snapshot', async () => {
  const subjectId = await createSubject();
  const scalar = await start(subjectId, 'scalar_amount', 'minute', { total: '120' });
  const cursor = await start(subjectId, 'cursor_position', 'page');
  let units = await start(subjectId, 'completed_units', 'volume');
  expect((await session(scalar.id)).mode).toBe('scalar_amount');
  expect((await session(cursor.id)).mode).toBe('cursor_position');
  expect((await session(units.id)).mode).toBe('completed_units');
  for (const created of [scalar, cursor, units])
    expect(await nativeSessionBinding(created.id)).toEqual({
      accountId: owner,
      pin: {
        provenance: 'profile',
        releaseDigest: progressTestReleaseDigest,
        acceptingType: PROGRESS_TEST_TYPE,
        profileId: PROGRESS_TEST_PROFILE,
      },
    });

  for (const invalid of [
    { subjectId, unit: 'page' },
    { subjectId, unit: 'page', mode: ['scalar_amount', 'cursor_position'] },
    { subjectId, unit: 'page', mode: 'scalar_amount', unexpected: true },
  ]) {
    const refused = await request('owner', 'POST', '/v1/progressSessions', invalid);
    expect(refused.response.status).toBe(400);
  }

  const beforeMismatch = await session(units.id);
  const mismatch = await request('owner', 'POST', `/v1/progressSessions/${units.id}:record`, {
    revision: units.revision,
    amount: '1',
  });
  expect(mismatch.response.status).toBe(400);
  expect(await session(units.id)).toEqual(beforeMismatch);

  const scalarRecord = await request('owner', 'POST', `/v1/progressSessions/${scalar.id}:record`, {
    revision: scalar.revision,
    amount: '12.5',
  });
  expect(scalarRecord.response.status).toBe(200);
  expect(scalarRecord.body.progressSession).toMatchObject({ amount: '12.5', state: 'active' });
  expect(await session(scalar.id)).toEqual(scalarRecord.body.progressSession);
  const stale = await request('owner', 'POST', `/v1/progressSessions/${scalar.id}:record`, {
    revision: scalar.revision,
    amount: '13',
  });
  expect(stale.response.status).toBe(409);
  expect(await session(scalar.id)).toEqual(scalarRecord.body.progressSession);

  const cursorRecord = await request('owner', 'POST', `/v1/progressSessions/${cursor.id}:record`, {
    revision: cursor.revision,
    locator: 'chapter:three',
    position: '90.5',
  });
  expect(cursorRecord.response.status).toBe(200);
  expect(cursorRecord.body.progressSession).toMatchObject({ locator: 'chapter:three', position: '90.5' });
  expect(await session(cursor.id)).toEqual(cursorRecord.body.progressSession);

  const firstUnits = await request('owner', 'POST', `/v1/progressSessions/${units.id}:record`, {
    revision: units.revision,
    add: ['1', '3', '7'],
  });
  expect(firstUnits.response.status).toBe(200);
  units = firstUnits.body.progressSession;
  expect(units.completedUnitCount).toBe(3);
  expect(
    (await progressPage<string>(`/v1/progressSessions/${units.id}/completedUnits`, 'completedUnits')).sort(),
  ).toEqual(['1', '3', '7']);

  const removeThree = await request('owner', 'POST', `/v1/progressSessions/${units.id}:record`, {
    revision: units.revision,
    remove: ['3'],
  });
  expect(removeThree.response.status).toBe(200);
  units = removeThree.body.progressSession;
  expect(units.completedUnitCount).toBe(2);
  expect(
    (await progressPage<string>(`/v1/progressSessions/${units.id}/completedUnits`, 'completedUnits')).sort(),
  ).toEqual(['1', '7']);
  expect(await session(units.id)).toEqual(units);
  const changes = await progressPage<Record<string, any>>(`/v1/progressSessions/${units.id}/changes`, 'changes');
  expect(changes.map((change) => change.intent)).toEqual([{ add: ['1', '3', '7'] }, { remove: ['3'] }]);
  expect(changes.map((change) => change.revision)).toEqual([2, 3]);
  expect(changes[0]).toMatchObject({ id: expect.any(String), createdAt: expect.any(String) });

  const history = `/v1/progressSessions/${units.id}/changes`;
  const initial = await request('owner', 'GET', history + '?afterRevision=1&limit=1');
  expect(initial.body).toMatchObject({ changes: [changes[0]], next: expect.any(String) });
  const continuation = '&cursor=' + encodeURIComponent(initial.body.next);
  expect((await request('owner', 'GET', history + '?afterRevision=2' + continuation)).response.status).toBe(400);
  expect((await request('owner', 'GET', history + '?afterRevision=2')).body).toEqual({
    changes: [changes[1]],
    next: null,
  });
  expect((await request('owner', 'GET', history + '?afterRevision=3')).body).toEqual({ changes: [], next: null });

  const logResponse = await request('owner', 'POST', '/v1/publishedLogs', {
    sessionId: units.id,
    note: 'A public reading milestone',
  });
  expect(logResponse.response.status).toBe(201);
  const log = logResponse.body.publishedLog;
  expect(structuredClone(log)).toMatchObject({
    id: expect.any(String),
    accountId: owner,
    subjectId,
    sessionState: 'active',
    completedAt: null,
    note: 'A public reading milestone',
    publishedAt: expect.any(String),
  });

  const complete = await request('owner', 'POST', `/v1/progressSessions/${units.id}:complete`, {
    revision: units.revision,
  });
  expect(complete.response.status).toBe(200);
  expect(complete.body.progressSession.state).toBe('completed');
  expect((await request('anonymous', 'GET', `/v1/publishedLogs/${log.id}`)).body).toEqual({ publishedLog: log });
  expect(
    await progressPage<Record<string, any>>(`/v1/publishedLogs?accountId=${owner}`, 'publishedLogs', 'anonymous'),
  ).toEqual([log]);

  const reread = await start(subjectId, 'completed_units', 'volume');
  expect(reread.id).not.toBe(units.id);
  expect((await request('owner', 'GET', `/v1/publishedLogs/${log.id}`)).body).toEqual({ publishedLog: log });

  const toAbandon = await start(subjectId, 'cursor_position', 'page');
  const abandon = await request('owner', 'POST', `/v1/progressSessions/${toAbandon.id}:abandon`, {
    revision: toAbandon.revision,
  });
  expect(abandon.response.status).toBe(200);
  expect(abandon.body.progressSession).toMatchObject({ state: 'abandoned', completedAt: null });
  expect(await session(toAbandon.id)).toEqual(abandon.body.progressSession);

  const sessions = await progressPage<Record<string, any>>(
    `/v1/progressSessions?subjectId=${subjectId}`,
    'progressSessions',
  );
  expect(sessions.map((item) => item.id)).toContain(reread.id);
});

test('a reader position targets the visible edition and the released time and percent measures', async () => {
  const subjectId = await createSubject('owner', 'schema:Book');
  const editionId = await createSubject('owner', 'bf:Instance');
  const created = await start(subjectId, 'scalar_amount', 'second', {
    versionSubjectId: editionId,
    total: '18000',
    additionalMeasures: [{ unit: 'percent' }],
  });
  const path = `/v1/progressSessions/${created.id}`;
  const file = parseReaderPosition(
    JSON.stringify({
      libraryItemId: 'li_7',
      currentTime: 4500.1,
      duration: 18000,
      progress: 0.25,
      lastUpdate: 1704067200000,
    }),
  )!;
  for (const [measureId, amount] of [
    ['second', '7.5'],
    ['percent', '100.01'],
  ]) {
    expectStatus(
      await request('owner', 'POST', path + ':record', { revision: created.revision, measureId, amount }),
      400,
    );
  }
  for (const unit of ['second', 'percent'] as const) {
    const current = await request('owner', 'GET', path + '?view=FULL&presentation=FULL');
    expectStatus(current, 200);
    const session = current.body.progressSession;
    const target = { sessionId: created.id, editionId, revision: session.revision, unit };
    const review = reviewReaderPosition(file, session, target)!;
    expect(review.change).toBe('first');
    const { revision, measureId, amount } = review;
    expectStatus(await request('owner', 'POST', path + ':record', { revision, measureId, amount }), 200);
  }
  expect((await session(created.id)).measures).toEqual([
    { unit: 'second', total: '18000', amount: '4500' },
    { unit: 'percent', total: null, amount: '25' },
  ]);
  expect((await start(editionId, 'scalar_amount', 'percent')).subjectId).toBe(editionId);
});

// Given a reader has a private session with chapter and volume measures.
// When the reader records each measure and tries old or repeated writes.
// Then measures stay separate, replay keeps the original outcome, and a different account cannot read the session.
test('owners keep chapter and volume measures independent in one session with revision and replay protection', async () => {
  const subjectId = await createSubject();
  const created = await start(subjectId, 'scalar_amount', 'chapter', {
    total: '24',
    additionalMeasures: [{ unit: 'volume', total: '12' }],
  });
  expect(created.measures).toEqual([
    { unit: 'chapter', amount: null, total: '24' },
    { unit: 'volume', amount: null, total: '12' },
  ]);

  const presented = await request('owner', 'GET', `/v1/progressSessions/${created.id}?presentation=FULL`);
  expect(presented.body.progressSession.measures).toHaveLength(2);
  for (const measure of presented.body.progressSession.measures)
    expect(measure.presentation).toMatchObject({ meaning: 'known', recording: { state: 'supported' } });
  expect((await request('other', 'GET', `/v1/progressSessions/${created.id}`)).response.status).toBe(404);

  const chapter = await request('owner', 'POST', `/v1/progressSessions/${created.id}:record`, {
    revision: 1,
    measureId: 'chapter',
    amount: '0',
  });
  expect(chapter.response.status).toBe(200);
  expect(chapter.body.progressSession.measures).toEqual([
    { unit: 'chapter', amount: '0', total: '24' },
    { unit: 'volume', amount: null, total: '12' },
  ]);
  const staleVolume = await request('owner', 'POST', `/v1/progressSessions/${created.id}:record`, {
    revision: 1,
    measureId: 'volume',
    amount: '3.5',
  });
  expect(staleVolume.response.status).toBe(409);

  const volume = await request('owner', 'POST', `/v1/progressSessions/${created.id}:record`, {
    revision: 2,
    measureId: 'volume',
    amount: '3.5',
  });
  expect(volume.response.status).toBe(200);
  const staleCorrection = await request('owner', 'POST', `/v1/progressSessions/${created.id}:record`, {
    revision: 2,
    measureId: 'chapter',
    amount: '1',
  });
  expect(staleCorrection.response.status).toBe(409);
  const correctionBody = { revision: 3, measureId: 'chapter', amount: '2.5' };
  const corrected = await request(
    'owner',
    'POST',
    `/v1/progressSessions/${created.id}:record`,
    correctionBody,
    JSON.stringify('chapter-correction'),
  );
  expect(corrected.response.status).toBe(200);
  const replay = await request(
    'owner',
    'POST',
    `/v1/progressSessions/${created.id}:record`,
    correctionBody,
    JSON.stringify('chapter-correction'),
  );
  expect(replay.body).toEqual(corrected.body);
  await expectRecordHistory(created.id, [
    { account_id: owner, roles: R.owner | R.actor | R.principal | R['acting-human'] },
  ]);
  const clearedVolume = await request('owner', 'POST', `/v1/progressSessions/${created.id}:record`, {
    revision: 4,
    measureId: 'volume',
    clear: true,
  });
  expect(clearedVolume.body.progressSession.measures).toEqual([
    { unit: 'chapter', amount: '2.5', total: '24' },
    { unit: 'volume', amount: null, total: '12' },
  ]);
  const changes = await progressPage<Record<string, any>>(`/v1/progressSessions/${created.id}/changes`, 'changes');
  expect(changes.map((change) => change.intent)).toEqual([
    { measureId: 'chapter', amount: '0' },
    { measureId: 'volume', amount: '3.5' },
    { measureId: 'chapter', amount: '2.5' },
    { measureId: 'volume', clear: true },
  ]);
  expect(changes.map((change) => change.revision)).toEqual([2, 3, 4, 5]);
  expect(volume.body.progressSession.measures[0].amount).toBe('0');
});

test('hidden private session ids are concealed and suspended writes leave data unchanged', async () => {
  const subjectId = await createSubject();
  const current = await start(subjectId, 'completed_units', 'chapter');
  const unknownId = newId(accountRoute);

  const concealed = await request('other', 'GET', `/v1/progressSessions/${current.id}`);
  const unknown = await request('other', 'GET', `/v1/progressSessions/${unknownId}`);
  const malformed = await request('other', 'GET', '/v1/progressSessions/not-an-id');
  for (const result of [concealed, unknown, malformed]) expect(result.response.status).toBe(404);
  expect(stableProblem(concealed.body)).toEqual(stableProblem(unknown.body));
  expect(stableProblem(malformed.body)).toEqual(stableProblem(unknown.body));

  const anonymous = await request('anonymous', 'GET', `/v1/progressSessions/${current.id}`);
  expect(anonymous.response.status).toBe(401);
  expect(anonymous.body.code).toBe('authentication_required');
  const suspendedRead = await request('suspended', 'GET', `/v1/progressSessions/${current.id}`);
  expect(suspendedRead.response.status).toBe(401);
  expect(stableProblem(suspendedRead.body)).toEqual({
    ...stableProblem(unknown.body),
    status: 401,
    code: 'invalid_credentials',
    title: 'Invalid Credentials',
    type: 'https://rezics.com/problems/invalid_credentials',
  });
  expect(
    await progressPage<Record<string, any>>(`/v1/progressSessions?subjectId=${subjectId}`, 'progressSessions', 'other'),
  ).toEqual([]);
  expect((await request('anonymous', 'GET', `/v1/progressSessions?subjectId=${subjectId}`)).response.status).toBe(401);
  expect((await request('suspended', 'GET', `/v1/progressSessions?subjectId=${subjectId}`)).response.status).toBe(401);

  const logResponse = await request('owner', 'POST', '/v1/publishedLogs', { sessionId: current.id });
  expect(logResponse.response.status).toBe(201);
  const logId = logResponse.body.publishedLog.id as string;
  const otherLog = await request('other', 'GET', `/v1/publishedLogs/${logId}`);
  const anonymousLog = await request('anonymous', 'GET', `/v1/publishedLogs/${logId}`);
  expect(otherLog.body).toEqual(logResponse.body);
  expect(anonymousLog.body).toEqual(logResponse.body);

  const before = await session(current.id);
  const writes: { method: 'POST' | 'DELETE'; path: string; body?: unknown }[] = [
    { method: 'POST', path: '/v1/progressSessions', body: { subjectId, mode: 'completed_units', unit: 'chapter' } },
    {
      method: 'POST',
      path: `/v1/progressSessions/${current.id}:record`,
      body: { revision: current.revision, add: ['1'] },
    },
    { method: 'POST', path: `/v1/progressSessions/${current.id}:complete`, body: { revision: current.revision } },
    { method: 'POST', path: `/v1/progressSessions/${current.id}:abandon`, body: { revision: current.revision } },
    { method: 'POST', path: '/v1/publishedLogs', body: { sessionId: current.id } },
    { method: 'DELETE', path: `/v1/publishedLogs/${logId}` },
  ];
  for (const write of writes) {
    const refused = await request('suspended', write.method, write.path, write.body);
    expect([401, 403]).toContain(refused.response.status);
    expect(await session(current.id)).toEqual(before);
    expect((await request('owner', 'GET', `/v1/publishedLogs/${logId}`)).body).toEqual(logResponse.body);
  }

  const foreignWrite = await request('other', 'POST', `/v1/progressSessions/${current.id}:record`, {
    revision: current.revision,
    add: ['2'],
  });
  expect(foreignWrite.response.status).toBe(404);
  const foreignPublish = await request('other', 'POST', '/v1/publishedLogs', { sessionId: current.id });
  expect(foreignPublish.response.status).toBe(404);
  const foreignRetract = await request('other', 'DELETE', `/v1/publishedLogs/${logId}`);
  expect(foreignRetract.response.status).toBe(404);
  expect(await session(current.id)).toEqual(before);

  const revision = logResponse.response.headers.get('Library-Published-Log-Revision');
  expect(revision).toBe('1');
  expect((await request('owner', 'DELETE', `/v1/publishedLogs/${logId}`)).response.status).toBe(409);
  const retracted = await request('owner', 'DELETE', `/v1/publishedLogs/${logId}?revision=${revision}`);
  expect(retracted.response.status).toBe(200);
  const deleted = await request('anonymous', 'GET', `/v1/publishedLogs/${logId}`);
  const absent = await request('anonymous', 'GET', `/v1/publishedLogs/${newId(accountRoute)}`);
  expect(deleted.response.status).toBe(200);
  expect(deleted.body).toEqual({ publishedLog: { id: logId, deleted: true } });
  expect(deleted.response.headers.has('Library-Published-Log-Revision')).toBe(false);
  expect(absent.response.status).toBe(404);
  expect(absent.body).toMatchObject({ code: 'not_found' });
});

test('a delegated scalar save guards the verified principal on replay and fresh writes', async () => {
  const created = await start(await createSubject(), 'scalar_amount', 'minute');
  const commands = createSessionCommands({ pool: db.pool, access: nativeAccess, tokens });
  const principalRoute = accountRoute + 16;
  const principal = newId(principalRoute);
  const requestId = newId(principalRoute);
  await db.admin.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id,membership_inverse_complete)
     VALUES ($1,$2,'actor','active',$2,true)`,
    [principalRoute, principal],
  );
  await db.admin.query(
    `INSERT INTO access.principal_assignment
       (route,principal_id,request_id,assigned_actor_id,creator_principal_id,valid,transaction_id)
     VALUES ($1,$2,$3,$4,$2,'(,)',$3)`,
    [principalRoute, principal, requestId, owner],
  );
  await installIdentityGrants(db.admin, owner, principal, ['progress_session:update']);
  const bearer = await issueToken(owner, `urn:rezics:request:${principal}:${requestId}`);
  const delegate = await nativeAccess.authenticate(bearer, { pool: db.pool, deadline: Date.now() + 30_000 });
  const recordKey = randomUUID();
  const save = () => commands.recordProgress(delegate, created.id, { revision: 1, amount: '7' }, recordKey);
  const saved = await save();
  await expectRecordHistory(created.id, [
    { account_id: owner, roles: R.owner | R.actor | R.delegate | R['acting-human'] },
    { account_id: principal, roles: R.principal },
  ]);
  const before = await authoritativeProgressRows();
  const copies = async () =>
    (
      await db.admin.query(
        'SELECT count(*)::int AS count FROM core.history_locator WHERE partition_no=$1 AND account_route=$2 AND account_id=$3',
        [saved.partition, principalRoute, principal],
      )
    ).rows[0]!.count;
  expect(await copies()).toBe(2);
  expect(await save()).toMatchObject({ value: saved.value, replayed: true });

  // Isolate the receiving seal. Revoking the assignment would stop at Access before reaching History.
  await db.admin.query('INSERT INTO access.erasure(route,account_id,version,at) VALUES ($1,$2,1,now())', [
    principalRoute,
    principal,
  ]);
  await sealHistoryAccount(db.admin, saved.partition, principalRoute, principal);
  await expect(save()).rejects.toBeInstanceOf(HistorySealedError);
  await expect(
    commands.recordProgress(delegate, created.id, { revision: 2, amount: '8' }, randomUUID()),
  ).rejects.toBeInstanceOf(HistorySealedError);
  expect(await authoritativeProgressRows()).toEqual(before);
  expect(await copies()).toBe(2);
  const direct = await request('owner', 'POST', `/v1/progressSessions/${created.id}:record`, {
    revision: 2,
    amount: '8',
  });
  expectStatus(direct, 200);
  expect(direct.body.progressSession).toMatchObject({ revision: 3, amount: '8' });
});

test('record requests and changes pages use equal statements at three data scales', async () => {
  const subjectId = await createSubject();
  const current = await start(subjectId, 'scalar_amount', 'minute');
  const statementCounts: { record: number; changes: number }[] = [];
  let previous = 0;

  for (const scale of [1, 8, 64]) {
    if (scale > previous) {
      await db.admin.query(
        `INSERT INTO library.progress_change(route, session_id, change_no, intent, recorded_at, transaction_id)
         SELECT $1, $2, number, '{"amount":"0"}'::jsonb, now(), gen_random_uuid()
         FROM generate_series($3::integer + 1, $4::integer) AS number`,
        [accountRoute, current.id, previous + 1, scale],
      );
      await db.admin.query('UPDATE library.progress_session SET revision = $3 WHERE route = $1 AND session_id = $2', [
        accountRoute,
        current.id,
        scale,
      ]);
    }
    const recorded = await capture(db, () =>
      request('owner', 'POST', `/v1/progressSessions/${current.id}:record`, {
        revision: scale,
        amount: String(scale),
      }),
    );
    expect(recorded.value.response.status).toBe(200);
    const changes = await capture(db, () =>
      request('owner', 'GET', `/v1/progressSessions/${current.id}/changes?limit=1`),
    );
    expect(changes.value.response.status).toBe(200);
    statementCounts.push({ record: recorded.capture.statements.length, changes: changes.capture.statements.length });
    previous = scale;
  }

  expect(statementCounts[1]).toEqual(statementCounts[0]);
  expect(statementCounts[2]).toEqual(statementCounts[0]);
});

test('a record request with one added id and one hundred removed ids answers 400 invalid_request and changes nothing', async () => {
  const subjectId = await createSubject();
  const current = await start(subjectId, 'completed_units', 'episode');
  const removed = Array.from({ length: 100 }, (_, index) => `opaque-unit:${index}`);
  const before = await authoritativeProgressRows();
  const result = await request('owner', 'POST', `/v1/progressSessions/${current.id}:record`, {
    revision: current.revision,
    add: ['extra'],
    remove: removed,
  });
  expect(result.response.status).toBe(400);
  expect(result.body.code).toBe('invalid_request');
  expect(await authoritativeProgressRows()).toEqual(before);
});

test('owner discovery pages exact occurrences across subjects and rejects stale or foreign cursors', async () => {
  const firstSubject = await createSubject();
  const secondSubject = await createSubject();
  const first = await start(firstSubject, 'scalar_amount', 'minute');
  const repeat = await start(firstSubject, 'cursor_position', 'page');
  const otherSubject = await start(secondSubject, 'completed_units', 'episode');
  const completed = await request('owner', 'POST', `/v1/progressSessions/${repeat.id}:complete`, {
    revision: repeat.revision,
  });
  expect(completed.response.status).toBe(200);

  const occurrences: Record<string, any>[] = [];
  let cursor: string | undefined;
  do {
    const result = await request(
      'owner',
      'GET',
      `/v1/progressSessionDiscovery?limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
    );
    expect(result.response.status).toBe(200);
    expect(result.body.viewerState).toBe('signed_in');
    occurrences.push(...result.body.progressSessions);
    cursor = result.body.next ?? undefined;
  } while (cursor);

  expect(occurrences.map((row) => row.id)).toHaveLength(3);
  expect(new Set(occurrences.map((row) => row.id))).toEqual(new Set([first.id, repeat.id, otherSubject.id]));
  expect(occurrences.find((row) => row.id === repeat.id)?.allowedActions.complete).toEqual({
    allowed: false,
    reason: 'session_not_active',
  });
  const subjectMode = await request(
    'owner',
    'GET',
    `/v1/progressSessionDiscovery?subjectId=${firstSubject}&mode=cursor_position`,
  );
  expect(subjectMode.response.status).toBe(200);
  expect(subjectMode.body.progressSessions.map((row: Record<string, unknown>) => row.id)).toEqual([repeat.id]);
  const statePage = await request('owner', 'GET', '/v1/progressSessionDiscovery?state=completed');
  expect(statePage.body.progressSessions.map((row: Record<string, unknown>) => row.id)).toEqual([repeat.id]);
  const profileEmpty = await request(
    'owner',
    'GET',
    '/v1/progressSessionDiscovery?profileId=00000000-0000-4000-8000-000000000099',
  );
  expect(profileEmpty).toMatchObject({ response: { status: 200 }, body: { progressSessions: [], next: null } });
  const retainedPin = await db.admin.query<{ profileId: string }>(
    'SELECT library_profile_pin ->> \'profileId\' AS "profileId" FROM library.progress_session WHERE route=$1 AND session_id=$2',
    [accountRoute, first.id],
  );
  expect(retainedPin.rows[0]?.profileId).toBeString();
  const byRetainedProfile = await request(
    'owner',
    'GET',
    `/v1/progressSessionDiscovery?profileId=${encodeURIComponent(retainedPin.rows[0]!.profileId)}`,
  );
  expect(byRetainedProfile.response.status).toBe(200);
  expect(byRetainedProfile.body.progressSessions.map((row: Record<string, unknown>) => row.id)).toContain(first.id);

  const firstPage = await request('owner', 'GET', '/v1/progressSessionDiscovery?limit=1');
  expect(typeof firstPage.body.next).toBe('string');
  const changedPredicate = await request(
    'owner',
    'GET',
    `/v1/progressSessionDiscovery?limit=1&mode=cursor_position&cursor=${encodeURIComponent(firstPage.body.next)}`,
  );
  expect(changedPredicate.response.status).toBe(400);
  expect(changedPredicate.body.code).toBe('invalid_cursor');
  const changedLanguage = await request(
    'owner',
    'GET',
    `/v1/progressSessionDiscovery?limit=1&cursor=${encodeURIComponent(firstPage.body.next)}`,
    undefined,
    undefined,
    { language: 'ja' },
  );
  expect(changedLanguage.response.status).toBe(400);
  const changedOrigin = await request(
    'owner',
    'GET',
    `/v1/progressSessionDiscovery?limit=1&cursor=${encodeURIComponent(firstPage.body.next)}`,
    undefined,
    undefined,
    { origin: 'https://other.test' },
  );
  expect(changedOrigin.response.status).toBe(400);
  const foreign = await request(
    'other',
    'GET',
    `/v1/progressSessionDiscovery?limit=1&cursor=${encodeURIComponent(firstPage.body.next)}`,
  );
  expect(foreign.response.status).toBe(400);
  expect(foreign.body.code).toBe('invalid_cursor');

  await start(firstSubject, 'scalar_amount', 'chapter');
  const membershipChanged = await request(
    'owner',
    'GET',
    `/v1/progressSessionDiscovery?limit=1&cursor=${encodeURIComponent(firstPage.body.next)}`,
  );
  expect(membershipChanged.response.status).toBe(409);
  expect(membershipChanged.body.code).toBe('stale_cursor');
  const deletionPage = await request('owner', 'GET', '/v1/progressSessionDiscovery?limit=1');
  await db.admin.query('DELETE FROM library.progress_session WHERE route=$1 AND session_id=$2', [
    accountRoute,
    deletionPage.body.progressSessions[0].id,
  ]);
  const deletedAnchor = await request(
    'owner',
    'GET',
    `/v1/progressSessionDiscovery?limit=1&cursor=${encodeURIComponent(deletionPage.body.next)}`,
  );
  expect(deletedAnchor.response.status).toBe(409);
  expect(deletedAnchor.body.code).toBe('stale_cursor');

  const active = occurrences.find((row) => row.id === otherSubject.id)!;
  const retired = await request('owner', 'POST', `/v1/progressSessions/${active.id}:retire`, {
    revision: active.revision,
  });
  expect(retired.response.status).toBe(200);
  const withoutRetired = await request('owner', 'GET', '/v1/progressSessionDiscovery');
  expect(withoutRetired.body.progressSessions.map((row: Record<string, unknown>) => row.id)).not.toContain(active.id);
  await db.admin.query(
    "UPDATE library.progress_session SET state='active', revision=revision+1 WHERE route=$1 AND session_id=$2",
    [accountRoute, active.id],
  );
  const restored = await request('owner', 'GET', '/v1/progressSessionDiscovery?mode=completed_units');
  expect(restored.body.progressSessions.map((row: Record<string, unknown>) => row.id)).toContain(active.id);
});

test('owner discovery request cost stays bounded as a private library grows to 4096 sessions', async () => {
  const subjectId = await createSubject('other');
  const template = await start(subjectId, 'scalar_amount', 'minute', {}, 'other');
  const route = routeOf(other)!;
  const measurements: {
    scale: number;
    statements: number;
    requestBytes: number;
    responseBytes: number;
    sqlRows: number;
    sqlBlocks: number;
    progressWrites: number;
    serializedBytes: number;
    backends: number;
    backgroundStatements: number;
    plans: number;
  }[] = [];
  let previous = 1;

  for (const scale of [64, 512, 4096]) {
    const ids = Array.from({ length: scale - previous }, () => newId(route));
    await db.admin.query(
      `INSERT INTO library.progress_session
       SELECT (jsonb_populate_record(NULL::library.progress_session,
         to_jsonb(template) || jsonb_build_object('session_id', copy.session_id))).*
       FROM library.progress_session AS template
       CROSS JOIN unnest($3::uuid[]) AS copy(session_id)
       WHERE template.route = $1 AND template.session_id = $2`,
      [route, template.id, ids],
    );
    await db.admin.query('ANALYZE library.progress_session');
    const count = await db.admin.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM library.progress_session WHERE route = $1 AND account_id = $2',
      [route, other],
    );
    expect(Number(count.rows[0]?.count)).toBe(scale);

    const result = await capture(db, () => request('other', 'GET', '/v1/progressSessionDiscovery?limit=50'), {
      includeBackends: true,
    });
    expect(result.value.response.status).toBe(200);
    expect(result.value.body.viewerState).toBe('signed_in');
    expect(result.value.body.progressSessions).toHaveLength(50);
    expect(typeof result.value.body.next).toBe('string');
    expect(new Set(result.value.body.progressSessions.map((row: Record<string, unknown>) => row['id'])).size).toBe(50);
    expect(
      result.value.body.progressSessions.every(
        (row: Record<string, unknown>) => typeof row['subject'] === 'object' && row['subject'] !== null,
      ),
    ).toBe(true);

    const captured = result.capture;
    const cost = costOf(captured);
    const sum = (values: readonly number[] | undefined) => (values ?? []).reduce((total, value) => total + value, 0);
    const allStatements = [...captured.statements, ...(captured.backgroundStatements ?? [])];
    measurements.push({
      scale,
      statements: allStatements.length,
      requestBytes: sum(captured.requestBytes) + sum(captured.backgroundRequestBytes),
      responseBytes: sum(captured.responseBytes) + sum(captured.backgroundResponseBytes),
      sqlRows: cost.rows + (cost.backgroundRows ?? 0),
      sqlBlocks: cost.blocks + (cost.backgroundBlocks ?? 0),
      progressWrites: allStatements.filter(
        (statement) =>
          /\b(?:INSERT|UPDATE|DELETE|MERGE|TRUNCATE)\b/i.test(statement) &&
          /\blibrary\.(?:progress_session|progress_discovery_generation|progress_unit|progress_change)\b/i.test(
            statement,
          ),
      ).length,
      serializedBytes: Buffer.byteLength(JSON.stringify(result.value.body), 'utf8'),
      backends: new Set(captured.statementBackends ?? []).size,
      backgroundStatements: captured.backgroundStatements?.length ?? 0,
      plans: captured.plans.length + (captured.backgroundPlans?.length ?? 0),
    });
    previous = scale;
  }

  const [small, medium, large] = measurements;
  expect(small!.statements).toBeLessThanOrEqual(128);
  expect(small!.requestBytes).toBeLessThanOrEqual(1_000_000);
  expect(small!.responseBytes).toBeLessThanOrEqual(1_000_000);
  expect(small!.sqlRows).toBeLessThanOrEqual(1024);
  expect(small!.sqlBlocks).toBeLessThanOrEqual(256);
  expect(small!.serializedBytes).toBeLessThanOrEqual(1_000_000);
  expect(small!.plans).toBeLessThanOrEqual(small!.statements);
  expect(small!.backends).toBe(1);
  expect(small!.backgroundStatements).toBe(0);
  expect(small!.progressWrites).toBe(0);

  // Opaque IDs and cursors vary within the same fixed-page contract; keep the established byte ceiling per scale.
  for (const measurement of measurements) {
    expect(measurement.requestBytes).toBeLessThanOrEqual(1_000_000);
    expect(measurement.responseBytes).toBeLessThanOrEqual(1_000_000);
    expect(measurement.serializedBytes).toBeLessThanOrEqual(1_000_000);
  }
  expect(medium!).toMatchObject({
    statements: small!.statements,
    sqlRows: small!.sqlRows,
    progressWrites: small!.progressWrites,
    backends: small!.backends,
    backgroundStatements: small!.backgroundStatements,
    plans: small!.plans,
  });
  expect(large!).toMatchObject({
    statements: small!.statements,
    sqlRows: small!.sqlRows,
    progressWrites: small!.progressWrites,
    backends: small!.backends,
    backgroundStatements: small!.backgroundStatements,
    plans: small!.plans,
  });
  expect(Math.max(small!.sqlBlocks, medium!.sqlBlocks, large!.sqlBlocks) - small!.sqlBlocks).toBeLessThanOrEqual(32);
});

const deadline = () => Date.now() + 10_000;

async function decisions(platform: Pool, { ticket }: MainProposal) {
  return (
    await platform.query(
      `SELECT outcome, pending_actor FROM access.main_authority_decision
     WHERE partition_no=$1 AND attempt_id=$2 AND binding=$3`,
      [ticket.partition, ticket.attemptId, ticket.binding],
    )
  ).rows;
}

async function expectSuspensionPriority(platform: Pool, proposal: MainProposal) {
  // Pause native suspension after updating the account, before fencing the partition.
  const writer = await platform.connect();
  try {
    await writer.query('BEGIN');
    const receipt = await suspendStatement.run(writer, {
      route: accountRoute,
      account_id: proposal.identity.accountId,
      receipt_id: newId(accountRoute),
      reason: 'Concurrent suspension',
      transaction_id: Bun.randomUUIDv7(),
    });
    expect(receipt?.minimumAuthnEpoch).toBe('2');
    await expect(platformMainAuthority(platform).decide(proposal, deadline())).rejects.toMatchObject({ code: '55P03' });
    const partition = await writer.query(
      'SELECT partition_no FROM core.partition WHERE partition_no=$1 FOR UPDATE NOWAIT',
      [proposal.ticket.partition],
    );
    expect(partition.rowCount).toBe(1);
    expect(await decisions(platform, proposal)).toEqual([]);
  } finally {
    try {
      await writer.query('ROLLBACK');
    } finally {
      writer.release();
    }
  }
}

async function expectScalarEffects(sessionId: string, amount: string | null, records: MainProposal[]) {
  const args = [accountRoute, sessionId];
  const session = await db.admin.query(
    'SELECT revision, amount::text, transaction_id FROM library.progress_session WHERE route=$1 AND session_id=$2',
    args,
  );
  expect(session.rows).toHaveLength(1);
  expect(session.rows[0]).toMatchObject({ revision: records.length + 1, amount });
  const changes = await db.admin.query(
    `SELECT change_no, transaction_id FROM library.progress_change
     WHERE route=$1 AND session_id=$2 ORDER BY change_no LIMIT 3`,
    args,
  );
  expect(changes.rows).toEqual(
    records.map(({ ticket }, index) => ({
      change_no: index + 2,
      transaction_id: ticket.attemptId,
    })),
  );
  if (records.length) {
    expect(session.rows[0].transaction_id).toBe(records.at(-1)!.ticket.attemptId);
    await expectRecordHistory(sessionId, [
      { account_id: owner, roles: R.owner | R.actor | R.principal | R['acting-human'] },
    ]);
  }
}

test('scalar saves settle the exact prepared effects once across interruption, lost replies and suspension', async () => {
  const saved = await start(await createSubject(), 'scalar_amount', 'minute');
  const denied = await start(await createSubject('other'), 'scalar_amount', 'minute', {}, 'other');
  const original = requireLibraryDomain();
  const source = new URL(db.url);
  source.pathname = '/template0';
  const fixture = await openIsolatedDatabase(source);
  const platform = createPool(fixture.url, { max: 4 });
  const main = createPool(db.url, { max: 2 });
  const provider = platformMainAuthority(platform);
  try {
    await migratePlatform(fixture.url);
    await enableMainErasureReceiving(platform, deadline());
    for (const account of [owner, other]) {
      await platform.query(
        `INSERT INTO access.account(route,account_id,kind,state,transaction_id,membership_inverse_complete)
         VALUES ($1,$2,'actor','active',$2,true)`,
        [accountRoute, account],
      );
      await installIdentityGrants(platform, GLOBAL_CONTEXT, account, ['gate:reading_progress']);
    }

    const secret = Buffer.alloc(32, 101).toString('base64url');
    const config = { origin: 'http://platform.test', secret, revision: 'a'.repeat(40) };
    const handle = mainAuthorityHandler(secret, {
      ...provider,
      authClosure: (request, end) => readMainAuthClosure(platform, request, end),
      lifecycle: (request, end) => readMainLifecycle(platform, request, end),
      erasure: (evidence, end) => receiveMainErasureEvidence(platform, evidence, end),
    });
    // Detached request scope, as on the private Platform host. Intercept only a
    // single decide call. Authentication, reads, retries and recovery use the wire.
    const outside = AsyncLocalStorage.snapshot();
    type Timing = 'before' | 'after' | 'suspend-first' | 'save-first';
    let interrupt: Timing | undefined;
    let unavailable = false;
    const captured: Partial<Record<Timing, MainProposal>> = {};
    const unexpected: MainProposal[] = [];
    let hookFailure: unknown;
    const authority = connectMainAuthority(config, (req) =>
      outside(async () => {
        if (unavailable) return new Response(null, { status: 503 });
        const message = (await req.clone().json()) as { method: string; input: MainProposal };
        if (message.method !== 'decide') return handle(req);
        const timing = interrupt;
        interrupt = undefined;
        const proposal = message.input;
        if (!timing) {
          unexpected.push(proposal);
          return handle(req);
        }
        captured[timing] = proposal;
        if (timing === 'before') throw new Error('Interrupted before the first vote');
        try {
          if (timing === 'suspend-first') {
            await expectSuspensionPriority(platform, proposal);
            await suspendAccount(platform, other);
          }
          const reply = await handle(req);
          if (timing === 'save-first') await suspendAccount(platform, owner);
          if (timing !== 'after') return reply;
        } catch (error) {
          hookFailure = error;
          throw error;
        }
        throw new Error('Lost decision reply');
      }),
    );
    bindMainAuthority(main, authority);
    const context = { app: buildApp(main) };
    const path = '/v1/progressSessions/' + saved.id;
    const firstKey = key();
    const save = (amount = '7') =>
      request('owner', 'POST', path + ':record', { revision: 1, amount }, firstKey, context);
    const read = () => request('owner', 'GET', path, undefined, undefined, context);
    const recovery = () => mainReconciliation(main, connectMainAuthority(config, handle));
    const settle = () => recovery().settle(deadline(), true);
    const acknowledge = () => recovery().acknowledge(deadline());
    const retry = connectMainAuthority(config, handle);
    const worker = activeMainRecovery(main, retry);
    const advertise = async (candidate = worker) => {
      await candidate.settle(deadline());
      await candidate.acknowledge(deadline());
      await candidate.refresh(deadline());
    };
    const prepared = async () =>
      (await db.admin.query('SELECT gid FROM pg_prepared_xacts WHERE database=current_database() ORDER BY gid')).rows;
    const receipts = async ({ ticket, identity, operation }: MainProposal, header: string) => {
      const candidates = receiptKeyCandidates(
        testReceiptKeys(),
        operation,
        { kind: 'account', id: identity.accountId },
        idempotencyKeyOf(header),
      );
      const result = await db.admin.query(
        `SELECT transaction_id FROM core.receipt
         WHERE partition_no=$1 AND principal_kind='account' AND principal_id=$2
           AND command_kind=$3 AND idempotency_key=ANY($4::text[])`,
        [ticket.partition, identity.accountId, operation, candidates],
      );
      return result.rows;
    };

    // The local opening remains active throughout. Neither it nor an
    // earlier positive response can cover a private outage or revocation.
    expectStatus(await read(), 200);
    unavailable = true;
    expectStatus(await read(), 503);
    expectStatus(await save(), 503);
    unavailable = false;
    await platform.query(
      `UPDATE access.resource_grant SET valid=tstzrange(NULL, clock_timestamp(), '[)')
       WHERE route=0 AND resource_id=$1 AND subject_id=$2 AND action='gate:reading_progress'`,
      [GLOBAL_CONTEXT, owner],
    );
    expect((await read()).body.code).toBe('platform_closed');
    expect((await save()).body.code).toBe('platform_closed');
    await platform.query(
      `UPDATE access.resource_grant SET valid='(,)'::tstzrange
       WHERE route=0 AND resource_id=$1 AND subject_id=$2 AND action='gate:reading_progress'`,
      [GLOBAL_CONTEXT, owner],
    );
    const unsupported = await request(
      'owner',
      'POST',
      '/v1/subjects',
      {
        type: PROGRESS_TEST_TYPE,
        labels: { en: 'Outside Main v1' },
      },
      key(),
      context,
    );
    expect(unsupported.body.code).toBe('platform_closed');
    expect(await prepared()).toEqual([]);
    // Installation and authorized reads do not imply fresh write admission.
    expectStatus(await save(), 503);
    await worker.settle(deadline());
    await worker.refresh(deadline());
    expectStatus(await save(), 503);
    const previous = connectMainAuthority({ ...config, revision: 'b'.repeat(40) }, handle);
    await advertise(activeMainRecovery(main, previous));
    expectStatus(await save(), 503);
    const foreign = crypto.randomUUID();
    await advertise(activeMainRecovery(main, { ...retry, probe: async () => foreign }));
    expectStatus(await save(), 503);
    await advertise();
    await main.query("UPDATE access.main_recovery SET worker_role = 'other-owner'");
    expectStatus(await save(), 503);
    await advertise();
    await main.query("UPDATE access.main_recovery SET database_name = 'other-main'");
    expectStatus(await save(), 503);
    await advertise();
    await main.query("UPDATE access.main_recovery SET observed_at = statement_timestamp() - interval '11 seconds'");
    expectStatus(await save(), 503);
    expect(await prepared()).toEqual([]);
    expect(unexpected).toEqual([]);
    await advertise();
    interrupt = 'before';
    const interrupted = await save();
    expectStatus(interrupted, 500);
    expect(interrupted.body.effect_status).toBe('unknown');
    const canceled = captured.before!;
    expect(await prepared()).toEqual([{ gid: preparedName(canceled.ticket) }]);
    // No decision exists. A different enrolled issuer seeing this attempt
    // must leave it alone, even if the network and credentials are healthy.
    const misplaced = mainReconciliation(main, {
      ...retry,
      resolve: (ticket, end) => retry.resolve({ ...ticket, installation: foreign }, end),
    });
    await expect(misplaced.settle(deadline(), true)).rejects.toMatchObject({ reason: 'overloaded' });
    const otherTicket = mainTicket(
      canceled.ticket.attemptId,
      canceled.identity,
      canceled.operation,
      canceled.effects,
      foreign,
    );
    await expect(retry.decide({ ...canceled, ticket: otherTicket }, deadline())).rejects.toMatchObject({
      reason: 'overloaded',
    });
    expect(await decisions(platform, canceled)).toEqual([]);
    expect(await prepared()).toEqual([{ gid: preparedName(canceled.ticket) }]);
    // A different release can resolve the same installation without any
    // current write observation.
    await worker.withdraw(deadline());
    expect(await mainReconciliation(main, previous).settle(deadline(), true)).toBe(true);
    expect(await settle()).toBe(false);
    expect(await decisions(platform, canceled)).toEqual([{ outcome: 'cancel', pending_actor: null }]);
    expect(await retry.decide(canceled, deadline())).toBe('cancel');

    // Authentication sees a live assignment only on the native issuer.
    // Its existence never authorizes a delegated progress save.
    const assignment = { route: accountRoute, principal_id: other, request_id: newId(accountRoute), authn_epoch: 1 };
    await createAssignment.run(platform, {
      ...assignment,
      transaction_id: Bun.randomUUIDv7(),
      actor_id: owner,
      valid: '(,)',
    });
    const delegated = { ...canceled.identity, requestedBy: `urn:rezics:request:${other}:${assignment.request_id}` };
    expect((await retry.current(delegated, false, deadline())).vote).toBe('allow');
    expect((await retry.current(delegated, true, deadline())).vote).toBe('deny');
    await revokeAssignment.run(platform, { ...assignment, at: new Date().toISOString() });
    expect((await retry.current(delegated, false, deadline())).vote).toBe('deny');
    expect(await acknowledge()).toBe(false);
    expect(await receipts(canceled, firstKey)).toEqual([]);
    await expectScalarEffects(saved.id, null, []);

    await advertise();
    interrupt = 'after';
    const lost = await save();
    expectStatus(lost, 500);
    expect(lost.body.effect_status).toBe('unknown');
    const committed = captured.after!;
    expect(committed.ticket.attemptId).not.toBe(canceled.ticket.attemptId);
    expect(await decisions(platform, committed)).toEqual([{ outcome: 'commit', pending_actor: owner }]);
    expect(await prepared()).toEqual([{ gid: preparedName(committed.ticket) }]);
    expect(await receipts(committed, firstKey)).toEqual([]);
    await expectScalarEffects(saved.id, null, []);
    for (const blocked of [
      await read(),
      await request('owner', 'POST', path + ':record', { revision: 1, amount: '8' }, key(), context),
    ]) {
      expectStatus(blocked, 503);
      expect(blocked.body.code).toBe('transaction_retry_exhausted');
      expect(blocked.body.progressSession).toBeUndefined();
    }

    expect(await settle()).toBe(true);
    expect(await settle()).toBe(false);
    expect(await prepared()).toEqual([]);
    await expectScalarEffects(saved.id, '7', [committed]);
    expect(await decisions(platform, committed)).toEqual([{ outcome: 'commit', pending_actor: owner }]);
    await expect(retry.delivered({ ...committed.ticket, installation: foreign }, deadline())).rejects.toMatchObject({
      reason: 'overloaded',
    });
    expect(await decisions(platform, committed)).toEqual([{ outcome: 'commit', pending_actor: owner }]);
    // Platform acknowledges the effect but the worker loses that response.
    // The next empty end-of-sweep poll cannot hide the retained delivery.
    const interruptedDelivery = activeMainRecovery(main, {
      ...retry,
      async delivered(item, end) {
        await retry.delivered(item, end);
        throw new Error('Lost delivered reply');
      },
    });
    await expect(interruptedDelivery.acknowledge(deadline())).rejects.toThrow('Lost delivered reply');
    await main.query(
      "UPDATE access.main_authority_delivery SET queued_at=statement_timestamp() - interval '31 seconds'",
    );
    await advertise(interruptedDelivery);
    expect(interruptedDelivery.lag()).toMatchObject({ oldestDeliveryAt: expect.any(Number) });
    expectStatus(await request('owner', 'POST', path + ':record', { revision: 2, amount: '9' }, key(), context), 503);
    expect(await prepared()).toEqual([]);
    expect(await acknowledge()).toBe(true);
    expect(await acknowledge()).toBe(false);
    await interruptedDelivery.withdraw(deadline());
    expect(await decisions(platform, committed)).toEqual([{ outcome: 'commit', pending_actor: null }]);
    // A different, internally consistent binding cannot borrow a prior attempt's decision.
    const effects = Buffer.alloc(32, 42).toString('base64url');
    const ticket = mainTicket(
      committed.ticket.attemptId,
      committed.identity,
      committed.operation,
      effects,
      committed.ticket.installation,
    );
    await expect(retry.decide({ ...committed, ticket, effects }, deadline())).rejects.toMatchObject({
      reason: 'overloaded',
    });
    const replay = await save();
    expectStatus(replay, 200);
    expect(replay.body.progressSession).toMatchObject({ id: saved.id, revision: 2, amount: '7' });
    const conflict = await save('8');
    expectStatus(conflict, 422);
    expect(conflict.body.code).toBe('idempotency_conflict');
    expect(await receipts(committed, firstKey)).toEqual([{ transaction_id: committed.ticket.attemptId }]);
    await expectScalarEffects(saved.id, '7', [committed]);

    // Platform commits, then suspends before Main receives its vote. The
    // original effect must land, but disclosure and receipt replay are fresh.
    await advertise();
    interrupt = 'save-first';
    const nextKey = key();
    const next = () => request('owner', 'POST', path + ':record', { revision: 2, amount: '9' }, nextKey, context);
    const applied = await next();
    if (hookFailure) throw hookFailure;
    expectStatus(applied, 401);
    expect(applied.body.effect_status).toBe('applied');
    const winner = captured['save-first']!;
    expect(await receipts(winner, nextKey)).toEqual([{ transaction_id: winner.ticket.attemptId }]);
    expect(await decisions(platform, winner)).toEqual([{ outcome: 'commit', pending_actor: owner }]);
    expect(await acknowledge()).toBe(true);
    expect(await retry.resolve(winner.ticket, deadline())).toBe('commit');
    for (const refused of [applied, await read(), await next(), await save()]) {
      expectStatus(refused, 401);
      expect(refused.body.code).toBe('invalid_credentials');
      expect(refused.body.progressSession).toBeUndefined();
    }
    await expectScalarEffects(saved.id, '9', [committed, winner]);

    await advertise();
    interrupt = 'suspend-first';
    const deniedKey = key();
    const attempt = () =>
      request(
        'other',
        'POST',
        '/v1/progressSessions/' + denied.id + ':record',
        { revision: 1, amount: '5' },
        deniedKey,
        context,
      );
    const refused = await attempt();
    if (hookFailure) throw hookFailure;
    expectStatus(refused, 401);
    expect(refused.body.effect_status).toBe('not_applied');
    const loser = captured['suspend-first']!;
    expect(await decisions(platform, loser)).toEqual([{ outcome: 'deny', pending_actor: null }]);
    expect(await prepared()).toEqual([]);
    expect(await acknowledge()).toBe(false);
    expect(await receipts(loser, deniedKey)).toEqual([]);
    expectStatus(await attempt(), 401);
    expect(unexpected).toEqual([]);
    await expectScalarEffects(denied.id, null, []);
    const local = await db.admin.query(
      'SELECT state FROM access.account WHERE route=$1 AND account_id=ANY($2::uuid[])',
      [accountRoute, [owner, other]],
    );
    expect(local.rows).toEqual([{ state: 'active' }, { state: 'active' }]);
  } finally {
    bindLibraryDomain(original);
    // A failed assertion can leave one prepared transaction. PostgreSQL
    // cannot drop its database until that transaction has been settled.
    await closeDatabaseResources(
      () => db.admin.query('DELETE FROM access.main_recovery'),
      () => mainReconciliation(db.admin, provider).settle(deadline(), true),
      () => mainReconciliation(db.admin, provider).acknowledge(deadline()),
      () => main.end(),
      () => platform.end(),
      () => fixture.close(),
    );
  }
}, 120_000);
