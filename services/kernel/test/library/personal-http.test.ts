import { suspendAccount } from '../support/native-suspension-driver.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createAccess } from '../../src/access/index.ts';
import { readAccount } from '../../src/access/account-data.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { committedOpenApi } from '../support/committed-openapi.ts';
import * as collections from '../../src/library/collection-store.ts';
import { bindCommandHistoryEvidence } from '../../src/history/application/index.ts';
import { ACCOUNT_ROLE_BITS } from '../../src/history/contract/contracts.ts';
import type { AccountActor } from '../../src/request/access.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { ensureAccountAgent } from '../../src/semantic/account-agents.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createSubject, subjectTarget } from '../../src/semantic/subject.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { capture, measure, openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';
import { json, problem, waitForFollowRead } from './support/personal-http.ts';

let db: GrowthDatabase;
let app: ReturnType<typeof createKernel>;
const routeKey = new Uint8Array(32).fill(93);
const accounts = { owner: newId(0x2200), other: newId(0x2200), suspended: newId(0x2200) };
type Persona = keyof typeof accounts | 'anonymous';
const tokens = new Map<string, string>();
const scopes = [
  'library_entry:read',
  'library_entry:list',
  'library_entry:update',
  'library_entry:delete',
  'copy:create',
  'copy:read',
  'copy:list',
  'copy:update',
  'copy:delete',
  'follow:create',
  'follow:delete',
  'follow:read',
  'follow:list',
  'subject:read',
  'collection:read',
  'realm:read',
  'realm:create',
];
const owner: AccountActor = {
  kind: 'account',
  accountId: accounts.owner,
  clientId: 'personal-http',
  scopes,
  requestedBy: null,
  authnEpoch: 1,
};
let issue: (id: string, epoch: number) => Promise<string>;
let now = Date.now();
const clock = () => new Date((now = Math.max(now + 1, Date.now())));
function request(
  method: string,
  path: string,
  body?: unknown,
  as: Persona = 'owner',
  key: string | null = randomUUID(),
) {
  return app.handle(
    new Request(`http://kernel.test${path}`, {
      method,
      headers: {
        'x-request-id': 'personal-http',
        ...(as === 'anonymous' ? {} : { authorization: `Bearer ${tokens.get(as)!}` }),
        ...(key === null ? {} : { 'idempotency-key': JSON.stringify(key) }),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}
async function subject() {
  const key = randomUUID();
  const target = subjectTarget(routeKey, owner.accountId, key);
  return (
    await createSubject(db.pool, {
      actor: owner,
      target,
      idempotencyKey: key,
      digest: createHash('sha256').update(key).digest(),
      item: { type: 'schema:Book', labels: { en: key } },
      release: { digest: bundledDigest, release: bundledRelease },
      authorization: {
        action: 'subject:create',
        resource: target,
        denied: () => new Error('Personal HTTP fixture authorization failed'),
        async authorize(tx) {
          bindCommandHistoryEvidence(tx, [
            {
              accountRoute: routeOf(owner.accountId)!,
              accountId: owner.accountId,
              roles: ACCOUNT_ROLE_BITS.principal | ACCOUNT_ROLE_BITS.actor | ACCOUNT_ROLE_BITS['acting-human'],
            },
          ]);
          return 'execute';
        },
      },
    })
  ).subject.id;
}
async function entry(id: string, state = 'planned', previous?: { revision: number; incarnationId: string }) {
  return (
    await json(
      await request('PUT', `/v1/libraryEntries/${id}`, {
        state,
        ...(previous ? { revision: previous.revision, incarnationId: previous.incarnationId } : {}),
      }),
      previous ? 200 : 201,
    )
  ).libraryEntry;
}
async function copy(id: string) {
  return (
    await json(
      await request('POST', '/v1/copies', { subjectId: id, kind: 'physical', status: 'owned', note: 'Shelf' }),
      201,
    )
  ).copy;
}
async function snapshot() {
  const result = await db.admin.query(`SELECT * FROM (SELECT 'entry' AS kind, to_jsonb(e) AS row FROM library.entry e
    UNION ALL SELECT 'copy', to_jsonb(c) FROM library.copy c
    UNION ALL SELECT 'follow', to_jsonb(f) FROM library.follow f) AS rows ORDER BY kind, row::text`);
  return result.rows;
}
beforeAll(async () => {
  db = await openGrowthDatabase();
  db.pool.options.max = 1;
  await bootstrapRelease(db.pool, bundledRelease);
  const signing = await generateKeyPair('ES256', { extractable: true });
  const jwk = { ...(await exportJWK(signing.publicKey)), kid: 'personal', alg: 'ES256' };
  app = createKernel({
    pool: db.pool,
    writeRate: createWriteRateLimiter({
      secret: 'personal-http-write-rate-secret-32-bytes',
      overrides: JSON.stringify({ 'new-account': { write: { maximum: 10000, seconds: 60 } } }),
    }),
    ratePeer: () => '127.0.0.1',
    routeKey,
    clock,
    receiptKeys: testReceiptKeys(),
    tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(18)]]) },
    access: (config) =>
      createAccess({
        ...config,
        auth: {
          issuer: 'https://auth.example.test',
          audience: 'https://api.rezics.test',
          jwksUrl: 'https://auth.example.test/jwks',
          fetch: async () => Response.json({ keys: [jwk] }),
        },
      }),
  });
  issue = (id, epoch) =>
    new SignJWT({
      client_id: 'personal-http',
      scope: scopes.join(' '),
      authn_epoch: epoch,
      auth_time: Math.floor(Date.now() / 1000),
      amr: ['pwd'],
    })
      .setProtectedHeader({ alg: 'ES256', kid: 'personal', typ: 'at+jwt' })
      .setIssuer('https://auth.example.test')
      .setAudience('https://api.rezics.test')
      .setSubject(id)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(signing.privateKey);
  for (const [persona, id] of Object.entries(accounts)) {
    await db.admin.query(
      `INSERT INTO access.account(route, account_id, kind, state, transaction_id)
      VALUES ($1,$2,'actor',$3,$2)`,
      [routeOf(id), id, 'active'],
    );
    tokens.set(persona, await issue(id, 1));
  }
  await suspendAccount(db.admin, accounts.suspended);
  await db.admin.query(
    `INSERT INTO access.resource_grant(route, resource_id, subject_id, action, valid, transaction_id)
    VALUES (0, $1, $2, 'realm:create', '(,)', $3)`,
    [GLOBAL_CONTEXT, accounts.owner, randomUUID()],
  );

  await db.admin.query(
    `INSERT INTO access.exposure_opening ("group", valid, transaction_id)
     VALUES ('personal_library', tstzrange('2020-01-01T00:00:00Z', NULL, '[)'), $1)`,
    [randomUUID()],
  );
});
afterAll(async () => {
  await db?.close();
});

