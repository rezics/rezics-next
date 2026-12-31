import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { bootstrapGovernance } from '../../src/access/bootstrap-governance.ts';
import { createAccess } from '../../src/access/index.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { syncSubjectListing } from '../../src/library/listing.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { ensureAccountAgent } from '../../src/semantic/account-agents.ts';
import fullSubjectRead from '../../src/semantic/read-subject.sql';
import { capture, openGrowthDatabase, seed, type GrowthDatabase } from '../support/growth.ts';

let db: GrowthDatabase;
let app: ReturnType<typeof createKernel>;
const accounts = { owner: newId(0x2250), other: newId(0x2250) };
type Persona = keyof typeof accounts | 'anonymous';
const credentials = new Map<Persona, string>();
const routeKey = new Uint8Array(32).fill(95);
const scopes = [
  'collection:create',
  'collection:read',
  'collection:update',
  'collection:delete',
  'library_entry:read',
  'library_entry:list',
  'library_entry:update',
  'library_entry:delete',
  'copy:create',
  'copy:read',
  'copy:list',
  'follow:create',
  'follow:read',
  'follow:list',
  'progress_session:create',
  'progress_session:read',
  'progress_session:list',
  'published_log:create',
  'published_log:read',
  'subject:read',
  'subject:create',
  'realm:create',
  'realm:manage',
  'realm:read',
  'exposure:open',
];
function request(
  method: string,
  path: string,
  body?: unknown,
  as: Persona = 'owner',
  extraHeaders: Record<string, string> = {},
) {
  return app.handle(
    new Request(`https://kernel.test${path}`, {
      method,
      headers: {
        ...(as === 'anonymous' ? {} : { authorization: `Bearer ${credentials.get(as)!}` }),
        ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(randomUUID()) }),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...extraHeaders,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}
async function json(response: Response, status = 200) {
  expect(response.status, await response.clone().text()).toBe(status);
  return response.json();
}
const viewPath = (path: string, view: string) => `${path}${path.includes('?') ? '&' : '?'}view=${view}`;
async function subject(label = 'Embedded book', language = 'en') {
  const created = await json(
    await request('POST', '/v1/subjects', { type: 'schema:Book', labels: { [language]: label } }),
    201,
  );
  return created.subject.id as string;
}
async function fixture() {
  const subjectId = await subject();
  const versionSubjectId = await subject('Embedded version');
  const collection = (
    await json(await request('POST', '/v1/collections', { title: 'Books', visibility: 'public' }), 201)
  ).collection;
  const member = (
    await json(
      await request('POST', `/v1/collections/${collection.id}/members`, {
        target: { family: 'subject', id: subjectId },
      }),
      201,
    )
  ).member;
  const entry = (await json(await request('PUT', `/v1/libraryEntries/${subjectId}`, { state: 'planned' }), 201))
    .libraryEntry;
  const copy = (await json(await request('POST', '/v1/copies', { subjectId, status: 'owned' }), 201)).copy;
  const session = (
    await json(
      await request('POST', '/v1/progressSessions', {
        subjectId,
        versionSubjectId,
        mode: 'scalar_amount',
        unit: 'page',
      }),
      201,
    )
  ).progressSession;
  const log = (await json(await request('POST', '/v1/publishedLogs', { sessionId: session.id }), 201)).publishedLog;
  await json(await request('PUT', `/v1/follows/${subjectId}`));
  await json(await request('PUT', `/v1/follows/${collection.id}`));
  await syncSubjectListing({ pool: db.pool }, { subjectId, collectionId: collection.id });
  return { subjectId, versionSubjectId, collection, member, entry, copy, session, log };
}
const account = { id: accounts.owner, handle: 'full-owner', displayName: 'Full Owner' };
const summary = (id: string, label = 'Embedded book') => ({
  id,
  type: 'schema:Book',
  types: ['schema:Book', ...bundledRelease.types['schema:Book']!.bases],
  label: { value: label, language: 'en' },
  creativeWork: true,
  cover: null,
});

beforeAll(async () => {
  db = await openGrowthDatabase();
  await bootstrapRelease(db.pool, bundledRelease);
  const signing = await generateKeyPair('ES256', { extractable: true });
  const jwk = { ...(await exportJWK(signing.publicKey)), kid: 'full', alg: 'ES256' };
  app = createKernel({
    pool: db.pool,
    routeKey,
    tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(96)]]) },
    writeRate: {
      async spend() {
        return { allowed: true as const };
      },
    },
    access: (config) =>
      createAccess({
        ...config,
        auth: {
          issuer: 'https://auth.full.test',
          audience: 'https://api.rezics.test',
          jwksUrl: 'https://auth.full.test/jwks',
          fetch: async () => Response.json({ keys: [jwk] }),
        },
      }),
  });
  for (const [persona, id] of Object.entries(accounts)) {
    await db.admin.query(
      `INSERT INTO access.account
      (route, account_id, kind, state, transaction_id, authn_fenced, minimum_authn_epoch, membership_inverse_complete, handle, display_name)
      VALUES ($1,$2,'actor','active',$2,false,1,true,$3,$4)`,
      [routeOf(id), id, `full-${persona}`, persona === 'owner' ? 'Full Owner' : 'Full Other'],
    );
    const handle = 'full-' + persona;
    await db.admin.query(
      "INSERT INTO access.handle_claim(route,normalized_handle,account_id,state,transaction_id) VALUES ($1,$2,$3,'active',$3)",
      [createHash('sha256').update(handle).digest().readUInt16BE(0), handle, id],
    );
    credentials.set(
      persona as Persona,
      await new SignJWT({
        client_id: 'full-views',
        scope: scopes.join(' '),
        authn_epoch: 1,
        auth_time: Math.floor(Date.now() / 1000),
        amr: ['pwd'],
      })
        .setProtectedHeader({ alg: 'ES256', kid: 'full', typ: 'at+jwt' })
        .setIssuer('https://auth.full.test')
        .setAudience('https://api.rezics.test')
        .setSubject(id)
        .setIssuedAt()
        .setExpirationTime('5m')
        .sign(signing.privateKey),
    );
  }
  await bootstrapGovernance(db.pool, accounts.owner);
  await db.admin.query(
    `INSERT INTO access.resource_grant(route, resource_id, subject_id, action, valid, transaction_id)
    VALUES (0,$1,$2,'realm:create','(,)'::tstzrange,$3)`,
    [GLOBAL_CONTEXT, accounts.owner, randomUUID()],
  );
  for (const group of ['collections', 'personal_library', 'reading_progress'])
    await json(await request('POST', `/v1/platform/exposure/${group}:open`));
});
afterAll(async () => {
  await db?.close();
});

