import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { createAuthService, type AuthService } from '@rezics/auth';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { exportJWK, generateKeyPair } from 'jose';
import { Pool } from 'pg';
import { migrate as migrateAuth } from '../../../auth/scripts/database.ts';
import { bootstrapGovernance, PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { createInitiatorRestorer } from '../../src/access/durable-initiator.ts';
import { createAccountsWorkModule } from '../../src/access/membership-work.ts';
import { createAccess } from '../../src/access/index.ts';
import { readAccount } from '../../src/access/account-data.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { createCommunityWorkModule } from '../../src/community/work.ts';

const communityWorkModule = createCommunityWorkModule({ deadlineNow: () => Date.now() });
import { createRealmMembership, readMembershipInitiator } from '../../src/community/membership.ts';
import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { actionCatalogue, IDEMPOTENCY_HEADER, SESSION_HEADER } from '../../src/http/request.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { createWorkClient, type WorkClient } from '../../src/work/client.ts';
import { startWorker, type WorkerConfig } from '../../src/worker.ts';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import {
  capture,
  captureWithFoldedCost,
  checkGrowth,
  openGrowthDatabase,
  seed,
  type GrowthDatabase,
  type Population,
} from '../support/growth.ts';
import { trustedAccessPorts } from '../support/trusted-access.ts';
import { dropTestDatabase } from '../support/drop-test-database.ts';

const issuer = 'https://realm-boards.auth.test';
const audience = 'https://realm-boards.api.test';
const password = 'realm boards integration password with enough entropy';
const routeKey = new Uint8Array(32).fill(61);
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(62)]]) };
const receiptKeys = testReceiptKeys();
const accountRoute = 0x3456;
const provisioned = new Set<string>();
const growthBody = Buffer.from(serializeDocument(fromPlainText('Fixed protected Realm read growth body')));
const growthBodySha256 = createHash('sha256').update(growthBody).digest();
const growingRelations = new Set([
  'access.account',
  'access.membership_inverse',
  'access.resource_grant',
  'access.resource_role_grant',
  'community.realm_member',
  'community.realm_member_terminal',
  'community.realm_ban',
  'access.resource_denial',
  'content.reaction_total',
  'community.realm',
  'community.realm_revision',
  'content.publication_policy',
  'content.publication_policy_thread',
  'content.thread',
  'content.post',
  'content.revision',
]);

let db: GrowthDatabase;
let authPool: Pool;
let authDatabaseName = '';
let service: AuthService;
let kernel: ReturnType<typeof createKernel>;
let work: WorkClient;
let worker: Awaited<ReturnType<typeof startWorker>>;
let governance: Person;
let owner: Person;
let moderator: Person;
let nonmember: Person;
let publicRealm: Realm;
let protectedRealm: Realm;
let scopes: string[] = [];

type Person = { accountId: string; bearer: string };
type Realm = { realmId: string };
type CallOptions = { bearer?: string; key?: string; headers?: Record<string, string>; body?: unknown };
type CallResult = { response: Response; value: Record<string, any> };

async function issue(email: string, scopes: string[]) {
  const signed = await service.handler(
    new Request(issuer + '/signin', {
      method: 'POST',
      headers: { origin: issuer, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, client_id: 'realm-boards-client', scope: scopes }),
    }),
  );
  expect(signed.status).toBe(200);
  const cookie = signed.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
  const response = await service.handler(
    new Request(issuer + '/token', {
      method: 'POST',
      headers: { origin: issuer, 'content-type': 'application/json', cookie },
      body: '{}',
    }),
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { access_token: string }).access_token;
}

async function person(name: string, scopes: string[]): Promise<Person> {
  const accountId = newId(accountRoute);
  const email = name + '@realm-boards.test';
  await db.admin.query(
    "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','pending',$2)",
    [routeOf(accountId), accountId],
  );
  provisioned.add(accountId);
  await service.internal.provisionPassword({ authorization: accountId, email, password });
  await db.admin.query("UPDATE access.account SET state='active' WHERE route=$1 AND account_id=$2", [
    routeOf(accountId),
    accountId,
  ]);
  return { accountId, bearer: await issue(email, scopes) };
}

async function call(method: string, path: string, options: CallOptions = {}): Promise<CallResult> {
  const headers = new Headers(options.headers);
  if (options.bearer) headers.set('authorization', 'Bearer ' + options.bearer);
  if (options.body !== undefined) headers.set('content-type', 'application/json');
  if (options.key !== undefined) headers.set(IDEMPOTENCY_HEADER, JSON.stringify(options.key));
  const response = await kernel.handle(
    new Request('http://kernel.test' + path, {
      method,
      headers,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    }),
  );
  const text = await response.text();
  return { response, value: text ? (JSON.parse(text) as Record<string, any>) : {} };
}