test('personal routes mount once and declare their gate in OpenAPI', () => {
  const document = committedOpenApi();
  const expected = {
    '/v1/libraryEntries': ['get'],
    '/v1/libraryEntries/{subjectId}': ['get', 'put', 'delete'],
    '/v1/libraryEntries/{subjectId}/state-history': ['get'],
    '/v1/libraryEntries/{subjectId}/state-history/{changeRevision}': ['get'],
    '/v1/libraryEntries/{subjectId}/state-history/{changeRevision}:restore': ['post'],
    '/v1/copies': ['post', 'get'],
    '/v1/copies/{copyId}': ['get', 'patch', 'delete'],
    '/v1/follows': ['get'],
    '/v1/follows/{targetId}': ['get', 'put', 'delete'],
  };
  for (const [path, methods] of Object.entries(expected))
    for (const method of methods) {
      expect(document.paths[path]?.[method]?.['x-exposure']).toBe('gate:personal_library');
      const native = path.replace(/\{(\w+)\}/g, ':$1');
      const route = path.endsWith(':restore') ? native.replace(/:restore$/, '/$restore') : native;
      expect(
        app.routes.filter((candidate) => candidate.path === route && candidate.method.toLowerCase() === method),
      ).toHaveLength(1);
    }
  const followingParameters = document.paths['/v1/follows']?.get?.parameters ?? [];
  expect(followingParameters).toContainEqual(
    expect.objectContaining({
      name: 'targetType',
      in: 'query',
      schema: expect.objectContaining({ enum: ['subject', 'collection', 'realm', 'zone', 'realm_category', 'page'] }),
    }),
  );
  expect(followingParameters).toContainEqual(
    expect.objectContaining({
      name: 'accountKind',
      in: 'query',
      schema: expect.objectContaining({ enum: ['actor', 'organization'] }),
    }),
  );
});

test('entry states revisions deletion and signed pages use the frozen HTTP views', async () => {
  const id = await subject();
  let current = await entry(id);
  expect(current).toEqual({
    subjectId: id,
    incarnationId: expect.any(String),
    state: 'planned',
    audience: 'private',
    revision: 1,
    createdAt: expect.any(String),
    updatedAt: expect.any(String),
  });
  for (const state of ['in_progress', 'completed', 'paused', 'dropped']) {
    const previous = current;
    current = await entry(id, state, current);
    expect(current).toMatchObject({ state, revision: previous.revision + 1, createdAt: previous.createdAt });
    expect((await json(await request('GET', `/v1/libraryEntries?state=${state}`))).libraryEntries).toContainEqual(
      current,
    );
  }
  const before = await snapshot();
  for (const body of [{ state: 'planned' }, { state: 'planned', revision: 1 }])
    await problem(await request('PUT', `/v1/libraryEntries/${id}`, body), 409, 'conflict');
  for (const suffix of ['', '?revision=1'])
    await problem(await request('DELETE', `/v1/libraryEntries/${id}${suffix}`), 409, 'conflict');
  expect(await snapshot()).toEqual(before);
  expect(await json(await request('GET', `/v1/libraryEntries/${id}`))).toEqual({ libraryEntry: current });
  const second = await entry(await subject());
  const firstPage = await json(await request('GET', '/v1/libraryEntries?limit=1'));
  expect(firstPage.libraryEntries).toEqual([second]);
  const next = await json(
    await request('GET', `/v1/libraryEntries?limit=1&cursor=${encodeURIComponent(firstPage.next)}`),
  );
  expect(next).toEqual({
    libraryEntries: [current],
    next: null,
    viewerFacts: {
      question: null,
      state: 'current',
      rows: [
        {
          rowKey: '0',
          subjectId: id,
          entry: {
            state: 'present',
            entryState: current.state,
            audience: current.audience,
            revision: current.revision,
            incarnationId: current.incarnationId,
          },
          vote: { state: 'unavailable', reason: 'scope' },
        },
      ],
    },
  });
  await problem(
    await request('GET', `/v1/libraryEntries?state=paused&cursor=${encodeURIComponent(firstPage.next)}`),
    400,
    'invalid_cursor',
  );
  expect(
    (
      await request(
        'DELETE',
        `/v1/libraryEntries/${id}?revision=${current.revision}&incarnationId=${current.incarnationId}`,
      )
    ).status,
  ).toBe(204);
  await problem(await request('GET', `/v1/libraryEntries/${id}`), 404, 'not_found');
});