test('FULL embeds every library view and page and BASIC is byte for byte unchanged', async () => {
  const f = await fixture();
  const checks = [
    [`/v1/collections/${f.collection.id}`, 'collection', { curator: account }],
    [`/v1/collections?curatorAccountId=${accounts.owner}`, 'collections', { curator: account }],
    [`/v1/collections/${f.collection.id}/members`, 'members', { subject: summary(f.subjectId) }],
    [`/v1/subjects/${f.subjectId}/collections`, 'collections', { curator: account }],
    [`/v1/libraryEntries/${f.subjectId}`, 'libraryEntry', { subject: summary(f.subjectId) }],
    ['/v1/libraryEntries', 'libraryEntries', { subject: summary(f.subjectId) }],
    [`/v1/copies/${f.copy.id}`, 'copy', { subject: summary(f.subjectId) }],
    ['/v1/copies', 'copies', { subject: summary(f.subjectId) }],
    [
      `/v1/progressSessions/${f.session.id}`,
      'progressSession',
      { subject: summary(f.subjectId), versionSubject: summary(f.versionSubjectId, 'Embedded version') },
    ],
    [
      `/v1/progressSessions?subjectId=${f.subjectId}`,
      'progressSessions',
      { subject: summary(f.subjectId), versionSubject: summary(f.versionSubjectId, 'Embedded version') },
    ],
    [`/v1/publishedLogs/${f.log.id}`, 'publishedLog', { subject: summary(f.subjectId), account }],
    [`/v1/publishedLogs?accountId=${accounts.owner}`, 'publishedLogs', { subject: summary(f.subjectId), account }],
    [`/v1/follows/${f.subjectId}`, 'follow', { target: summary(f.subjectId) }],
    ['/v1/follows', 'follows', { target: summary(f.subjectId) }],
    [
      `/v1/follows/${f.collection.id}`,
      'follow',
      { target: { id: f.collection.id, type: 'collection', label: 'Books' } },
    ],
    [`/v1/progressSessions/${f.session.id}/completedUnits`, 'completedUnits', null],
    [`/v1/progressSessions/${f.session.id}/changes`, 'changes', null],
  ] as const;
  for (const [path, field, embedded] of checks) {
    const basic = await request('GET', path);
    expect(basic.status).toBe(200);
    const text = await basic.text();
    expect(await (await request('GET', viewPath(path, 'BASIC'))).text()).toBe(text);
    const full = await json(await request('GET', viewPath(path, 'FULL')));
    if (embedded) {
      const values = Array.isArray(full[field]) ? full[field] : [full[field]];
      expect(values).toContainEqual(expect.objectContaining(embedded));
      const strip = (value: Record<string, unknown>) =>
        Object.fromEntries(
          Object.entries(value).filter(
            ([key]) => !['subject', 'versionSubject', 'target', 'curator', 'account'].includes(key),
          ),
        );
      expect({ ...full, [field]: Array.isArray(full[field]) ? full[field].map(strip) : strip(full[field]) }).toEqual(
        JSON.parse(text),
      );
    } else expect(full).toEqual(JSON.parse(text));
    expect((await request('GET', viewPath(path, 'INVALID'))).status).toBe(400);
  }
  expect(JSON.parse(await (await request('GET', `/v1/libraryEntries/${f.subjectId}`)).text())).toEqual({
    libraryEntry: f.entry,
  });
  for (const as of ['owner', 'other', 'anonymous'] as const) {
    for (const [path, field] of checks.filter(
      ([path]) =>
        path.startsWith('/v1/collections') || path.includes('/collections') || path.startsWith('/v1/publishedLogs'),
    )) {
      const full = await json(await request('GET', viewPath(path, 'FULL'), undefined, as));
      expect(full[field]).toBeDefined();
    }
  }
  for (const as of ['other', 'anonymous'] as const) {
    for (const path of [
      `/v1/libraryEntries/${f.subjectId}`,
      `/v1/copies/${f.copy.id}`,
      `/v1/progressSessions/${f.session.id}`,
      `/v1/follows/${f.subjectId}`,
    ])
      expect([401, 404]).toContain((await request('GET', viewPath(path, 'FULL'), undefined, as)).status);
  }
});