async function grant(accountId: string, actions: string[]) {
  const body = {
    resource: PLATFORM_RESOURCE,
    subject: { kind: 'account' as const, id: accountId },
    actions,
    valid: '(,)',
  };
  const result = await call('POST', '/v1/grants', {
    bearer: governance.bearer,
    key: crypto.randomUUID(),
    body,
  });
  expect(result.response.status).toBe(201);
}

async function createRealm(visibility: 'public' | 'protected', title: string): Promise<Realm> {
  const result = await call('POST', '/v1/realms', {
    bearer: owner.bearer,
    key: crypto.randomUUID(),
    body: { title, summary: title + ' summary', visibility, contextId: GLOBAL_CONTEXT },
  });
  expect(result.response.status).toBe(201);
  return result.value.realm as Realm;
}

async function grantModerator(realm: Realm) {
  const body = {
    resource: { route: routeOf(realm.realmId)!, id: realm.realmId },
    subject: { kind: 'account' as const, id: moderator.accountId },
    role: 'community.realm.moderator',
    valid: '(,)',
  };
  const result = await call('POST', '/v1/roleGrants', {
    bearer: owner.bearer,
    key: crypto.randomUUID(),
    body,
  });
  expect(result.response.status).toBe(201);
}

async function writeSnapshot() {
  const result = await db.admin.query(`SELECT
    (SELECT count(*)::integer FROM content.publication_policy) AS policies,
    (SELECT count(*)::integer FROM content.thread) AS threads,
    (SELECT count(*)::integer FROM content.post) AS posts,
    (SELECT count(*)::integer FROM access.resource_initialization) AS initialized,
    (SELECT count(*)::integer FROM access.resource_role_grant) AS roles,
    (SELECT count(*)::integer FROM access.resource_grant) AS grants,
    (SELECT count(*)::integer FROM core.receipt) AS receipts,
    (SELECT count(*)::integer FROM core.outbox) AS events,
    (SELECT count(*)::integer FROM editorial.write_basis) AS bases,
    (SELECT coalesce(sum(position), 0)::text FROM core.partition) AS position`);
  return result.rows[0];
}

async function expectHiddenAsMissing(
  path: string,
  missingPath: string,
  token?: string,
  realmId = protectedRealm.realmId,
) {
  const hidden = await call('GET', path, token === undefined ? {} : { bearer: token });
  const missing = await call('GET', missingPath, token === undefined ? {} : { bearer: token });
  expect(hidden.response.status).toBe(404);
  expect(missing.response.status).toBe(404);
  const { request_id: _hiddenRequest, ...hiddenBody } = hidden.value;
  const { request_id: _missingRequest, ...missingBody } = missing.value;
  expect(hiddenBody).toEqual(missingBody);
  expect(JSON.stringify(hidden.value)).not.toContain(realmId);
  expect(hidden.response.headers.get(SESSION_HEADER)).toBeNull();
}

async function settleMembership(workflowId: string) {
  expect(await work.retrieveWorkflow(workflowId).getResult()).toBeUndefined();
}

async function startMembershipWorker() {
  let membership: ReturnType<typeof createRealmMembership>;
  const workerAccess = createAccess({
    actions: actionCatalogue(kernel),
    auth: {
      issuer,
      audience,
      jwksUrl: issuer + '/.well-known/jwks.json',
      fetch: async () => service.handler(new Request(issuer + '/.well-known/jwks.json')),
    },
    realmRoleReader: (client, input) => membership.roleReader(client, input),
  });
  membership = createRealmMembership({
    clock: () => new Date(),
    deadlineNow: () => Date.now(),
    pool: db.pool,
    access: workerAccess,
    referenceKeys: tokens,
    restorer: createInitiatorRestorer({
      pool: db.pool,
      access: workerAccess,
      readOperation: readMembershipInitiator,
      readConsent: async ({ actorAccountId, clientId }) => ({ actorAccountId, clientId, scopes }),
    }),
  });
  const config: WorkerConfig = {
    databaseUrl: db.url,
    executorId: 'realm-boards-test-' + process.pid,
    poolSize: 10,
    receiptKeys,
  };
  worker = await startWorker(config, [createAccountsWorkModule({ realm: membership }), communityWorkModule], {
    AUTH_ISSUER: issuer,
    AUTH_AUDIENCE: audience,
    AUTH_JWKS_URL: issuer + '/.well-known/jwks.json',
    KERNEL_ROUTE_KEY: Buffer.from(routeKey).toString('base64url'),
    KERNEL_SESSION_KEYS: `1:${Buffer.from(tokens.keys.get(1)!).toString('base64url')}`,
  });
}