test('entry state history is private, bounded by change and restores only the reviewed live incarnation', async () => {
  const id = await subject();
  let current = await entry(id);
  current = await entry(id, 'planned', current);
  current = await entry(id, 'in_progress', current);
  current = await entry(id, 'completed', current);

  const first = await json(await request('GET', `/v1/libraryEntries/${id}/state-history?limit=2`));
  expect(first).toMatchObject({
    currentRevision: current.revision,
    coverage: 'complete',
    changes: [{ revision: 4 }, { revision: 3 }],
  });
  expect(first.next).toEqual(expect.any(String));
  const last = await json(
    await request('GET', `/v1/libraryEntries/${id}/state-history?limit=2&cursor=${encodeURIComponent(first.next)}`),
  );
  expect(last).toMatchObject({ coverage: 'complete', changes: [{ revision: 1, beforeState: null }] });
  expect(last.next).toBeNull();
  await problem(await request('GET', `/v1/libraryEntries/${id}/state-history`, undefined, 'other'), 404, 'not_found');

  const review = await json(await request('GET', `/v1/libraryEntries/${id}/state-history/3`));
  expect(review).toMatchObject({
    change: { revision: 3, beforeState: 'planned', afterState: 'in_progress' },
    current: { revision: current.revision, state: 'completed' },
    availability: 'available',
  });
  const restoreKey = randomUUID();
  const restorePath = `/v1/libraryEntries/${id}/state-history/3:restore`;
  const restoreBody = { incarnationId: first.incarnationId, currentRevision: current.revision };
  const restored = await json(await request('POST', restorePath, restoreBody, 'owner', restoreKey));
  expect(restored.libraryEntry).toMatchObject({ state: 'planned', revision: current.revision + 1 });
  expect(await json(await request('POST', restorePath, restoreBody, 'owner', restoreKey))).toEqual(restored);
  const history = `/v1/libraryEntries/${id}/state-history?limit=2`;
  const seek = history + '&beforeRevision=3&incarnationId=' + first.incarnationId;
  const cursor = '&cursor=' + encodeURIComponent(first.next);
  // A fresh seek can finish the previous range after an edit. Ordinary cursors remain version-bound.
  expect(await json(await request('GET', seek))).toEqual({ ...last, currentRevision: restored.libraryEntry.revision });
  await problem(await request('GET', history + cursor), 409, 'stale_cursor');
  await problem(await request('GET', seek + cursor), 400, 'invalid_request');
  await problem(await request('GET', history + '&beforeRevision=3'), 400, 'invalid_request');
  await problem(await request('GET', history + '&incarnationId=' + first.incarnationId), 400, 'invalid_request');
  await problem(await request('GET', seek, undefined, 'other'), 404, 'not_found');
  expect(
    (
      await db.admin.query(
        `SELECT revision,command_kind FROM library.entry_state_change WHERE route=$1 AND account_id=$2 AND subject_id=$3 ORDER BY revision`,
        [routeOf(accounts.owner), accounts.owner, id],
      )
    ).rows,
  ).toHaveLength(4);

  const otherId = await subject();
  const otherEntry = await entry(otherId, 'paused');
  const staleReview = await json(await request('GET', `/v1/libraryEntries/${id}/state-history/4`));
  const changed = await entry(id, 'paused', restored.libraryEntry);
  await problem(
    await request('POST', `/v1/libraryEntries/${id}/state-history/4:restore`, {
      incarnationId: first.incarnationId,
      currentRevision: staleReview.current.revision,
    }),
    409,
    'library_entry_state_restore_stale',
  );
  expect((await json(await request('GET', `/v1/libraryEntries/${otherId}`))).libraryEntry).toEqual(otherEntry);

  expect(
    (
      await request(
        'DELETE',
        `/v1/libraryEntries/${id}?revision=${changed.revision}&incarnationId=${first.incarnationId}`,
      )
    ).status,
  ).toBe(204);
  await problem(await request('GET', `/v1/libraryEntries/${id}/state-history`), 404, 'not_found');
  const recreated = await entry(id, 'planned');
  const recreatedHistory = await json(await request('GET', `/v1/libraryEntries/${id}/state-history`));
  expect(recreatedHistory.incarnationId).not.toBe(first.incarnationId);
  await problem(
    await request('GET', history + '&beforeRevision=1&incarnationId=' + first.incarnationId),
    409,
    'conflict',
  );
  await problem(
    await request('POST', `/v1/libraryEntries/${id}/state-history/4:restore`, {
      incarnationId: first.incarnationId,
      currentRevision: recreated.revision,
    }),
    409,
    'library_entry_state_restore_stale',
  );
});

test('history exposes unknown legacy coverage and refuses a former state outside the current profile', async () => {
  const legacyId = await subject();
  const legacyEntry = await entry(legacyId);
  const legacyPage = await json(await request('GET', `/v1/libraryEntries/${legacyId}/state-history`));
  await db.admin.query(`DELETE FROM library.entry_state_change WHERE route=$1 AND account_id=$2 AND subject_id=$3`, [
    routeOf(accounts.owner),
    accounts.owner,
    legacyId,
  ]);
  expect(await json(await request('GET', `/v1/libraryEntries/${legacyId}/state-history`))).toMatchObject({
    incarnationId: legacyPage.incarnationId,
    currentRevision: legacyEntry.revision,
    changes: [],
    coverage: 'unknown',
    next: null,
  });

  const subjectId = await subject();
  const current = await entry(subjectId);
  const history = await json(await request('GET', `/v1/libraryEntries/${subjectId}/state-history`));
  const oldRevision = current.revision + 1;
  await db.admin.query(
    `INSERT INTO library.entry_state_change
      (route,account_id,subject_id,incarnation_id,prior_revision,revision,before_state,after_state,
       before_profile_pin,after_profile_pin,command_id,command_kind,changed_at,coverage_complete)
     VALUES($1,$2,$3,$4,$5,$6,'retired.meaning','planned',$9,$9,$7,'library.entry.put',$8,false)`,
    [
      routeOf(accounts.owner),
      accounts.owner,
      subjectId,
      history.incarnationId,
      current.revision,
      oldRevision,
      randomUUID(),
      new Date().toISOString(),
      history.changes[0].afterProfilePin,
    ],
  );
  expect(
    await json(await request('GET', `/v1/libraryEntries/${subjectId}/state-history/${oldRevision}`)),
  ).toMatchObject({
    change: { beforeState: 'retired.meaning' },
    availability: 'state_unavailable',
  });
  await problem(
    await request('POST', `/v1/libraryEntries/${subjectId}/state-history/${oldRevision}:restore`, {
      incarnationId: history.incarnationId,
      currentRevision: current.revision,
    }),
    409,
    'library_entry_state_restore_unavailable',
  );
});

test('state history prunes at the retained cap and keeps continuation coverage truthful', async () => {
  const subjectId = await subject();
  let current = await entry(subjectId);
  const states = ['in_progress', 'completed', 'paused', 'dropped', 'planned'];
  for (let index = 0; index < 65; index++) current = await entry(subjectId, states[index % states.length]!, current);
  const first = await json(await request('GET', `/v1/libraryEntries/${subjectId}/state-history?limit=50`));
  expect(first.changes).toHaveLength(50);
  expect(first.coverage).toBe('partial');
  const second = await json(
    await request(
      'GET',
      `/v1/libraryEntries/${subjectId}/state-history?limit=50&cursor=${encodeURIComponent(first.next)}`,
    ),
  );
  expect(second.changes).toHaveLength(14);
  expect(second.coverage).toBe('partial');
  expect(second.next).toBeNull();
  expect(second.currentRevision).toBe(current.revision);
}, 120_000);

test('copies remain independent and conceal missing and foreign rows before revision conflicts', async () => {
  const id = await subject();
  const a = await copy(id),
    b = await copy(id);
  expect(a).toEqual({
    id: expect.any(String),
    subjectId: id,
    kind: 'physical',
    status: 'owned',
    revision: 1,
    location: null,
    source: null,
    purchase: null,
    acquiredOn: null,
    disposedOn: null,
    note: 'Shelf',
  });
  expect(a.id).not.toBe(b.id);
  const changed = (
    await json(await request('PATCH', `/v1/copies/${a.id}`, { revision: 1, status: 'disposed', location: 'Archive' }))
  ).copy;
  expect(changed).toEqual({ ...a, revision: 2, status: 'disposed', location: 'Archive' });
  for (const body of [{ status: 'owned' }, { revision: 1, status: 'owned' }])
    await problem(await request('PATCH', `/v1/copies/${a.id}`, body), 409, 'conflict');
  expect(await json(await request('GET', `/v1/copies/${b.id}`))).toEqual({ copy: b });
  const page = await json(await request('GET', '/v1/copies?limit=1'));
  expect(page.copies).toHaveLength(1);
  expect(page.next).toBeTruthy();
  expect(
    (await json(await request('GET', `/v1/copies?limit=1&cursor=${encodeURIComponent(page.next)}`))).copies,
  ).toHaveLength(1);
  expect((await request('DELETE', `/v1/copies/${a.id}?revision=${changed.revision}`)).status).toBe(204);
  await problem(await request('GET', `/v1/copies/${a.id}`), 404, 'not_found');
});