test('FULL never discloses a subject denied after insertion or a private follow target', async () => {
  const f = await fixture();
  await db.admin.query(
    `INSERT INTO access.resource_denial
    (route, resource_id, subject_id, subject_role, action, reason, valid, transaction_id)
    VALUES ($1,$2,$3,'','subject:read','resource','(,)'::tstzrange,$4)`,
    [routeOf(f.subjectId), f.subjectId, accounts.owner, randomUUID()],
  );
  const checks = [
    [`/v1/libraryEntries/${f.subjectId}`, 'libraryEntry'],
    [`/v1/copies/${f.copy.id}`, 'copy'],
    [`/v1/progressSessions/${f.session.id}`, 'progressSession'],
    [`/v1/publishedLogs/${f.log.id}`, 'publishedLog'],
    ['/v1/libraryEntries', 'libraryEntries'],
    ['/v1/copies', 'copies'],
    [`/v1/progressSessions?subjectId=${f.subjectId}`, 'progressSessions'],
    [`/v1/publishedLogs?accountId=${accounts.owner}`, 'publishedLogs'],
  ];
  for (const [path, field] of checks) {
    const full = await json(await request('GET', viewPath(path!, 'FULL')));
    const value = Array.isArray(full[field!])
      ? full[field!].find((row: { subjectId: string }) => row.subjectId === f.subjectId)
      : full[field!];
    expect(value.subject).toBeNull();
    expect(JSON.stringify(value)).not.toContain('Embedded book');
  }
  expect((await json(await request('GET', viewPath(`/v1/follows/${f.subjectId}`, 'FULL')))).follow.target).toBeNull();
  await db.admin.query(
    "UPDATE semantic.subject SET visibility='hidden', security_revision=security_revision+1 WHERE route=$1 AND subject_id=$2",
    [routeOf(f.subjectId), f.subjectId],
  );
  for (const as of ['other', 'anonymous'] as const) {
    const hidden = await json(await request('GET', viewPath(`/v1/publishedLogs/${f.log.id}`, 'FULL'), undefined, as));
    expect(hidden.publishedLog.subject).toBeNull();
    expect(JSON.stringify(hidden)).not.toContain('Embedded book');
  }

  expect(
    (await json(await request('GET', viewPath(`/v1/collections/${f.collection.id}/members`, 'FULL')))).members,
  ).toEqual([]);
  await json(await request('PUT', `/v1/follows/${f.collection.id}`, undefined, 'other'));
  await json(
    await request('PATCH', `/v1/collections/${f.collection.id}`, {
      revision: f.collection.revision,
      visibility: 'private',
    }),
  );
  expect(
    (await json(await request('GET', viewPath(`/v1/follows/${f.collection.id}`, 'FULL'), undefined, 'other'))).follow
      .target,
  ).toBeNull();
});

test('deleted and pending curators and log accounts embed null through public account reads', async () => {
  const f = await fixture();
  for (const state of ['deleted', 'pending']) {
    await db.admin.query('UPDATE access.account SET state=$1 WHERE account_id=$2', [state, accounts.owner]);
    try {
      expect(
        (
          await json(
            await request('GET', viewPath(`/v1/collections/${f.collection.id}`, 'FULL'), undefined, 'anonymous'),
          )
        ).collection.curator,
      ).toBeNull();
      expect(
        (await json(await request('GET', viewPath(`/v1/publishedLogs/${f.log.id}`, 'FULL'), undefined, 'anonymous')))
          .publishedLog.account,
      ).toBeNull();
    } finally {
      await db.admin.query("UPDATE access.account SET state='active' WHERE account_id=$1", [accounts.owner]);
    }
  }
});