function relationPlanNodes(value: unknown, relation: string): Record<string, unknown>[] {
  if (typeof value !== 'object' || value === null) return [];
  if (Array.isArray(value)) return value.flatMap((entry) => relationPlanNodes(entry, relation));
  const record = value as Record<string, unknown>;
  const matches = record['Relation Name'] === relation ? [record] : [];
  return matches.concat(...Object.values(record).map((entry) => relationPlanNodes(entry, relation)));
}

function accessGrowthRows(input: {
  route: number;
  accountId: string;
  resourceId: string;
  realmId: string;
  reservationId: string;
  transactionId: string;
}) {
  const { route, accountId, resourceId, realmId, reservationId, transactionId } = input;
  return {
    'access.account': [{ route, account_id: accountId, kind: 'actor', state: 'active', transaction_id: transactionId }],
    'access.membership_inverse': [
      {
        route,
        account_id: accountId,
        kind: 'realm',
        group_id: realmId,
        reservation_id: reservationId,
        transaction_id: transactionId,
      },
    ],
    'access.resource_grant': [
      {
        route,
        resource_id: resourceId,
        subject_id: accountId,
        subject_role: '',
        action: 'board:read',
        valid: '(,)',
        transaction_id: transactionId,
      },
    ],
    'access.resource_role_grant': [
      {
        route,
        resource_id: realmId,
        subject_kind: 'identity',
        subject_id: accountId,
        subject_role: '',
        grant_role: 'community.realm.member',
        valid: '(,)',
        transaction_id: transactionId,
      },
    ],
    'community.realm_member': [
      {
        route,
        realm_id: realmId,
        account_id: accountId,
        role: 'member',
        valid: '(,)',
        reservation_id: reservationId,
        transaction_id: transactionId,
      },
    ],
  };
}

beforeAll(async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  db = await openGrowthDatabase(url);
  work = await createWorkClient(db.url, db.pool);
  authDatabaseName = 'realm_boards_auth_' + process.pid;
  await db.admin.query('CREATE DATABASE ' + authDatabaseName);
  const authUrl = new URL(url);
  authUrl.pathname = '/' + authDatabaseName;
  migrateAuth(authUrl.href);
  authPool = new Pool({ connectionString: authUrl.href });
  const signingKey = {
    ...(await exportJWK((await generateKeyPair('ES256', { extractable: true })).privateKey)),
    kid: 'realm-boards',
    alg: 'ES256',
  };
  service = await createAuthService({
    database: authPool,
    issuer,
    audience,
    secret: 'realm-boards-auth-persistent-secret-32bytes',
    signing: { activeKid: signingKey.kid, privateKeys: [signingKey] },
    trustedAccess: trustedAccessPorts({
      async readAccount(id) {
        const account = await readAccount(db.pool, routeOf(id)!, id);
        return account
          ? {
              accountId: account.accountId,
              kind: account.kind,
              state: account.state,
              authnEpoch: Number(account.minimumAuthnEpoch),
              automated: account.operatorAccountId !== null,
            }
          : null;
      },
      async authorizeProvisioning(reference) {
        if (!provisioned.delete(reference)) throw new Error('No fixture provisioning approval');
        return { accountId: reference };
      },
    }),
  });
  const rateLimit = createWriteRateLimiter({
    secret: 'realm-boards-private-write-rate-secret-32bytes',
    overrides: JSON.stringify({
      anonymous: { write: { maximum: 100000, seconds: 86400 } },
      'new-account': { write: { maximum: 100000, seconds: 86400 } },
    }),
  });
  kernel = createKernel({
    pool: db.pool,
    routeKey,
    tokens,
    receiptKeys,
    access: (config) =>
      createAccess({
        ...config,
        auth: {
          issuer,
          audience,
          jwksUrl: issuer + '/.well-known/jwks.json',
          fetch: async () => service.handler(new Request(issuer + '/.well-known/jwks.json')),
        },
      }),
    writeRate: rateLimit,
    workClient: work,
  });
  scopes = [...actionCatalogue(kernel).keys()].filter((scope) => scope !== 'media:complete');
  await service.internal.registerClient({ clientId: 'realm-boards-client', firstParty: true, scopes });
  governance = await person('boards_governance', scopes);
  owner = await person('boards_owner', scopes);
  moderator = await person('boards_moderator', scopes);
  nonmember = await person('boards_nonmember', scopes);
  await bootstrapGovernance(db.pool, governance.accountId);
  await bootstrapRelease(db.pool, bundledRelease);
  await grant(owner.accountId, ['realm:create']);
  publicRealm = await createRealm('public', 'Public board Realm');
  protectedRealm = await createRealm('protected', 'Protected board Realm');
  await grantModerator(publicRealm);
  await grantModerator(protectedRealm);
}, 60_000);