test("copy list filters by subject without exposing another account's copies", async () => {
  const subjectId = await subject();
  const otherSubjectId = await subject();
  const viewerCopy = await copy(subjectId);
  const unrelatedCopy = await copy(otherSubjectId);
  const otherCopy = (
    await json(await request('POST', '/v1/copies', { subjectId, kind: 'physical', status: 'owned' }, 'other'), 201)
  ).copy;

  const filtered = await json(await request('GET', `/v1/copies?subjectId=${subjectId}`));
  expect(filtered.copies.map((item: { id: string }) => item.id)).toEqual([viewerCopy.id]);
  expect(filtered.copies.some((item: { id: string }) => item.id === otherCopy.id)).toBe(false);

  const unfiltered = await json(await request('GET', '/v1/copies?limit=1'));
  expect(unfiltered.next).toBeString();
  await problem(
    await request('GET', `/v1/copies?subjectId=${subjectId}&limit=1&cursor=${encodeURIComponent(unfiltered.next)}`),
    400,
    'invalid_cursor',
  );

  const malformed = await capture(db, () => request('GET', '/v1/copies?subjectId=not-a-uuid'));
  await problem(malformed.value, 400, 'invalid_request');
  expect(malformed.capture.statements.some((statement) => /FROM library\.copy\b/i.test(statement))).toBe(false);

  expect((await request('DELETE', `/v1/copies/${viewerCopy.id}?revision=${viewerCopy.revision}`)).status).toBe(204);
  expect((await request('DELETE', `/v1/copies/${unrelatedCopy.id}?revision=${unrelatedCopy.revision}`)).status).toBe(
    204,
  );
  expect(
    (await request('DELETE', `/v1/copies/${otherCopy.id}?revision=${otherCopy.revision}`, undefined, 'other')).status,
  ).toBe(204);
});

test('only an explicit live owned purchase counts beyond the first page of this exact subject', async () => {
  const subjectId = await subject();
  const first = await copy(subjectId);
  const url = '/v1/copies?view=BASIC&status=owned&limit=1&purchaseSummary=true&subjectId=' + subjectId;
  const read = async () => json(await request('GET', url));
  const second = (
    await json(
      await request('POST', '/v1/copies', {
        subjectId,
        kind: 'physical',
        status: 'owned',
        source: 'Bookshop',
        acquiredOn: '2026-01-09',
        purchase: 'other',
      }),
      201,
    )
  ).copy;
  expect((await read()).purchased).toBeNull();
  const edit = (revision: number, purchase: 'other' | 'purchased' | null) =>
    request('PATCH', '/v1/copies/' + second.id, { revision, purchase });
  const bought = (await json(await edit(second.revision, 'purchased'))).copy;
  expect(await read()).toMatchObject({ copies: [{ id: first.id, purchase: null }], purchased: true });
  expect((await json(await request('GET', url, undefined, 'other'))).purchased).toBe(false);
  await problem(await edit(second.revision, null), 409, 'conflict');
  const cleared = (await json(await edit(bought.revision, null))).copy;
  expect(cleared.purchase).toBeNull();
  expect((await read()).purchased).toBeNull();
  const other = (
    await json(await request('PATCH', '/v1/copies/' + first.id, { revision: first.revision, purchase: 'other' }))
  ).copy;
  await json(await edit(cleared.revision, 'other'));
  expect((await read()).purchased).toBe(false);
  const marked = (
    await json(await request('PATCH', '/v1/copies/' + first.id, { revision: other.revision, purchase: 'purchased' }))
  ).copy;
  expect((await request('DELETE', '/v1/copies/' + first.id + '?revision=' + marked.revision)).status).toBe(204);
  expect((await read()).purchased).toBe(false);
  await problem(await request('GET', url + '&kind=physical'), 400, 'invalid_request');
  await problem(await request('GET', url.replace('BASIC', 'FULL')), 400, 'invalid_request');
});

test('inferred subject and Collection follows return either state but list only following', async () => {
  const id = await subject();
  const shelf = await collections.insertCollection(
    db.admin,
    routeOf(accounts.owner)!,
    {
      id: newId(routeOf(accounts.owner)!),
      curatorAccountId: accounts.owner,
      title: 'Public shelf',
      description: null,
      visibility: 'public',
    },
    { time: clock().toISOString(), transactionId: newId(routeOf(accounts.owner)!) },
  );
  for (const [targetId, targetType] of [
    [id, 'subject'],
    [shelf.id, 'collection'],
  ]) {
    const result = await json(await request('PUT', `/v1/follows/${targetId}`));
    expect(result).toEqual({
      follow: {
        ownerId: accounts.owner,
        targetId,
        targetType,
        state: 'following',
        reason: 'explicit',
        updatedAt: expect.any(String),
      },
    });
    expect(await json(await request('GET', `/v1/follows/${targetId}`))).toEqual(result);
    await json(await request('DELETE', `/v1/follows/${targetId}`));
    expect((await json(await request('GET', `/v1/follows/${targetId}`))).follow.state).toBe('unfollowed');
    expect(
      (await json(await request('GET', '/v1/follows'))).follows.some(
        (row: { targetId: string }) => row.targetId === targetId,
      ),
    ).toBe(false);
  }
  const implied = await entry(id, 'in_progress');
  expect((await json(await request('GET', `/v1/follows/${id}`))).follow.state).toBe('unfollowed');
  await entry(id, 'paused', implied);
});

test('a pending identity capture leaves follow and shelf writes retryable without disclosing the subject', async () => {
  const id = await subject();
  await db.admin.query('SELECT semantic.capture_identity_epoch_key($1,$2)', [routeOf(id), id]);
  for (const response of [
    await request('PUT', `/v1/follows/${id}`),
    await request('PUT', `/v1/libraryEntries/${id}`, { state: 'planned' }),
  ]) {
    await problem(response, 503, 'partition_unavailable');
    expect(response.headers.get('retry-after')).toBe('1');
    expect(response.headers.get('cache-control')).toContain('no-store');
  }
});