test('a hundred repeated member subjects reuse the page authorization read once', async () => {
  const f = await fixture();
  for (let i = 1; i < 100; i++)
    await json(
      await request('POST', `/v1/collections/${f.collection.id}/members`, {
        target: { family: 'subject', id: f.subjectId },
      }),
      201,
    );
  const path = `/v1/collections/${f.collection.id}/members?limit=100`;
  const basic = await capture(db, () => request('GET', path));
  const full = await capture(db, () => request('GET', viewPath(path, 'FULL')));
  const body = await json(full.value);
  expect(body.members).toHaveLength(100);
  expect(
    body.members.every(
      (row: { subject: unknown }) => JSON.stringify(row.subject) === JSON.stringify(summary(f.subjectId)),
    ),
  ).toBe(true);
  expect(full.capture.statements.filter((sql) => sql.includes('FROM semantic.subject AS s'))).toHaveLength(1);
  expect(full.capture.statements.length).toBeLessThanOrEqual(basic.capture.statements.length + 4);
});

test('FULL pages of twenty have constant SQL at three unrelated scales and bounded distinct reads', async () => {
  const f = await fixture();
  for (let i = 1; i < 20; i++) {
    const id = await subject(`Page book ${i}`);
    await json(
      await request('POST', `/v1/collections/${f.collection.id}/members`, { target: { family: 'subject', id: id } }),
      201,
    );
  }
  for (let i = 1; i < 20; i++) await json(await request('POST', '/v1/publishedLogs', { sessionId: f.session.id }), 201);
  const counts: number[] = [];
  const logCounts: number[] = [];
  for (const [from, to] of [
    [0, 20],
    [20, 160],
    [160, 1280],
  ] as const) {
    await seed(
      db,
      {
        name: 'full-unrelated-accounts',
        hotPartition: routeOf(accounts.owner)! >>> 4,
        rows: ({ route }) => {
          const id = newId(route);
          const collectionId = newId(route),
            subjectId = newId(route);
          const at = '2020-01-01T00:00:00.000Z';
          return {
            'access.account': [{ route, account_id: id, kind: 'actor', state: 'active', transaction_id: id }],
            'semantic.subject': [
              {
                route,
                subject_id: subjectId,
                type: 'schema:Book',
                recorded_transaction_id: id,
                current_release: bundledDigest,
              },
            ],
            'library.collection': [
              {
                route,
                collection_id: collectionId,
                curator_account_id: id,
                title: 'Unrelated',
                visibility: 'public',
                state: 'active',
                revision: 1,
                member_count: 1,
                order_epoch: 0,
                created_at: at,
                updated_at: at,
                transaction_id: id,
              },
            ],
            'library.collection_member': [
              {
                route,
                collection_id: collectionId,
                member_id: newId(route),
                subject_id: subjectId,
                ordinal_key: 'a0',
                added_at: at,
                transaction_id: id,
              },
            ],
            'library.published_log': [
              {
                route,
                log_id: newId(route),
                account_id: id,
                session_id: newId(route),
                subject_id: subjectId,
                session_state: 'active',
                started_at: at,
                completed_at: null,
                published_at: at,
                transaction_id: id,
              },
            ],
          };
        },
      },
      { from, to },
    );
    const measured = await capture(db, () =>
      request('GET', `/v1/collections/${f.collection.id}/members?view=FULL&limit=20`),
    );
    expect((await json(measured.value)).members).toHaveLength(20);
    expect(measured.capture.statements.filter((sql) => sql.includes('FROM semantic.subject AS s'))).toHaveLength(20);
    expect(measured.capture.statements.filter((sql) => sql.includes('display_name')).length).toBeLessThanOrEqual(20);
    counts.push(measured.capture.statements.length);
    const logs = await capture(db, () =>
      request('GET', `/v1/publishedLogs?accountId=${accounts.owner}&view=FULL&limit=20`),
    );
    const body = await json(logs.value);
    expect(body.publishedLogs).toHaveLength(20);
    expect(
      body.publishedLogs.every(
        (log: { account: unknown; subject: unknown }) =>
          JSON.stringify(log.account) === JSON.stringify(account) &&
          JSON.stringify(log.subject) === JSON.stringify(summary(f.subjectId)),
      ),
    ).toBe(true);
    expect(logs.capture.statements.filter((sql) => sql.includes('FROM semantic.subject AS s'))).toHaveLength(1);
    expect(
      logs.capture.statements.filter((sql) => sql.includes("CASE WHEN state <> 'deleted' THEN handle")),
    ).toHaveLength(1);
    logCounts.push(logs.capture.statements.length);
  }
  expect(counts[1]).toBe(counts[0]);
  expect(counts[2]).toBe(counts[0]);
  expect(logCounts[1]).toBe(logCounts[0]);
  expect(logCounts[2]).toBe(logCounts[0]);
});