afterAll(async () => {
  await worker?.stop();
  await work?.close();
  await authPool?.end();
  if (authDatabaseName) await dropTestDatabase(db!.admin, authDatabaseName);
  await db?.close();
});

async function addMember(realmId: string, name: string) {
  if (!worker) await startMembershipWorker();
  const member = await person(name, scopes);
  const added = await call('POST', `/v1/realms/${realmId}/members`, {
    bearer: owner.bearer,
    key: crypto.randomUUID(),
    body: { accountId: member.accountId },
  });
  expect(added.response.status).toBe(202);
  await settleMembership(added.value.workflowId);
  return member;
}

function discussions(id: string) {
  return `/v1/publication-places/${id}/threads?kind=discussion`;
}

// Slow-mode disclosure reads the selected policy and its current community presentation twice.
function policyRead(id: string) {
  return `/v1/publication-places/${id}/slow-mode?kind=discussion`;
}

test.serial('public Realm discussions admit a moderator and reject suspended writes without effects', async () => {
  const body = {
    title: 'Public Realm discussion',
    body: fromPlainText('A public discussion.'),
    licence: 'MIT',
    placeId: publicRealm.realmId,
    visibility: 'published',
  };
  const created = await call('POST', '/v1/threads', { bearer: moderator.bearer, key: crypto.randomUUID(), body });
  expect(created.response.status).toBe(201);
  const listed = await call('GET', discussions(publicRealm.realmId));
  expect(listed.response.status).toBe(200);
  expect(listed.value.threads).toContainEqual(expect.objectContaining({ id: created.value.thread.id }));
  expect(listed.value.next).toBeNull();

  const suspended = await person('realm_boards_suspended', scopes);
  const suspension = await call('POST', `/v1/accounts/${suspended.accountId}:suspend`, {
    bearer: governance.bearer,
    key: crypto.randomUUID(),
    body: { reason: 'Suspended discussion creator' },
  });
  expect(suspension.response.status).toBe(200);
  const before = await writeSnapshot();
  const refused = await call('POST', '/v1/threads', { bearer: suspended.bearer, key: crypto.randomUUID(), body });
  expect(refused.response.status).toBe(401);
  expect(await writeSnapshot()).toEqual(before);
});

for (const visibility of ['public', 'protected'] as const) {
  test.serial(
    `${visibility} Realm policy point read stays bounded as policies, members and grants grow`,
    async () => {
      const { realmId } = await createRealm(visibility, `${visibility} point-read Realm`);
      const route = routeOf(realmId)!;
      const policy = await readPublicationPolicy(
        db.pool,
        { placeId: realmId, kind: 'discussion' },
        Date.now() + 10_000,
      );
      if (!policy) throw new Error('Missing discussion policy');
      const member = visibility === 'protected' ? await addMember(realmId, 'policy_member') : undefined;
      const read = () => call('GET', policyRead(realmId), member ? { bearer: member.bearer } : {});
      const expected = await read();
      expect(expected.response.status).toBe(200);
      const others = unrelatedRealms(route);
      const neighbours = pointReadPopulation(realmId, policy);
      const report = await checkGrowth(db, {
        name: `${visibility} Realm policy point read`,
        scales: [256, 1024, 4096],
        bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
        async grow(database, scale, previous) {
          await seed(database, others, { from: previous, to: scale });
          await seed(database, neighbours, { from: previous, to: scale });
          if (member)
            await expectHiddenAsMissing(policyRead(realmId), policyRead(newId(route)), nonmember.bearer, realmId);
        },
        async operation() {
          const result = await read();
          expect(result.response.status).toBe(200);
          expect(result.value).toEqual(expected.value);
        },
      });
      expect(report.samples.map(({ scale }) => scale)).toEqual([256, 1024, 4096]);
      for (const { cost } of report.samples)
        for (const name of growingRelations) expect(cost.relations[name]?.sequentialScans ?? 0).toBe(0);
    },
    300_000,
  );
}