test('follow replay returns the acknowledged own edge and other viewers keep their own authority', async () => {
  const targetId = await subject();
  const key = randomUUID();
  const created = await json(await request('PUT', `/v1/follows/${targetId}`, undefined, 'owner', key));
  expect(created.follow).toMatchObject({ targetId, targetType: 'subject', state: 'following', reason: 'explicit' });
  expect(await json(await request('PUT', `/v1/follows/${targetId}`, undefined, 'owner', key))).toEqual(created);
  expect(await json(await request('GET', `/v1/follows/${targetId}`))).toEqual(created);
  const full = await json(await request('GET', `/v1/follows/${targetId}?view=FULL`));
  expect(full.follow).toMatchObject({ ...created.follow, target: expect.objectContaining({ id: targetId }) });
  const page = await json(await request('GET', '/v1/follows?view=FULL&limit=20'));
  expect(page.follows.some((row: { targetId: string }) => row.targetId === targetId)).toBe(true);
  await problem(await request('GET', `/v1/follows/${targetId}`, undefined, 'other'), 404, 'not_found');
  await problem(await request('GET', `/v1/follows/${targetId}`, undefined, 'anonymous'), 404, 'not_found');
  expect((await json(await request('GET', '/v1/follows', undefined, 'other'))).follows).toEqual([]);
  const removeKey = randomUUID();
  const removed = await json(await request('DELETE', `/v1/follows/${targetId}`, undefined, 'owner', removeKey));
  expect(removed.follow.state).toBe('unfollowed');
  expect(await json(await request('DELETE', `/v1/follows/${targetId}`, undefined, 'owner', removeKey))).toEqual(
    removed,
  );
  expect(
    (await json(await request('GET', '/v1/follows?view=FULL'))).follows.some(
      (row: { targetId: string }) => row.targetId === targetId,
    ),
  ).toBe(false);
});

test('FULL point keeps an inaccessible agent Follow target withheld while BASIC retains contribution attribution', async () => {
  const account = await readAccount(db.admin, routeOf(accounts.owner)!, accounts.owner);
  expect(account).not.toBeNull();
  const agent = await ensureAccountAgent(db.pool, { account: account!, kind: 'person', name: 'Current contributor' });
  const targetId = agent.subject.id;
  await json(await request('PUT', `/v1/follows/${targetId}`));
  const list = await json(await request('GET', '/v1/follows?targetType=subject&view=FULL'));
  const selected = list.follows.filter((row: { targetId: string }) => row.targetId === targetId);
  expect(selected).toHaveLength(1);
  expect(selected[0]).toMatchObject({ targetId, target: { id: targetId, type: expect.any(String) } });
  const route = routeOf(targetId);
  expect(route).not.toBeNull();
  await db.admin.query(
    `INSERT INTO access.resource_denial
       (route, resource_id, subject_id, subject_role, action, reason, valid, transaction_id)
     VALUES ($1, $2, $3, '', 'subject:read', 'resource', '(,)'::tstzrange, $4)`,
    [route, targetId, accounts.owner, randomUUID()],
  );

  const basic = await json(await request('GET', `/v1/follows/${targetId}`));
  expect(basic.follow).toMatchObject({
    targetId,
    state: 'following',
    target: { id: accounts.owner, kind: 'actor' },
  });
  const full = await json(await request('GET', `/v1/follows/${targetId}?view=FULL`));
  expect(full.follow).toMatchObject({ targetId, state: 'following', target: null });
  const people = await json(await request('GET', '/v1/follows?targetType=subject&accountKind=actor&view=FULL'));
  expect(people.follows).toContainEqual(expect.objectContaining({ targetId, target: null }));
});

test('mounted FULL Follow reads recheck the owner after delayed contribution enrichment', async () => {
  const targetId = await subject();
  await json(await request('PUT', `/v1/follows/${targetId}`));
  const blocker = await db.admin.connect();
  let pending: Promise<Response> | undefined;
  try {
    await blocker.query('BEGIN');
    await blocker.query('LOCK TABLE semantic.account_agent_subject IN ACCESS EXCLUSIVE MODE');
    pending = request('GET', `/v1/follows/${targetId}?view=FULL`);
    await waitForFollowRead('semantic.account_agent_subject', db);
    await db.admin.query('UPDATE access.account SET minimum_authn_epoch=2 WHERE route=$1 AND account_id=$2', [
      routeOf(accounts.owner),
      accounts.owner,
    ]);
  } finally {
    await blocker.query('ROLLBACK');
    blocker.release();
  }
  try {
    await problem(await pending!, 404, 'not_found');
  } finally {
    // Renew the fixture credential after revocation. The account floor is monotone.
    tokens.set('owner', await issue(accounts.owner, 2));
  }
});

test('private reads conceal owner unknown and malformed ids and denied writes leave state unchanged', async () => {
  const id = await subject();
  const owned = await entry(id, 'in_progress'),
    item = await copy(id);
  for (const as of ['other', 'anonymous'] as const) {
    for (const [base, hidden] of [
      ['/v1/libraryEntries', id],
      ['/v1/copies', item.id],
      ['/v1/follows', id],
    ]) {
      const absentStatus = as === 'anonymous' && base !== '/v1/follows' ? 401 : 404;
      const absentCode = absentStatus === 404 ? 'not_found' : 'authentication_required';
      const absent = await problem(
        await request('GET', `${base}/${newId(0x2200)}`, undefined, as),
        absentStatus,
        absentCode,
      );
      expect(await problem(await request('GET', `${base}/${hidden}`, undefined, as), absentStatus, absentCode)).toEqual(
        absent,
      );
      expect(await problem(await request('GET', `${base}/bad-id`, undefined, as), absentStatus, absentCode)).toEqual(
        absent,
      );
    }
  }
  for (const base of ['/v1/libraryEntries', '/v1/copies', '/v1/follows']) {
    expect(await json(await request('GET', base, undefined, 'other'))).toEqual({
      [base.split('/').at(-1)!]: [],
      next: null,
      ...(base === '/v1/copies'
        ? {
            filterOptions: {
              kinds: { state: 'available', choices: [] },
              statuses: { state: 'available', choices: [] },
            },
          }
        : {}),
    });
    await problem(await request('GET', base, undefined, 'anonymous'), 401);
    expect([401, 403]).toContain((await request('GET', base, undefined, 'suspended')).status);
  }
  const before = await snapshot();
  for (const as of ['anonymous', 'suspended'] as const)
    for (const [method, path, body] of [
      [
        'PUT',
        `/v1/libraryEntries/${id}`,
        { state: 'paused', revision: owned.revision, incarnationId: owned.incarnationId },
      ],
      ['DELETE', `/v1/libraryEntries/${id}?revision=${owned.revision}&incarnationId=${owned.incarnationId}`, undefined],
      ['POST', '/v1/copies', { subjectId: id, kind: 'physical', status: 'owned' }],
      ['PATCH', `/v1/copies/${item.id}`, { revision: item.revision, status: 'disposed' }],
      ['DELETE', `/v1/copies/${item.id}?revision=${item.revision}`, undefined],
      ['PUT', `/v1/follows/${id}`, undefined],
      ['DELETE', `/v1/follows/${id}`, undefined],
    ] as const) {
      const response = await request(method, path, body, as);
      expect([401, 403]).toContain(response.status);
      await problem(response, response.status);
      expect(await snapshot()).toEqual(before);
    }
  for (const method of ['PATCH', 'DELETE']) {
    const body = method === 'PATCH' ? { revision: 1, status: 'disposed' } : undefined;
    const hidden = await problem(await request(method, `/v1/copies/${item.id}`, body, 'other'), 404, 'not_found');
    expect(
      await problem(await request(method, `/v1/copies/${newId(0x2200)}`, body, 'other'), 404, 'not_found'),
    ).toEqual(hidden);
  }
  expect(await snapshot()).toEqual(before);
});

