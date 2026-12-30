import { afterEach, expect, test } from 'bun:test';
import { createCurrentConsentReader } from '@rezics/auth/current-consent';
import { bundledRelease } from '@rezics/definitions/bundled';
import { fromPlainText } from '@rezics/document';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { createKernel, createKernelAccessResolver, realmAwareContentAccess } from '../../src/http/kernel.ts';
import { readContentEditionMechanicalSaleAuthority } from '../../src/content/edition-sale.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { createWorkClient } from '../../src/work/client.ts';
import { accessClock } from '../../src/access/access-clock.ts';
import { createAccess } from '../../src/access/factory.ts';
import { composeSearchNativeAccess } from '../../src/composition/search-native.ts';
import { accessCheck, AuthenticationError } from '../../src/request/access.ts';
import { createSessionRevocationCommands } from '../../src/access/session-revocation.ts';
import { ACCESS_WORK_AXES } from '../../src/access/work.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { startConsentServer } from '../community/membership-fixture.ts';
import { startKernelWorker, stopKernelWorker } from '../community/support/realm-worker.ts';
import { createNativeContentSystem, nativeOperator } from '../content/support/native-system.ts';
import { createEditionSource } from '../content/support/edition-source.ts';
import { value } from '../content/support/edition-fixture.ts';
import { seedGovernanceAuthority } from '../content/support/disclosure-fixtures.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { testReceiptKeys, testReceiptKeysEnv } from '../support/receipt-keys.ts';
import { productionActions } from '../support/production-actions.ts';
import { currentAuthorityOperands, startCurrentAuthorityWorker } from './support/current-authority-worker.ts';

const cleanup: Array<() => Promise<void>> = [];
afterEach(() => closeDatabaseResources(...cleanup.splice(0).reverse()));