test('version subjects have independent authorization and sessions without a version omit the embedding', async () => {
  const f = await fixture();
  await db.admin.query(
    `INSERT INTO access.resource_denial
    (route, resource_id, subject_id, subject_role, action, reason, valid, transaction_id)
    VALUES ($1,$2,$3,'','subject:read','resource','(,)'::tstzrange,$4)`,
    [routeOf(f.versionSubjectId), f.versionSubjectId, accounts.owner, randomUUID()],
  );
  const full = await json(await request('GET', viewPath(`/v1/progressSessions/${f.session.id}`, 'FULL')));
  expect(full.progressSession.subject).toEqual(summary(f.subjectId));
  expect(full.progressSession.versionSubject).toBeNull();
  expect(JSON.stringify(full)).not.toContain('Embedded version');
  const session = (
    await json(
      await request('POST', '/v1/progressSessions', {
        subjectId: f.subjectId,
        mode: 'scalar_amount',
        unit: 'page',
      }),
      201,
    )
  ).progressSession;
  const plain = await json(await request('GET', viewPath(`/v1/progressSessions/${session.id}`, 'FULL')));
  expect(plain.progressSession.subject).toEqual(summary(f.subjectId));
  expect(plain.progressSession).not.toHaveProperty('versionSubject');
});

test('Realm follow summaries use the readable current Realm name and conceal denied names', async () => {
  const realm = (
    await json(
      await request('POST', '/v1/realms', { title: 'Named Realm', visibility: 'public', contextId: GLOBAL_CONTEXT }),
      201,
    )
  ).realm;
  await json(await request('PUT', `/v1/follows/${realm.realmId}`));
  const path = viewPath(`/v1/follows/${realm.realmId}`, 'FULL');
  const full = await json(await request('GET', path));
  expect(full.follow.target).toEqual({
    id: realm.realmId,
    type: 'realm',
    label: 'Named Realm',
  });
  expect(full.follow.destination).toEqual({ kind: 'realm', realmId: realm.realmId, address: null });
  expect(full.follow.actions).toMatchObject({ status: 'available', resourceType: 'community.realm' });
  await db.admin.query(
    `INSERT INTO access.resource_denial
    (route, resource_id, subject_id, subject_role, action, reason, valid, transaction_id)
    VALUES ($1,$2,$3,'','realm:read','resource','(,)'::tstzrange,$4)`,
    [routeOf(realm.realmId), realm.realmId, accounts.owner, randomUUID()],
  );
  const hidden = await json(await request('GET', path));
  expect(hidden.follow.target).toBeNull();
  expect(hidden.follow.destination).toEqual({ kind: 'unavailable' });
  expect(hidden.follow.actions).toEqual({ status: 'unavailable' });
  expect(JSON.stringify(hidden)).not.toContain('Named Realm');
});