test('closed schemas keys limits cursors and hidden targets map to problems', async () => {
  const id = await subject();
  for (const path of ['/v1/libraryEntries', '/v1/copies', '/v1/follows']) {
    for (const limit of [0, 101]) await problem(await request('GET', `${path}?limit=${limit}`), 400);
    await problem(await request('GET', `${path}?cursor=bad`), 400, 'invalid_cursor');
  }
  for (const [method, path, body] of [
    ['PUT', `/v1/libraryEntries/${id}`, { state: 'planned' }],
    ['POST', '/v1/copies', { subjectId: id, kind: 'physical', status: 'owned' }],
    ['PUT', `/v1/follows/${id}`, undefined],
    ['DELETE', `/v1/follows/${id}`, undefined],
  ] as const)
    await problem(await request(method, path, body, 'owner', null), 400);
  await problem(await request('PUT', `/v1/libraryEntries/${id}`, { state: 'planned', extra: true }), 400);
  await problem(
    await request('POST', '/v1/copies', { subjectId: id, kind: 'physical', status: 'owned', extra: true }),
    400,
  );
  await problem(await request('PUT', `/v1/follows/${id}`, { targetType: 'subject' }), 400);
  for (const target of [newId(0x2200), 'bad-id']) {
    await problem(await request('PUT', `/v1/libraryEntries/${target}`, { state: 'planned' }), 404, 'not_found');
    await problem(
      await request('POST', '/v1/copies', { subjectId: target, kind: 'physical', status: 'owned' }),
      404,
      'not_found',
    );
    for (const method of ['PUT', 'DELETE'])
      await problem(await request(method, `/v1/follows/${target}`), 404, 'not_found');
  }
});

test('HTTP entry puts and follows pages use equal statements at three scales', async () => {
  const id = await subject();
  let current = await entry(id);
  const counts: number[][] = [];
  let previous = 0;
  for (const scale of [1, 8, 64]) {
    for (let index = previous; index < scale; index++) {
      const unrelated = await subject();
      await entry(unrelated, 'in_progress');
      await copy(unrelated);
    }
    previous = scale;
    await request('GET', '/v1/follows?limit=1');
    const put = await measure(db, () =>
      request('PUT', `/v1/libraryEntries/${id}`, {
        state: current.state === 'paused' ? 'planned' : 'paused',
        revision: current.revision,
        incarnationId: current.incarnationId,
      }),
    );
    current = (await json(put.value)).libraryEntry;
    const page = await measure(db, () => request('GET', '/v1/follows?limit=1'));
    expect((await json(page.value)).follows).toHaveLength(1);
    expect(put.cost.statements).toBeGreaterThan(0);
    expect(page.cost.statements).toBeGreaterThan(0);
    counts.push([put.cost.statements, page.cost.statements]);
  }
  expect(counts[1]).toEqual(counts[0]);
  expect(counts[2]).toEqual(counts[0]);
}, 120_000);

test('Realm inference uses community reads and conceals a denied target like an unknown one', async () => {
  const realm = (
    await json(
      await request('POST', '/v1/realms', {
        title: 'Followable Realm',
        visibility: 'public',
        contextId: GLOBAL_CONTEXT,
      }),
      201,
    )
  ).realm;
  const followed = await json(await request('PUT', `/v1/follows/${realm.realmId}`));
  expect(followed.follow).toMatchObject({ targetId: realm.realmId, targetType: 'realm', state: 'following' });
  await json(await request('DELETE', `/v1/follows/${realm.realmId}`));
  await db.admin.query(
    `INSERT INTO access.resource_denial(route, resource_id, subject_id, subject_role, action, reason, valid, transaction_id)
    VALUES ($1, $2, $3, '', 'realm:read', 'resource', '(,)', $4)`,
    [routeOf(realm.realmId), realm.realmId, accounts.owner, randomUUID()],
  );
  const before = await snapshot();
  const denied = await problem(await request('PUT', `/v1/follows/${realm.realmId}`), 404, 'not_found');
  expect(await problem(await request('PUT', `/v1/follows/${newId(0x2200)}`), 404, 'not_found')).toEqual(denied);
  expect(await snapshot()).toEqual(before);
  // Removing an existing private edge does not read the denied target.
  expect(await json(await request('DELETE', `/v1/follows/${realm.realmId}`))).toMatchObject({
    follow: { state: 'unfollowed', targetId: realm.realmId },
  });
});

test('HTTP write receipts replay entries and copies and reject a reused key with changed input', async () => {
  const id = await subject();
  for (const [method, path, body, changed, status] of [
    ['PUT', `/v1/libraryEntries/${id}`, { state: 'planned' }, { state: 'paused' }, 201],
    [
      'POST',
      '/v1/copies',
      { subjectId: id, kind: 'physical', status: 'owned' },
      { subjectId: id, kind: 'physical', status: 'disposed' },
      201,
    ],
  ] as const) {
    const key = randomUUID();
    const first = await json(await request(method, path, body, 'owner', key), status);
    const before = await snapshot();
    expect(await json(await request(method, path, body, 'owner', key), status)).toEqual(first);
    await problem(await request(method, path, changed, 'owner', key), 422, 'idempotency_conflict');
    expect(await snapshot()).toEqual(before);
  }
});

test('a library entry put that creates the entry answers 201 and one that updates it answers 200', async () => {
  const id = await subject();
  const created = await json(await request('PUT', `/v1/libraryEntries/${id}`, { state: 'planned' }), 201);
  expect(created.libraryEntry).toEqual({
    subjectId: id,
    incarnationId: expect.any(String),
    state: 'planned',
    revision: 1,
    createdAt: expect.any(String),
    updatedAt: expect.any(String),
  });
  const updated = await json(
    await request('PUT', `/v1/libraryEntries/${id}`, {
      state: 'in_progress',
      revision: 1,
      incarnationId: created.libraryEntry.incarnationId,
    }),
    200,
  );
  expect(updated.libraryEntry).toMatchObject({
    subjectId: id,
    state: 'in_progress',
    revision: 2,
    createdAt: created.libraryEntry.createdAt,
  });
});