test('HTTP, worker and Search follow current Realm grants and session revocation during a sale', async () => {
  const system = await createNativeContentSystem({ databaseUrl: process.env.DATABASE_URL! });
  cleanup.push(() => system.close());
  const pool = system.database.pool;
  await bootstrapRelease(pool, bundledRelease);
  const consent = createCurrentConsentReader({ database: system.database.authPool });
  const readConsent = ({ actorAccountId, clientId }: { actorAccountId: string; clientId: string }) =>
    consent.readCurrentConsent({ actorAccountId, clientId });
  const databaseUrl = pool.options.connectionString!;
  const work = await createWorkClient(databaseUrl, pool);
  cleanup.push(() => work.close());
  const clock = accessClock(system.access);
  const app = createKernel({
    pool,
    clock,
    workClient: work,
    routeKey: system.routeKey,
    tokens: system.tokenKeys,
    receiptKeys: testReceiptKeys(),
    access: system.access,
    content: { readConsent },
    writeRate: createWriteRateLimiter({ secret: 'current-authority-native-parent-rate-secret' }),
  });
  const author = system.actors.author;
  const reader = system.actors.other;
  async function call(bearer: string, path: string, method = 'GET', body?: unknown, version?: string) {
    return app.handle(
      new Request(`https://content.test${path}`, {
        method,
        headers: {
          authorization: `Bearer ${bearer}`,
          ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(crypto.randomUUID()) }),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(version ? { 'if-match': JSON.stringify(version) } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  }
  const { subjectId, placeId: realmId } = await createEditionSource(
    (path, body) => value(call(author.bearer, path, 'POST', body), 201),
    'Native source',
  );
  const realm = `/v1/realms/${realmId}`;
  const resource = { route: routeOf(realmId)!, id: realmId };
  const created = await value<{
    thread: { id: string; firstPost: { id: string; revisionId: string; sha256: string } };
  }>(
    call(author.bearer, '/v1/threads', 'POST', {
      title: 'Native sale source',
      body: fromPlainText('A genuinely authored source'),
      licence: 'CC0-1.0',
      subjectIds: [subjectId],
      placeId: realmId,
      visibility: 'protected',
    }),
    201,
  );
  const post = created.thread.firstPost;
  const edition = await value<{ editionId: string; editionRevision: string }>(
    call(author.bearer, '/v1/contentEditions', 'POST', {
      postId: post.id,
      revisionId: post.revisionId,
      targetSubjectId: subjectId,
    }),
    201,
  );
  await value(
    call(author.bearer, `/v1/contentEditions/${edition.editionId}:publish`, 'POST', {}, edition.editionRevision),
    200,
  );

  // The membership executor restores its initiators over HTTPS from this fixture's real Auth database.
  const temporary = resolve(import.meta.dir, '../../../../.temp');
  await mkdir(temporary, { recursive: true });
  const server = await startConsentServer(async (input) => (await readConsent(input))?.scopes ?? null, temporary);
  cleanup.push(() => server.close());
  const { issuer, audience, jwksUrl } = system.nativeAuth.verifier;
  const search = composeSearchNativeAccess({
    pool,
    defaults: {
      tokens: system.tokenKeys,
      receiptKeys: testReceiptKeys(),
      clock,
      deadlineNow: () => Date.now(),
      access: (config) =>
        createAccess({
          ...config,
          auth: {
            issuer,
            audience,
            jwksUrl,
            fetch: (url, init) => system.nativeAuth.handler(new Request(url, init)),
          },
        }),
    },
  });
  const executor = await startKernelWorker({
    DATABASE_URL: databaseUrl,
    KERNEL_EXECUTOR_ID: `current-authority-${crypto.randomUUID()}`,
    KERNEL_ROUTE_KEY: Buffer.from(system.routeKey).toString('base64url'),
    KERNEL_SESSION_KEYS: [...system.tokenKeys.keys]
      .map(([id, key]) => `${id}:${Buffer.from(key).toString('base64url')}`)
      .join(','),
    ...testReceiptKeysEnv(),
    AUTH_ISSUER: issuer,
    AUTH_AUDIENCE: audience,
    AUTH_JWKS_URL: jwksUrl,
    STRIPE_SECRET_KEY: 'sk_test_current_authority',
    STRIPE_MANAGED_PAYMENTS: 'false',
    CHECKOUT_SUCCESS_URL: 'https://web.example.test/success',
    CHECKOUT_CANCEL_URL: 'https://web.example.test/cancel',
    OPENSEARCH_URL: '',
    ...server.env,
  });
  cleanup.push(() => stopKernelWorker(executor));
  const child = await startCurrentAuthorityWorker({
    databaseUrl,
    authDatabaseUrl: system.database.authPool.options.connectionString!,
    auth: system.nativeAuth,
    routeKey: system.routeKey,
    referenceKeys: system.tokenKeys,
  });
  cleanup.push(() => child.close());
  async function checkRealm(expected: boolean) {
    const context = { pool, deadline: Date.now() + 10_000 };
    const actor = await search.authenticate(reader.bearer, context);
    const check = await accessCheck(search, actor, 'realm:read', resource, context);
    expect(await check(pool)).toBe(expected);
    const isolated = await child.send({ kind: 'check', bearer: reader.bearer, action: 'realm:read', resource });
    expect(isolated.status).toBe(expected ? 200 : 403);
  }
  async function read(path: string, status: 200 | 401 | 404, anonymous = false) {
    const url = `https://content.test${path}`;
    const headers: [string, string][] = anonymous ? [] : [['authorization', `Bearer ${reader.bearer}`]];
    const parent = await app.handle(new Request(url, { headers }));
    const isolated = await child.send({ kind: 'http', url, method: 'GET', headers });
    expect({ parent: parent.status, child: isolated.status }).toEqual({ parent: status, child: status });
    const body = await parent.json();
    if (status === 200) expect(JSON.parse(isolated.body)).toEqual(body);
    else {
      const code = status === 404 ? 'not_found' : 'invalid_credentials';
      expect(body).toMatchObject({ code });
      expect(JSON.parse(isolated.body)).toMatchObject({ code });
    }
    return body;
  }

  // Only the grantor gets fixture authority. The reader receives ordinary grants.
  const grantor = nativeOperator(system);
  await seedGovernanceAuthority(pool, resource.route, realmId, grantor.actor.accountId, [
    'access:grant',
    'realm:join',
    'realm:read',
  ]);
  const grant = {
    resource,
    subject: { kind: 'account', id: reader.actor.accountId },
    actions: ['realm:read'],
    valid: '(,)',
  };
  await value(call(grantor.bearer, '/v1/grants', 'POST', { ...grant, actions: ['realm:join'] }), 201);
  const own = `${realm}/members/me`;
  const publication = `/v1/publication-places/${realmId}/slow-mode?kind=discussion`;
  async function membership(method: 'POST' | 'DELETE') {
    const accepted = await value<{ workflowId: string }>(call(reader.bearer, `${realm}/membership`, method), 202);
    expect(await work.retrieveWorkflow(accepted.workflowId).getResult()).toBeUndefined();
  }
  // Self-join is public only. Protect this same Realm so membership alone must open its publication.
  expect(await read(own, 200)).toEqual({ state: 'none', since: null });
  await membership('POST');
  const member = await read(own, 200);
  expect(member).toEqual({ state: 'member', since: expect.any(String) });
  const head = await value<{ realm: { headRevisionId: string } }>(call(author.bearer, realm), 200);
  await value(call(author.bearer, realm, 'PATCH', { visibility: 'protected' }, head.realm.headRevisionId), 200);
  expect(await read(own, 200)).toEqual(member);
  await read(publication, 200);
  await membership('DELETE');
  await read(own, 404);
  await read(publication, 404);

  const parentAccess = realmAwareContentAccess(system.access);
  const dependencies = {
    pool,
    access: parentAccess,
    editionPublisherAccess: system.access,
    readConsent,
    clock,
  };
  async function saleAuthority() {
    const sale = await readContentEditionMechanicalSaleAuthority(dependencies, edition.editionId, {
      deadline: Date.now() + 10_000,
    });
    const isolated = await child.send({ kind: 'sale', editionId: edition.editionId });
    expect(JSON.parse(isolated.body)).toEqual(sale);
    return sale;
  }
  const sale = await saleAuthority();
  expect(sale?.creatorAccountId).toBe(author.actor.accountId);
  expect(sale?.source).toEqual({
    threadId: created.thread.id,
    postId: post.id,
    revisionId: post.revisionId,
    sha256: post.sha256,
  });

  await value(call(grantor.bearer, '/v1/grants', 'POST', grant), 201);
  await checkRealm(true);
  expect(await read(own, 200)).toEqual({ state: 'none', since: null });
  await read(publication, 200);
  await value(call(grantor.bearer, '/v1/grants:revoke', 'POST', grant), 200);
  await checkRealm(false);
  await read(publication, 404);
  await value(call(grantor.bearer, '/v1/grants', 'POST', grant), 201);
  await checkRealm(true);
  await read(publication, 200);
  await read(publication, 404, true);
  await value(
    call(author.bearer, `${realm}/bans/${reader.actor.accountId}`, 'PUT', { reason: 'Current ban' }),
    200,
  );
  await read(publication, 404);
  await read(own, 404);
  const independent = await pool.query(
    `SELECT 1 FROM access.resource_grant
     WHERE route=$1 AND resource_id=$2 AND subject_kind='identity' AND subject_id=$3 AND subject_role=''
       AND action='realm:read' AND valid @> now()`,
    [resource.route, realmId, reader.actor.accountId],
  );
  expect(independent.rowCount).toBe(1);
  expect(await saleAuthority()).toEqual(sale);
  const operands = await currentAuthorityOperands(pool, parentAccess, author.bearer, resource);
  const isolatedOperands = JSON.parse((await child.send({ kind: 'operands', bearer: author.bearer, resource })).body);
  expect(isolatedOperands).toEqual(operands);
  expect(operands.roles.find(([role]) => role === 'content.board.owner')?.[1]).toContain('board:read');
  expect(operands.boardRead).not.toBeNull();
  expect(operands.roles.find(([role]) => role === 'community.realm.owner')?.[1]).toContain('realm:read');
  expect(operands.realmRead).not.toBeNull();
  expect(operands.grants).toContainEqual(
    expect.objectContaining({ subject_id: author.actor.accountId, grant_role: 'community.realm.owner' }),
  );

  // The native Access command fences already-issued credentials before Auth clears sessions.
  const context = { pool, deadline: Date.now() + 10_000 };
  const actor = await system.access.authenticate(reader.bearer, context);
  const revocation = createSessionRevocationCommands({ pool, access: system.access, clock });
  const fenced = await revocation.revoke(
    { ...context, actor },
    { accountId: actor.accountId, key: crypto.randomUUID() },
  );
  expect(BigInt(fenced.value.minimumAuthnEpoch)).toBeGreaterThan(BigInt(actor.authnEpoch));
  await system.nativeAuth.internal.revokeSessions(reader.actor.accountId);
  await read(publication, 401);
  await expect(search.authenticate(reader.bearer, { pool, deadline: Date.now() + 10_000 })).rejects.toBeInstanceOf(
    AuthenticationError,
  );

  // The lazy Kernel projection must carry the native owner's exact work object,
  // context and result. A proxy that forwards only the callable fails here.
  const composition = createKernelAccessResolver({
    pool,
    tokens: system.tokenKeys,
    clock,
    deadlineNow: () => Date.now(),
    access: system.access,
  });
  composition.resolveAccess({ actions: system.actions });
  await assertRoleReceipts(pool, composition, realmId, reader.actor.accountId);
}, 120_000);

async function assertRoleReceipts(
  pool: Pool,
  composition: ReturnType<typeof createKernelAccessResolver>,
  realmId: string,
  accountId: string,
) {
  const roles = composition.realmRoleReader;
  const input = { realmId, accountId: accountId, at: new Date().toISOString() };
  const bound = roles.work!.bound(input)!;
  const result = await roles(pool, input);
  const actual = roles.work!.actual(input, result)!;
  for (const axis of ACCESS_WORK_AXES) expect(actual[axis]).toBeLessThanOrEqual(bound[axis]);
  expect(actual.points).toBeGreaterThan(0);
  expect(roles.work!.actual(input, result)).toBeUndefined();
  const batchInput = { pairs: [{ realmId, accountId: accountId }], at: new Date().toISOString() };
  const batchBound = roles.batchWork!.bound(batchInput)!;
  const batchResult = await roles.batch!(pool, batchInput);
  const batchActual = roles.batchWork!.actual(batchInput, batchResult)!;
  for (const axis of ACCESS_WORK_AXES) expect(batchActual[axis]).toBeLessThanOrEqual(batchBound[axis]);
  expect(batchActual.points).toBeGreaterThan(0);
  expect(roles.batchWork!.actual(batchInput, batchResult)).toBeUndefined();
}

test('lazy native Realm-role composition retains bounded receipts for an authoritative missing Realm', async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL!, max: 1 });
  try {
    const composition = createKernelAccessResolver({
      pool,
      tokens: testReceiptKeys(),
      clock: () => new Date(),
      deadlineNow: () => Date.now(),
    });
    composition.resolveAccess({ actions: productionActions() });
    await assertRoleReceipts(pool, composition, newId(0x1234), newId(0x2345));
  } finally {
    await pool.end();
  }
});