test.serial('a settled protected Realm member reads its policy, threads and posts', async () => {
  const protectedMember = await addMember(protectedRealm.realmId, 'boards_protected_member');

  const membership = await db.admin.query(
    `SELECT 1 FROM community.realm_member
     WHERE route=$1 AND realm_id=$2 AND account_id=$3 AND valid @> clock_timestamp()`,
    [routeOf(protectedRealm.realmId), protectedRealm.realmId, protectedMember.accountId],
  );
  expect(membership.rowCount).toBe(1);
  const memberGrant = await db.admin.query(
    `SELECT 1 FROM access.resource_role_grant
     WHERE route=$1 AND resource_id=$2 AND grant_role='community.realm.member' AND upper_inf(valid)`,
    [routeOf(protectedRealm.realmId), protectedRealm.realmId],
  );
  expect(memberGrant.rowCount).toBe(1);

  const threadCreated = await call('POST', '/v1/threads', {
    bearer: protectedMember.bearer,
    key: crypto.randomUUID(),
    body: {
      title: 'A thread in the protected Realm',
      body: fromPlainText('The member can read this thread.'),
      licence: 'MIT',
      subjectIds: [],
      placeId: protectedRealm.realmId,
      visibility: 'published',
    },
  });
  expect(threadCreated.response.status).toBe(201);
  const threadId = threadCreated.value.thread.id as string;
  const postCreated = await call('POST', `/v1/threads/${threadId}/posts`, {
    bearer: protectedMember.bearer,
    key: crypto.randomUUID(),
    body: { body: fromPlainText('The member can read this post.'), licence: 'MIT', subjectIds: [] },
  });
  expect(postCreated.response.status).toBe(201);
  const postId = postCreated.value.post.id as string;

  const missingRealm = newId(routeOf(protectedRealm.realmId)!);
  const protectedPaths = [
    [`/v1/realms/${protectedRealm.realmId}/home`, `/v1/realms/${missingRealm}/home`],
    [discussions(protectedRealm.realmId), discussions(missingRealm)],
    [policyRead(protectedRealm.realmId), policyRead(missingRealm)],
    [`/v1/threads/${threadId}`, `/v1/threads/${newId(routeOf(threadId)!)}`],
    [`/v1/posts/${postId}`, `/v1/posts/${newId(routeOf(postId)!)}`],
  ] as const;
  const capturedThreadRead = await captureWithFoldedCost(db, () =>
    call('GET', `/v1/threads/${threadId}`, { bearer: protectedMember.bearer }),
  );
  expect(capturedThreadRead.value.response.status).toBe(200);
  expect(
    capturedThreadRead.capture.statements.filter((statement) => statement.includes('community.realm_member')),
  ).toHaveLength(1);
  for (const [path] of protectedPaths) {
    const readable = await call('GET', path, { bearer: protectedMember.bearer });
    expect(readable.response.status).toBe(200);
  }

  for (const [path, missingPath] of protectedPaths) {
    await expectHiddenAsMissing(path, missingPath);
    await expectHiddenAsMissing(path, missingPath, nonmember.bearer);
  }

  const readPopulation = unrelatedRealms(routeOf(threadId)!, 'thread');
  // Grow unrelated policies, members, grants and threads on the protected thread's partition at 500 × scale.
  const report = await checkGrowth(db, {
    name: 'Protected Realm member thread read',
    rule: 'series',
    captureMode: 'cost-folded',
    // Content/Access Cost: 32 exact content, account/inverse and Realm/head
    // descents, plus 32 temporal role-grant descents for the fixed member and
    // active-accounts keys across preparation and final permission checks.
    indexProbes: 32 + 32,
    scales: [8, 32, 128],
    repetitions: 3,
    bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
    async grow(database, scale, previous) {
      await seed({ pool: database.pool, admin: database.admin }, readPopulation, {
        from: 500 * previous,
        to: 500 * scale,
      });
    },
    async operation() {
      const result = await call('GET', `/v1/threads/${threadId}`, { bearer: protectedMember.bearer });
      expect(result.response.status).toBe(200);
      return result;
    },
  });
  expect(report.samples.map(({ scale }) => scale)).toEqual([8, 32, 128]);
  for (const { cost } of report.samples) {
    expect(cost.statements).toBeLessThanOrEqual(4096);
    for (const [name, relation] of Object.entries(cost.relations ?? {}))
      if (growingRelations.has(name)) expect(relation.sequentialScans).toBe(0);
  }
  console.info(JSON.stringify(report));

  const left = await call('DELETE', `/v1/realms/${protectedRealm.realmId}/membership`, {
    bearer: protectedMember.bearer,
  });
  expect(left.response.status).toBe(202);
  await settleMembership(left.value.workflowId as string);
  for (const [path, missingPath] of protectedPaths) {
    await expectHiddenAsMissing(path, missingPath, protectedMember.bearer);
  }

  const rejoined = await call('POST', `/v1/realms/${protectedRealm.realmId}/members`, {
    bearer: owner.bearer,
    key: crypto.randomUUID(),
    body: { accountId: protectedMember.accountId },
  });
  expect(rejoined.response.status).toBe(202);
  await settleMembership(rejoined.value.workflowId as string);
  for (const [path] of protectedPaths) {
    expect((await call('GET', path, { bearer: protectedMember.bearer })).response.status).toBe(200);
  }

  const banned = await call('PUT', `/v1/realms/${protectedRealm.realmId}/bans/${protectedMember.accountId}`, {
    bearer: moderator.bearer,
    key: crypto.randomUUID(),
    body: { reason: 'Protected reads close before membership cleanup' },
  });
  expect(banned.response.status).toBe(200);
  expect(banned.value.ban.workflowId).toEqual(expect.any(String));
  // The ban is authoritative before its queued membership removal is awaited.
  for (const [path, missingPath] of protectedPaths) {
    await expectHiddenAsMissing(path, missingPath, protectedMember.bearer);
  }
  await settleMembership(banned.value.ban.workflowId as string);
  for (const [path, missingPath] of protectedPaths) {
    await expectHiddenAsMissing(path, missingPath, protectedMember.bearer);
  }
});