test('a replayed creating put with the same idempotency key answers 201 with the same body and writes nothing', async () => {
  const id = await subject();
  const key = randomUUID();
  const first = await request('PUT', `/v1/libraryEntries/${id}`, { state: 'planned' }, 'owner', key);
  const created = await json(first, 201);
  const before = await snapshot();
  const replay = await request('PUT', `/v1/libraryEntries/${id}`, { state: 'planned' }, 'owner', key);
  expect(replay.status).toBe(first.status);
  expect(replay.status).toBe(201);
  expect(await json(replay, 201)).toEqual(created);
  expect(await snapshot()).toEqual(before);
  expect((await json(await request('GET', `/v1/libraryEntries/${id}`))).libraryEntry.revision).toBe(1);
});

test('following pages keep their order and bind cursors to the account', async () => {
  const all = await json(await request('GET', '/v1/follows?limit=100'));
  expect(all.next).toBeNull();
  expect(all.follows.length).toBeGreaterThan(20);
  expect((await json(await request('GET', '/v1/follows'))).follows).toEqual(all.follows.slice(0, 20));
  const first = await json(await request('GET', '/v1/follows?limit=7'));
  expect(first.next).toEqual(expect.any(String));
  await problem(
    await request('GET', `/v1/follows?cursor=${encodeURIComponent(first.next)}`, undefined, 'other'),
    400,
    'invalid_cursor',
  );
  const rows = [...first.follows];
  let cursor = first.next;
  while (cursor !== null) {
    const page = await json(await request('GET', `/v1/follows?limit=7&cursor=${encodeURIComponent(cursor)}`));
    rows.push(...page.follows);
    cursor = page.next;
  }
  expect(rows).toEqual(all.follows);
  expect(rows.every((row) => row.state === 'following')).toBe(true);
});

test('following kind pages seek the selected population and bind cursors to kind and reader', async () => {
  const route = routeOf(accounts.owner)!;
  const collectionIds: string[] = [];
  for (const title of ['First followed Collection', 'Second followed Collection']) {
    const collection = await collections.insertCollection(
      db.admin,
      route,
      {
        id: newId(route),
        curatorAccountId: accounts.owner,
        title,
        description: null,
        visibility: 'public',
      },
      { time: clock().toISOString(), transactionId: newId(route) },
    );
    collectionIds.push(collection.id);
    await json(await request('PUT', `/v1/follows/${collection.id}`));
    if (collectionIds.length === 1)
      for (let index = 0; index < 12; index++) await json(await request('PUT', `/v1/follows/${await subject()}`));
  }

  const realm = (
    await json(
      await request('POST', '/v1/realms', {
        title: 'Following kind realm',
        visibility: 'public',
        contextId: GLOBAL_CONTEXT,
      }),
      201,
    )
  ).realm;
  await json(await request('PUT', `/v1/follows/${realm.realmId}`));
  for (let index = 0; index < 25; index++) await json(await request('PUT', `/v1/follows/${await subject()}`));

  await db.admin.query(
    `UPDATE library.follow SET updated_at = '2000-01-01T00:00:00Z'
     WHERE route = $1 AND account_id = $2 AND target_type = 'collection' AND target_id = ANY($3::uuid[])`,
    [route, accounts.owner, collectionIds],
  );
  const all = await json(await request('GET', '/v1/follows?limit=20'));
  expect(all.follows).toHaveLength(20);
  expect(all.follows.every((follow: { targetType: string }) => follow.targetType === 'subject')).toBe(true);
  expect(all.follows.some((follow: { targetId: string }) => collectionIds.includes(follow.targetId))).toBe(false);
  expect(all.follows.some((follow: { targetId: string }) => follow.targetId === realm.realmId)).toBe(false);

  const expectedCollectionIds = [...collectionIds].sort();
  const first = await json(await request('GET', '/v1/follows?targetType=collection&limit=1'));
  expect(first.follows[0]).toMatchObject({ targetId: expectedCollectionIds[0], targetType: 'collection' });
  expect(first.next).toEqual(expect.any(String));
  const wrongKind = await capture(db, () =>
    request('GET', `/v1/follows?targetType=subject&limit=1&cursor=${encodeURIComponent(first.next)}`),
  );
  await problem(wrongKind.value, 400, 'invalid_cursor');
  expect(
    wrongKind.capture.statements.some((statement) => /FROM (?:library\.follow|core\.partition)\b/i.test(statement)),
  ).toBe(false);
  await problem(
    await request('GET', `/v1/follows?limit=1&cursor=${encodeURIComponent(first.next)}`),
    400,
    'invalid_cursor',
  );
  await problem(
    await request(
      'GET',
      `/v1/follows?targetType=collection&limit=1&cursor=${encodeURIComponent(first.next)}`,
      undefined,
      'other',
    ),
    400,
    'invalid_cursor',
  );
  await problem(await request('GET', '/v1/follows?targetType=collection&cursor=malformed'), 400, 'invalid_cursor');
  await problem(await request('GET', '/v1/follows?targetType=unknown'), 400, 'invalid_request');

  await json(await request('DELETE', `/v1/follows/${expectedCollectionIds[1]}`));
  const afterUnfollow = await json(
    await request('GET', `/v1/follows?targetType=collection&limit=1&cursor=${encodeURIComponent(first.next)}`),
  );
  expect(afterUnfollow).toEqual({ follows: [], next: null });
  await json(await request('PUT', `/v1/follows/${expectedCollectionIds[1]}`));
  const afterRefollow = await json(
    await request('GET', `/v1/follows?targetType=collection&limit=1&cursor=${encodeURIComponent(first.next)}`),
  );
  expect(afterRefollow).toEqual({ follows: [], next: null });

  const realmPage = await json(await request('GET', '/v1/follows?targetType=realm'));
  expect(realmPage.follows).toContainEqual(expect.objectContaining({ targetId: realm.realmId, targetType: 'realm' }));
  await json(await request('DELETE', `/v1/follows/${realm.realmId}`));
  expect(await json(await request('GET', '/v1/follows?targetType=realm'))).toEqual({ follows: [], next: null });
});