test('FULL Following opens mixed destinations and refreshes a changed Realm address', async () => {
  const subjectId = await subject();
  const { collection } = await json(
    await request('POST', '/v1/collections', { title: 'Books', visibility: 'public' }),
    201,
  );
  await json(await request('PUT', `/v1/follows/${subjectId}`));
  await json(await request('PUT', `/v1/follows/${collection.id}`));
  const realm = (
    await json(
      await request('POST', '/v1/realms', { title: 'Following home', visibility: 'public', contextId: GLOBAL_CONTEXT }),
      201,
    )
  ).realm;
  await json(await request('PUT', `/v1/follows/${realm.realmId}`));
  const firstAddress = `following-${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  const first = await json(
    await request('PUT', `/v1/realms/${realm.realmId}/address`, { address: firstAddress }, 'owner', {
      'if-match': JSON.stringify(realm.headRevisionId),
    }),
  );
  const secondAddress = `following-${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  await json(
    await request('PUT', `/v1/realms/${realm.realmId}/address`, { address: secondAddress }, 'owner', {
      'if-match': JSON.stringify(first.realm.headRevisionId),
    }),
  );

  const response = await request('GET', '/v1/follows?view=FULL&limit=100');
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  const page = await json(response);
  const subjectRow = page.follows.find((row: { targetId: string }) => row.targetId === subjectId);
  const collectionRow = page.follows.find((row: { targetId: string }) => row.targetId === collection.id);
  const realmRow = page.follows.find((row: { targetId: string }) => row.targetId === realm.realmId);
  expect(subjectRow.target).toEqual(summary(subjectId));
  expect(collectionRow.target).toEqual({ id: collection.id, type: 'collection', label: 'Books' });
  expect(realmRow).toMatchObject({
    target: { id: realm.realmId, type: 'realm', label: 'Following home' },
    destination: { kind: 'realm', realmId: realm.realmId, address: secondAddress },
    actions: {
      status: 'available',
      resourceType: 'community.realm',
      resourceId: realm.realmId,
      viewerActions: expect.arrayContaining([
        expect.objectContaining({ action: 'realm:read', operations: expect.any(Array) }),
      ]),
    },
  });
});

test('FULL members preserve private Collection access and interoperate with BASIC cursors', async () => {
  const subjectId = await subject();
  const collection = (
    await json(await request('POST', '/v1/collections', { title: 'Private books', visibility: 'private' }), 201)
  ).collection;
  for (let i = 0; i < 3; i++)
    await json(
      await request('POST', `/v1/collections/${collection.id}/members`, {
        target: { family: 'subject', id: subjectId },
      }),
      201,
    );
  const path = `/v1/collections/${collection.id}/members?limit=1`;
  const basic = await json(await request('GET', path));
  const full = await json(await request('GET', viewPath(path, 'FULL')));
  expect(full.members).toEqual(basic.members.map((member: object) => ({ ...member, subject: summary(subjectId) })));
  expect(full.next).toBeString();
  const basicAfterFull = await json(await request('GET', `${path}&cursor=${encodeURIComponent(full.next)}`));
  const fullAfterBasic = await json(await request('GET', `${path}&view=FULL&cursor=${encodeURIComponent(basic.next)}`));
  expect(fullAfterBasic.members).toEqual(
    basicAfterFull.members.map((member: object) => ({ ...member, subject: summary(subjectId) })),
  );
  for (const as of ['other', 'anonymous'] as const)
    await json(await request('GET', viewPath(path, 'FULL'), undefined, as), 404);
  await json(await request('GET', `${path}&view=FULL&cursor=invalid`), 400);
});

test('FULL follows read only the bounded display projection and keep the raw private edge', async () => {
  const subjectId = await subject('Following summary');
  await json(await request('PUT', `/v1/follows/${subjectId}`));
  const basic = await json(await request('GET', `/v1/follows/${subjectId}`));
  const full = await capture(db, () => request('GET', `/v1/follows/${subjectId}?view=FULL`));
  const body = await json(full.value);
  expect(body.follow).toEqual({ ...basic.follow, target: summary(subjectId, 'Following summary') });
  expect(full.capture.statements.filter((sql) => sql.includes('COALESCE(labels.body'))).toHaveLength(1);
  expect(full.capture.statements).not.toContain(fullSubjectRead.sql);
  const french = await subject('Résumé', 'fr');
  await json(await request('PUT', `/v1/follows/${french}`));
  const fallback = await json(await request('GET', `/v1/follows/${french}?view=FULL`));
  expect(fallback.follow.target.label).toEqual({ value: 'Résumé', language: 'fr' });
});

test('live state collections independently disclose records and withdraw without changing activity', async () => {
  const shown = await subject('Shared book');
  const hidden = await subject('Personal book');
  const uri = '/v1/libraryEntries/' + shown;
  const visible = (await json(await request('PUT', uri, { state: 'paused', audience: 'public' }), 201)).libraryEntry;
  const privateEntry = (await json(await request('PUT', '/v1/libraryEntries/' + hidden, { state: 'paused' }), 201))
    .libraryEntry;
  expect(privateEntry.audience).toBe('private');
  const profile = '/v1/accounts/' + accounts.owner + '/libraryRecords';
  for (const as of ['anonymous', 'other', 'owner'] as const) {
    const result = await json(await request('GET', profile + '?state=paused', undefined, as));
    expect(result.records).toEqual([
      { subjectId: shown, state: 'paused', audience: 'public', subject: summary(shown, 'Shared book') },
    ]);
  }
  for (const audience of ['private', 'public'] as const) {
    const selection = await json(await request('GET', '/v1/libraryRecords?state=paused&audience=' + audience));
    expect(selection.records).toMatchObject([{ subjectId: audience === 'private' ? hidden : shown, audience }]);
  }
  const guard = (entry: typeof visible) => ({ revision: entry.revision, incarnationId: entry.incarnationId });
  const moved = (await json(await request('PUT', uri, { state: 'completed', ...guard(visible) }))).libraryEntry;
  expect(moved.audience).toBe('public');
  expect((await json(await request('GET', profile + '?state=paused', undefined, 'anonymous'))).records).toEqual([]);
  await db.admin.query(
    `UPDATE access.account SET public_views=public_views || '{"collections":false}'::jsonb WHERE account_id=$1`,
    [accounts.owner],
  );
  try {
    expect((await request('GET', profile, undefined, 'anonymous')).status).toBe(404);
  } finally {
    await db.admin.query(
      `UPDATE access.account SET public_views=public_views || '{"collections":true}'::jsonb WHERE account_id=$1`,
      [accounts.owner],
    );
  }
  const change = { state: moved.state, ...guard(moved), audience: 'private' };
  const headers = { 'idempotency-key': JSON.stringify(randomUUID()) };
  const withdrawn = (await json(await request('PUT', uri, change, 'owner', headers))).libraryEntry;
  expect(withdrawn).toMatchObject({ audience: 'private', updatedAt: moved.updatedAt, revision: moved.revision + 1 });
  expect((await json(await request('PUT', uri, change, 'owner', headers))).libraryEntry).toEqual(withdrawn);
  expect((await request('PUT', uri, { ...change, audience: 'public' })).status).toBe(409);
  expect((await json(await request('GET', profile + '?scope=everything', undefined, 'anonymous'))).records).toEqual([]);
});

test('an exact plan clear cannot erase another state, and a replay preserves a replacement plan', async () => {
  const original = await subject('Original');
  const translation = await subject('Translation');
  const address = '/v1/libraryEntries/' + original;
  const selected = '/v1/libraryRecords?scope=tracked&limit=1&subjectId=' + original;
  const completed = (await json(await request('PUT', address, { state: 'completed' }), 201)).libraryEntry;
  await json(await request('PUT', '/v1/libraryEntries/' + translation, { state: 'planned' }), 201);
  const clear = (entry: typeof completed) =>
    address + '?expectedState=planned&revision=' + entry.revision + '&incarnationId=' + entry.incarnationId;
  expect((await request('DELETE', clear(completed))).status).toBe(409);
  expect(await json(await request('GET', selected))).toMatchObject({
    records: [{ subjectId: original, state: 'completed' }],
    next: null,
  });
  expect(await json(await request('GET', selected, undefined, 'other'))).toEqual({ records: [], next: null });
  expect((await request('GET', selected + '&audience=private')).status).toBe(400);
  const planned = (
    await json(
      await request('PUT', address, {
        state: 'planned',
        revision: completed.revision,
        incarnationId: completed.incarnationId,
      }),
    )
  ).libraryEntry;
  const page = await json(await request('GET', '/v1/libraryRecords?limit=1&state=planned'));
  expect(page.records).toHaveLength(1);
  expect(typeof page.next).toBe('string');
  const next = await json(
    await request('GET', '/v1/libraryRecords?limit=1&state=planned&cursor=' + encodeURIComponent(page.next)),
  );
  expect(next.records[0].subjectId).not.toBe(page.records[0].subjectId);
  const bookmark = '/v1/libraryRecords?limit=1&state=planned&afterSubjectId=' + page.records[0].subjectId;
  expect((await json(await request('GET', bookmark))).records).toEqual(next.records);
  expect((await json(await request('GET', bookmark, undefined, 'other'))).records).toEqual([]);
  for (const extra of ['&cursor=' + encodeURIComponent(page.next), '&subjectId=' + original])
    expect((await request('GET', bookmark + extra)).status).toBe(400);
  expect((await request('GET', '/v1/libraryRecords?scope=everything&afterSubjectId=' + original)).status).toBe(400);
  const headers = { 'idempotency-key': JSON.stringify(randomUUID()) };
  const apply = () => request('DELETE', clear(planned), undefined, 'owner', headers);
  const cleared = await apply();
  expect(cleared.status).toBe(204);
  expect(await json(await request('GET', selected))).toEqual({ records: [], next: null });
  const replacement = (await json(await request('PUT', address, { state: 'planned' }), 201)).libraryEntry;
  expect((await apply()).headers.get('Library-Entry-Deletion-Id')).toBe(
    cleared.headers.get('Library-Entry-Deletion-Id'),
  );
  expect(await json(await request('GET', selected))).toMatchObject({
    records: [{ incarnationId: replacement.incarnationId }],
  });
  expect(await json(await request('GET', '/v1/libraryRecords?subjectId=' + translation))).toMatchObject({
    records: [{ subjectId: translation, state: 'planned' }],
    next: null,
  });
});

test('work audience counts only public, visible statuses and keeps Follow selection private', async () => {
  const agent = await ensureAccountAgent(db.pool, {
    account: accounts.owner,
    kind: 'person',
    name: account.displayName,
  });
  await json(await request('PUT', '/v1/follows/' + agent.subject.id, undefined, 'other'));
  const book = await subject('Audience');
  const entry = '/v1/libraryEntries/' + book;
  const path = '/v1/workAudience?subjectId=' + book;
  const guest = async () => {
    const response = await request('GET', path, undefined, 'anonymous');
    expect(response.headers.get('cache-control')).toContain('no-store');
    return (await json(response)).groups;
  };
  const planned = (await json(await request('PUT', entry, { state: 'planned', audience: 'public' }), 201)).libraryEntry;
  await json(await request('PUT', entry, { state: 'planned' }, 'other'), 201);
  expect(await guest()).toMatchObject([
    { role: 'active', count: 0, records: [] },
    { role: 'planned', count: 1, records: [{ accountId: accounts.owner, following: null }] },
  ]);
  const followed = path + '&role=planned&following=true';
  expect((await request('GET', followed, undefined, 'anonymous')).status).toBe(403);
  expect((await json(await request('GET', followed, undefined, 'other'))).groups).toMatchObject([
    { count: 1, records: [{ accountId: accounts.owner, following: true, targetId: agent.subject.id }], next: null },
  ]);
  const active = (
    await json(
      await request('PUT', entry, {
        state: 'in_progress',
        revision: planned.revision,
        incarnationId: planned.incarnationId,
      }),
    )
  ).libraryEntry;
  expect(await guest()).toMatchObject([
    { role: 'active', count: 1, records: [{ accountId: accounts.owner, state: 'in_progress' }] },
    { role: 'planned', count: 0, records: [] },
  ]);
  const empty = [
    { role: 'active', count: 0, records: [], next: null },
    { role: 'planned', count: 0, records: [], next: null },
  ];
  await db.admin.query(
    `UPDATE access.account SET public_views=public_views || '{"collections":false}'::jsonb WHERE account_id=$1`,
    [accounts.owner],
  );
  try {
    expect(await guest()).toEqual(empty);
  } finally {
    await db.admin.query(
      `UPDATE access.account SET public_views=public_views || '{"collections":true}'::jsonb WHERE account_id=$1`,
      [accounts.owner],
    );
  }
  await json(
    await request('PUT', entry, {
      state: active.state,
      revision: active.revision,
      incarnationId: active.incarnationId,
      audience: 'private',
    }),
  );
  expect(await guest()).toEqual(empty);
});

test('reading partners require both choices, honor profile privacy and reject stale opt-ins after withdrawal', async () => {
  const subjectId = await subject('Reading partner');
  const path = '/v1/readingMatches';
  const read = async (as: Persona) => {
    const response = await request('GET', path + '?subjectId=' + subjectId, undefined, as);
    expect(response.headers.get('cache-control')).toContain('no-store');
    return json(response);
  };
  const seek = { subjectId, seeking: true, expectedRevision: '0' };
  const headers = { 'idempotency-key': JSON.stringify(randomUUID()) };
  await json(await request('PUT', '/v1/libraryEntries/' + subjectId, { state: 'planned', audience: 'public' }), 201);
  await json(await request('PUT', path, seek, 'other'));
  expect((await read('other')).records).toEqual([]);
  expect((await read('owner')).records).toEqual([]);
  const started = await json(await request('PUT', path, seek, 'owner', headers));
  expect((await read('other')).records).toEqual([
    { accountId: account.id, handle: account.handle, displayName: account.displayName },
  ]);
  await db.admin.query(
    `UPDATE access.account SET public_views=public_views || '{"collections":false}'::jsonb WHERE account_id=$1`,
    [accounts.owner],
  );
  try {
    expect((await read('other')).records).toEqual([]);
    expect(await read('owner')).toMatchObject({ seeking: true, eligible: false, records: [] });
    const { choices } = await json(await request('GET', '/v1/readingMatchChoices'));
    expect(choices).toContainEqual({ subjectId, revision: started.revision, title: 'Reading partner' });
    await json(await request('PUT', path, { subjectId, seeking: false, expectedRevision: started.revision }));
  } finally {
    await db.admin.query(
      `UPDATE access.account SET public_views=public_views || '{"collections":true}'::jsonb WHERE account_id=$1`,
      [accounts.owner],
    );
  }
  expect(await json(await request('PUT', path, seek, 'owner', headers))).toEqual(started);
  expect((await request('PUT', path, seek)).status).toBe(409);
  expect(await read('owner')).toMatchObject({ seeking: false, records: [] });
  expect((await read('other')).records).toEqual([]);
});

test('a private record cannot create another audience page and a public cursor cannot change roles', async () => {
  const book = await subject('A full page');
  const path = '/v1/workAudience?role=planned&subjectId=' + book;
  const read = async (suffix = '') =>
    (await json(await request('GET', path + suffix, undefined, 'anonymous'))).groups[0];
  const visible: string[] = [];
  const add = (from: number, to: number) =>
    seed(
      db,
      {
        name: 'audience-page',
        hotPartition: routeOf(accounts.owner)! >>> 4,
        rows: ({ route }) => {
          const id = newId(route);
          const handle = 'reader_' + id;
          const now = new Date().toISOString();
          visible.push(id);
          return {
            'access.account': [{ route, account_id: id, kind: 'actor', state: 'active', transaction_id: id, handle }],
            'access.handle_claim': [
              {
                route: createHash('sha256').update(handle).digest().readUInt16BE(0),
                normalized_handle: handle,
                account_id: id,
                state: 'active',
                transaction_id: id,
              },
            ],
            'library.entry': [
              {
                route,
                account_id: id,
                subject_id: book,
                state: 'planned',
                audience: 'public',
                revision: 1,
                transaction_id: id,
                incarnation_id: newId(route),
                created_at: now,
                updated_at: now,
                activity_at: now,
                library_profile_pin: {
                  provenance: 'profile',
                  releaseDigest: bundledDigest,
                  acceptingType: 'schema:Book',
                  profileId: 'book.reading',
                },
              },
            ],
          };
        },
      },
      { from, to },
      { maintenance: false },
    );
  await json(await request('PUT', '/v1/libraryEntries/' + book, { state: 'planned' }), 201);
  await add(0, 20);
  expect(await read()).toMatchObject({ count: 20, next: null });
  await add(20, 21);
  const first = await read();
  expect(first.count).toBe(21);
  expect(first.records).toHaveLength(20);
  expect(first.next).toBeString();
  const cursor = '&cursor=' + encodeURIComponent(first.next);
  const last = await read(cursor);
  expect(last.next).toBeNull();
  expect([...first.records, ...last.records].map((person) => person.accountId)).toEqual(visible.sort());
  expect((await request('GET', path.replace('planned', 'active') + cursor, undefined, 'anonymous')).status).toBe(400);
});