test.serial('Realm policy and discussion reads authorize with no planner method settings', async () => {
  const member = await addMember(protectedRealm.realmId, 'boards_planner_member');
  const threadCreated = await call('POST', '/v1/threads', {
    bearer: member.bearer,
    key: crypto.randomUUID(),
    body: {
      title: 'A thread for planner-free board reads',
      body: fromPlainText('A protected Realm member can read this thread.'),
      licence: 'MIT',
      subjectIds: [],
      placeId: protectedRealm.realmId,
      visibility: 'published',
    },
  });
  expect(threadCreated.response.status).toBe(201);

  const route = routeOf(protectedRealm.realmId)!;
  const rowCount = 500 * 8;
  const accountIds = Array.from({ length: rowCount }, () => newId(route));
  const grants = accountIds.map((subjectId) => {
    const resourceId = newId(route);
    return { resource_id: resourceId, subject_id: subjectId, transaction_id: newId(route) };
  });
  const memberships = accountIds.map((accountId) => ({
    account_id: accountId,
    reservation_id: newId(route),
    transaction_id: newId(route),
  }));
  const inverseMemberships = memberships.map(({ account_id, reservation_id, transaction_id }) => ({
    account_id,
    group_id: protectedRealm.realmId,
    reservation_id,
    transaction_id,
  }));
  const roleGrants = accountIds.map((subject_id) => ({
    resource_id: protectedRealm.realmId,
    subject_id,
    transaction_id: newId(route),
  }));
  await db.admin.query(
    `INSERT INTO access.account(route, account_id, kind, state, transaction_id)
     SELECT $1, account_id, 'actor', 'active', account_id
     FROM jsonb_to_recordset($2::jsonb) AS rows(account_id uuid)`,
    [route, JSON.stringify(accountIds.map((account_id) => ({ account_id })))],
  );
  await db.admin.query(
    `INSERT INTO access.resource_grant(route, resource_id, subject_id, subject_role, action, valid, transaction_id)
     SELECT $1, resource_id, subject_id, '', 'board:read', '(,)'::tstzrange, transaction_id
     FROM jsonb_to_recordset($2::jsonb) AS rows(resource_id uuid, subject_id uuid, transaction_id uuid)`,
    [route, JSON.stringify(grants)],
  );
  await db.admin.query(
    `INSERT INTO access.resource_role_grant(route, resource_id, subject_kind, subject_id, subject_role, grant_role, valid, transaction_id)
     SELECT $1, resource_id, 'identity', subject_id, '', 'community.realm.member', '(,)'::tstzrange, transaction_id
     FROM jsonb_to_recordset($2::jsonb) AS rows(resource_id uuid, subject_id uuid, transaction_id uuid)`,
    [route, JSON.stringify(roleGrants)],
  );
  await db.admin.query(
    `INSERT INTO access.membership_inverse(route, account_id, kind, group_id, reservation_id, transaction_id)
     SELECT $1, account_id, 'realm', group_id, reservation_id, transaction_id
     FROM jsonb_to_recordset($2::jsonb) AS rows(account_id uuid, group_id uuid, reservation_id uuid, transaction_id uuid)`,
    [route, JSON.stringify(inverseMemberships)],
  );
  await db.admin.query(
    `INSERT INTO community.realm_member(route, realm_id, account_id, role, valid, reservation_id, transaction_id)
     SELECT $1, $2, account_id, 'member', '(,)'::tstzrange, reservation_id, transaction_id
     FROM jsonb_to_recordset($3::jsonb) AS rows(account_id uuid, reservation_id uuid, transaction_id uuid)`,
    [route, protectedRealm.realmId, JSON.stringify(memberships)],
  );
  await db.admin.query(
    'ANALYZE access.account, access.membership_inverse, access.resource_grant, access.resource_role_grant, community.realm_member',
  );

  // Retain raw plans only for the point read whose index names are asserted.
  // The page journeys retain all nested native costs without keeping full plan documents.
  const policy = await capture(db, () => call('GET', policyRead(protectedRealm.realmId), { bearer: member.bearer }));
  expect(policy.value.response.status).toBe(200);
  expect(policy.capture.statements.join('\n')).not.toMatch(/\b(SET|set_config)\b[^;]*\benable_/is);
  const grantScans = relationPlanNodes(policy.capture.plans, 'resource_grant');
  expect(grantScans.length).toBeGreaterThan(0);
  expect(grantScans.map((node) => node['Index Name'])).toContain('resource_grant_pkey');

  const home = await captureWithFoldedCost(db, () =>
    call('GET', `/v1/realms/${protectedRealm.realmId}/home`, { bearer: member.bearer }),
  );
  expect(home.value.response.status).toBe(200);
  expect(home.value.value.realm.realmId).toBe(protectedRealm.realmId);
  expect(home.capture.statements.join('\n')).not.toMatch(/\b(SET|set_config)\b[^;]*\benable_/is);

  const listing = await captureWithFoldedCost(db, () =>
    call('GET', discussions(protectedRealm.realmId), { bearer: member.bearer }),
  );
  expect(listing.value.response.status).toBe(200);
  expect(listing.value.value.threads.map((thread: { id: string }) => thread.id)).toContain(
    threadCreated.value.thread.id,
  );
  expect(listing.capture.statements.join('\n')).not.toMatch(/\b(SET|set_config)\b[^;]*\benable_/is);
});