test('account follows seek beyond newer Subjects and recheck live identity before showing an agent', async () => {
  const follow = (id: string) => request('PUT', `/v1/follows/${id}`, undefined, 'other');
  const read = (query: string) => request('GET', `/v1/follows?${query}`, undefined, 'other');
  async function agent(kind: 'actor' | 'organization', name: string) {
    const account = newId(0x4200);
    await db.admin.query(
      `INSERT INTO access.account(route, account_id, kind, display_name, state, transaction_id)
       VALUES ($1, $2, $3, $4, 'active', $2)`,
      [routeOf(account), account, kind, name],
    );
    const { subject } = await ensureAccountAgent(db.pool, {
      account,
      kind: kind === 'actor' ? 'person' : 'organization',
      name,
    });
    await json(await follow(subject.id));
    return { targetId: subject.id, target: { id: account, kind, displayName: name } };
  }
  const first = await agent('actor', 'First person');
  const organization = await agent('organization', 'Book club');
  const second = await agent('actor', 'Second person');
  const accountHandle = 'reader_' + randomUUID().slice(0, 8);
  await db.admin.query('UPDATE access.account SET handle=$3 WHERE route=$1 AND account_id=$2', [
    routeOf(second.target.id),
    second.target.id,
    accountHandle,
  ]);
  await json(await follow(await subject()));

  // All kinds must recognize a renamed account without borrowing the catalogue's earlier title.
  const mixed = async () => (await json(await read('view=FULL'))).follows;
  expect(await mixed()).toContainEqual(expect.objectContaining({ ...second, accountHandle }));
  const handle = 'reader_' + randomUUID().slice(0, 8);
  await db.admin.query('UPDATE access.account SET handle=$3, display_name=$4 WHERE route=$1 AND account_id=$2', [
    routeOf(second.target.id),
    second.target.id,
    handle,
    'Renamed reader',
  ]);
  const renamed = {
    targetId: second.targetId,
    target: { ...second.target, displayName: 'Renamed reader' },
    accountHandle: handle,
  };
  expect(await mixed()).toContainEqual(expect.objectContaining(renamed));
  const ownRecords = async () => (await json(await request('GET', '/v1/followRecords', undefined, 'other'))).entries;
  const publicRecords = async () =>
    (await json(await request('GET', '/v1/publicFollowRecords?accountId=' + accounts.other, undefined, 'other')))
      .entries;
  const path = '/v1/follows/' + second.targetId;
  const { transactionId } = (await json(await request('GET', path, undefined, 'other'))).follow;
  await json(await request('PATCH', path, { transactionId, audience: 'public' }, 'other'));
  expect(await publicRecords()).toEqual([
    { target: { resourceKind: 'subject', resourceId: second.targetId, title: 'Renamed reader' } },
  ]);

  const people = 'targetType=subject&accountKind=actor&view=FULL&limit=1';
  const organizations = 'targetType=subject&accountKind=organization&view=FULL';
  const page = await json(await read(people));
  expect(page.follows).toMatchObject([renamed]);
  expect(page.next).toEqual(expect.any(String));
  const next = '&cursor=' + encodeURIComponent(page.next);
  expect(await json(await read(people + next))).toMatchObject({ follows: [first], next: null });
  await problem(await read(organizations + next), 400, 'invalid_cursor');
  await problem(await read('targetType=subject' + next), 400, 'invalid_cursor');
  await problem(await read('accountKind=actor'), 400, 'invalid_request');
  await problem(await read('targetType=realm&accountKind=actor'), 400, 'invalid_request');
  await problem(await read('targetType=subject&accountKind=person'), 400, 'invalid_request');

  expect(await json(await read(organizations))).toMatchObject({ follows: [organization], next: null });
  await suspendAccount(db.admin, second.target.id);
  const withheld = (await json(await read(people))).follows;
  expect(withheld).toMatchObject([{ targetId: second.targetId, target: null }]);
  expect(withheld[0]).not.toHaveProperty('accountHandle');
  const unavailable = expect.objectContaining({ targetId: second.targetId, target: null });
  const all = await mixed();
  expect(all).toContainEqual(unavailable);
  expect(JSON.stringify(all)).not.toContain(handle);
  expect((await json(await read('targetType=subject&view=FULL'))).follows).toContainEqual(unavailable);
  expect(await ownRecords()).toContainEqual(
    expect.objectContaining({ id: second.targetId, target: null, transactionId }),
  );
  expect(await publicRecords()).toEqual([]);
  await json(await request('DELETE', `/v1/follows/${second.targetId}`, undefined, 'other'));
  expect(await json(await read(people))).toMatchObject({ follows: [first], next: null });
  expect((await json(await request('GET', path, undefined, 'other'))).follow).toMatchObject({
    targetId: second.targetId,
    state: 'unfollowed',
    reason: 'explicit',
  });
});

test('a page of 100 organization follows probes only that account kind', async () => {
  const route = routeOf(accounts.owner)!;
  const prefix = randomUUID().slice(0, 8);
  const path = '/v1/follows?targetType=subject&accountKind=organization&limit=100';
  await db.admin.query(
    `INSERT INTO library.follow
       (route, account_id, target_id, target_type, target_account_kind, state, reason, created_at, updated_at, transaction_id)
     SELECT $1, $2,
            ($3::text || '-0000-7000-8000-' || lpad(to_hex($1::int), 4, '0') || lpad(to_hex(n), 8, '0'))::uuid,
            'subject', 'organization', 'following', 'explicit', '2099-01-01T00:00:00Z', '2099-01-01T00:00:00Z',
            ($3::text || '-0000-7000-8000-' || lpad(to_hex($1::int), 4, '0') || lpad(to_hex(n), 8, '0'))::uuid
     FROM generate_series(1, 101) AS n`,
    [route, accounts.owner, prefix],
  );
  try {
    const first = await json(await request('GET', path));
    expect(first.follows).toHaveLength(100);
    expect(first.follows.every((follow: { targetId: string }) => follow.targetId.startsWith(`${prefix}-`))).toBe(true);
    expect(first.next).toEqual(expect.any(String));
    const continuation = `${path}&cursor=${encodeURIComponent(first.next)}`;
    const last = await json(await request('GET', continuation));
    expect(last.follows).toHaveLength(1);
    expect(last.follows[0].targetId.startsWith(`${prefix}-`)).toBe(true);
    expect(last.next).toBeNull();
    // Remove the one remaining candidate after issuing the frontier. Reusing
    // that same sealed deep cursor yields an authentic empty terminal page.
    await db.admin.query('DELETE FROM library.follow WHERE route=$1 AND account_id=$2 AND target_id=$3', [
      route,
      accounts.owner,
      last.follows[0].targetId,
    ]);
    expect(await json(await request('GET', continuation))).toEqual({ follows: [], next: null });
    expect((await json(await request('GET', path))).next).toBeNull();
  } finally {
    await db.admin.query(
      'DELETE FROM library.follow WHERE route = $1 AND account_id = $2 AND target_id::text LIKE $3',
      [route, accounts.owner, `${prefix}-%`],
    );
  }
}, 120_000);