function discussionRows(input: {
  route: number;
  threadRoute: number;
  threadId: string;
  boardId: string;
  realmId: string;
  transactionId: string;
  author: string;
  createdAt: string;
  position: number;
}) {
  const { route, threadRoute, threadId, boardId, realmId, transactionId, author, createdAt, position } = input;
  const postId = newId(threadRoute);
  const revisionId = newId(threadRoute);
  return {
    'content.thread': [
      {
        route: threadRoute,
        thread_id: threadId,
        author_account_id: author,
        board_id: boardId,
        publication_place_id: realmId,
        title: 'Unrelated Realm listing thread',
        visibility: 'published',
        security_revision: 1,
        recorded_transaction_id: transactionId,
        created_at: new Date(createdAt),
        published_at: new Date(createdAt),
        first_post_id: postId,
        availability: 'available',
      },
    ],
    'content.post': [
      {
        route: threadRoute,
        thread_id: threadId,
        post_id: postId,
        reply_to_post_id: null,
        author_account_id: author,
        head_revision_id: revisionId,
        visibility: 'published',
        security_revision: 1,
        recorded_transaction_id: transactionId,
        created_at: new Date(createdAt),
        availability: 'available',
      },
    ],
    'content.revision': [
      {
        route: threadRoute,
        thread_id: threadId,
        post_id: postId,
        revision_id: revisionId,
        body: growthBody,
        body_sha256: growthBodySha256,
        search_text: 'Fixed protected Realm read growth body',
        licence: 'MIT',
        subject_ids: [],
        board_id: boardId,
        availability: 'available',
        recorded_transaction_id: transactionId,
        recorded_at: new Date(createdAt),
        media_ids: [],
      },
    ],
    'content.publication_policy_thread': [
      {
        route,
        board_id: boardId,
        thread_id: threadId,
        created_at: new Date(createdAt),
        published_at: new Date(createdAt),
        last_activity_at: new Date(createdAt),
        score: 0,
        active_rank: 0,
        hot_rank: 0,
        rank_refreshed_at: new Date(createdAt),
        source_epoch: 1,
        source_position: position,
        source_revision_id: revisionId,
      },
    ],
  };
}

function unrelatedRealms(anchorRoute: number, target: 'thread' | 'realm' = 'realm'): Population {
  const createdAt = '2026-10-25T00:00:00.000Z';
  return {
    name: `other-realms-${crypto.randomUUID()}`,
    hotPartition: partitionOf(anchorRoute),
    hotShare: 1,
    rows({ ordinal, route: threadRoute }) {
      const route = target === 'thread' ? threadRoute : anchorRoute;
      const realmId = newId(route);
      const realmRevisionId = newId(route);
      const boardId = newId(route);
      const accountId = newId(route);
      const reservationId = newId(route);
      const transactionId = newId(route);
      const threadId = newId(threadRoute);
      return {
        ...accessGrowthRows({
          route,
          accountId,
          resourceId: boardId,
          realmId,
          reservationId,
          transactionId,
        }),

        'community.realm': [
          {
            route,
            realm_id: realmId,
            state: 'active',
            visibility: 'public',
            context_id: GLOBAL_CONTEXT,
            head_revision_id: realmRevisionId,
            created_at: createdAt,
            creator: owner.accountId,
          },
        ],
        'community.realm_revision': [
          {
            route,
            realm_id: realmId,
            revision_id: realmRevisionId,
            predecessor: null,
            title: 'Unrelated board Realm',
            summary: '',
            visibility: 'public',
            context_id: GLOBAL_CONTEXT,
            created_at: createdAt,
            author: owner.accountId,
          },
        ],
        'content.publication_policy': [
          {
            route,
            board_id: boardId,
            realm_id: realmId,
            title: 'Unrelated discussion policy',
            visibility: 'published',
            security_revision: 1,
            recorded_transaction_id: transactionId,
            created_at: new Date(createdAt),
          },
        ],
        ...discussionRows({
          route,
          threadRoute,
          threadId,
          boardId,
          realmId,
          transactionId,
          createdAt,
          author: target === 'thread' ? owner.accountId : accountId,
          position: ordinal + 1,
        }),
      };
    },
  };
}

test.serial(
  'Realm discussion listing stays bounded as other Realms add policies',
  async () => {
    const population = unrelatedRealms(routeOf(publicRealm.realmId)!);
    // Grow unrelated policies, members, grants and threads at 500 × scale while keeping this page fixed.
    const report = await checkGrowth(db, {
      name: 'Realm discussion listing',
      captureMode: 'cost-folded',
      scales: [8, 32, 128],
      repetitions: 3,
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
      async grow(database, scale, previous) {
        await seed({ pool: database.pool, admin: database.admin }, population, {
          from: 500 * previous,
          to: 500 * scale,
        });
      },
      async operation() {
        const result = await call('GET', discussions(publicRealm.realmId) + '&limit=1');
        expect(result.response.status).toBe(200);
        expect(result.value.threads).toHaveLength(1);
      },
    });
    expect(report.samples.map(({ scale }) => scale)).toEqual([8, 32, 128]);
    for (const { cost } of report.samples)
      for (const [name, relation] of Object.entries(cost.relations ?? {}))
        if (growingRelations.has(name)) expect(relation.sequentialScans).toBe(0);
    console.info(JSON.stringify(report));
  },
  300_000,
);

function pointReadPopulation(realmId: string, boardId: string): Population {
  const createdAt = '2020-01-01T00:00:00.000Z';
  const realmRoute = routeOf(realmId);
  const boardRoute = routeOf(boardId);
  if (realmRoute === null || boardRoute !== realmRoute) throw new Error('Measured Realm and board are not colocated');
  return {
    name: `realm-board-point-read-${crypto.randomUUID()}`,
    hotPartition: partitionOf(boardRoute),
    hotShare: 1,
    rows({ route, ordinal }) {
      const transactionId = crypto.randomUUID();
      const accountId = newId(route);
      const reservationId = newId(realmRoute);
      const terminal = newId(route);
      const thread = newId(realmRoute);
      const membership = {
        route: realmRoute,
        realm_id: realmId,
        account_id: accountId,
        role: 'member',
        valid: '[2020-01-01 00:00:00+00,)',
        reservation_id: reservationId,
        transaction_id: transactionId,
      };
      return {
        'access.account': [
          { route, account_id: accountId, kind: 'actor', state: 'active', transaction_id: transactionId },
          { route, account_id: terminal, kind: 'actor', state: 'active', transaction_id: transactionId },
        ],
        'community.realm_member': [membership],
        'community.realm_member_terminal': [
          {
            route: realmRoute,
            realm_id: realmId,
            account_id: terminal,
            reservation_id: newId(realmRoute),
            transaction_id: transactionId,
            at: createdAt,
          },
        ],
        'community.realm_ban': [
          {
            route: realmRoute,
            realm_id: realmId,
            account_id: terminal,
            valid: '(,)',
            reason: 'Unrelated ban',
            actor: accountId,
            transaction_id: transactionId,
          },
        ],
        'access.resource_denial': [
          {
            route: realmRoute,
            resource_id: realmId,
            subject_id: terminal,
            subject_role: '',
            action: 'realm:join',
            reason: 'realm_ban',
            valid: '(,)',
            transaction_id: transactionId,
          },
        ],
        'content.reaction_total': [
          {
            route: realmRoute,
            target_id: thread,
            kind: 'upvote',
            count: 1,
            source_epoch: 1,
            source_position: ordinal + 1,
          },
        ],
        'access.membership_inverse': [
          {
            route,
            account_id: accountId,
            kind: 'realm',
            group_id: realmId,
            reservation_id: reservationId,
            transaction_id: transactionId,
          },
        ],
        'access.resource_grant': [
          {
            route: realmRoute,
            resource_id: realmId,
            subject_id: accountId,
            subject_role: '',
            action: 'realm:read',
            valid: '[2020-01-01 00:00:00+00,)',
            transaction_id: transactionId,
          },
        ],
        ...discussionRows({
          route: realmRoute,
          threadRoute: realmRoute,
          threadId: thread,
          boardId,
          realmId,
          transactionId,
          author: accountId,
          createdAt,
          position: ordinal + 3,
        }),
      };
    },
  };
}
