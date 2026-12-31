import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

await import('reylo/register');
const { actorFixture } = await import('../actor-side-fixture.ts');
const { createPool } = await import('../../../src/database/pool.ts');
const { configureTestReceiptKeys, testReceiptKeys } = await import('../../support/receipt-keys.ts');
const { createAccess, visibleOperations } = await import('../../../src/access/index.ts');
const { GLOBAL_CONTEXT } = await import('../../../src/access/gates/catalogue.ts');
const { parseExposure } = await import('../../../src/access/gates/declaration.ts');
const { newId, routeOf } = await import('../../../src/route/route.ts');
const { createKernel } = await import('../../../src/http/kernel.ts');
const { actionCatalogue } = await import('../../../src/http/request.ts');
const appModule = await import('../../../src/http/app.ts');

const pool = createPool(process.env.DATABASE_URL!);
const receiptKeys = testReceiptKeys();
const instant = new Date();
let now = new Date(instant);
const groups = {
  a: 'admitted_open_a',
  z: 'admitted_open_z',
  secret: 'admitted_secret',
  future: 'admitted_future',
  past: 'admitted_past',
};
const publicJourneys = ['knowledge_document.public_export', 'provider_review.list', 'realm.create', 'subject.create'];
const opened = [groups.a, groups.z, ...publicJourneys].sort();
const issuer = 'https://admitted.auth.test';
const audience = 'https://admitted.api.test';
let fixture: Awaited<ReturnType<typeof actorFixture>>;
let access: ReturnType<typeof createAccess>;
let kernel: ReturnType<typeof createKernel>;
let keys: Awaited<ReturnType<typeof generateKeyPair>>;
let ordinaryId: string;
let delegatedRequest: string;

async function bearer(
  accountId: string,
  requestedBy?: string,
  scopes = ['exposure:read', 'fixture:read'],
): Promise<string> {
  const iat = Math.floor(instant.getTime() / 1000) - 1;
  return new SignJWT({
    client_id: 'admitted-groups',
    scope: scopes.join(' '),
    authn_epoch: 1,
    auth_time: iat,
    amr: ['pwd'],
    ...(requestedBy ? { requested_by: requestedBy } : {}),
  })
    .setProtectedHeader({ alg: 'ES256', kid: 'admitted-key', typ: 'at+jwt' })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject(accountId)
    .setIssuedAt(iat)
    .setExpirationTime(iat + 300)
    .sign(keys.privateKey);
}

async function grant(accountId: string, action: string, resource = GLOBAL_CONTEXT): Promise<void> {
  await pool.query(
    `INSERT INTO access.resource_grant
       (route, resource_id, subject_id, action, valid, transaction_id)
     VALUES ($1, $2, $3, $4, '(,)', $5)`,
    [resource.route, resource.id, accountId, action, fixture.transactionId],
  );
}

function mountedGroups(): string[] {
  return [
    ...new Set(
      kernel.routes.flatMap((route) => {
        if (route.hooks?.detail?.hide === true) return [];
        const exposure = parseExposure(route.hooks?.detail);
        return exposure.kind === 'gate' ? [exposure.group] : [];
      }),
    ),
  ].sort();
}

async function read(token?: string, scopedOperations: readonly string[] = []): Promise<string[]> {
  const response = await kernel.handle(
    new Request('http://kernel.test/v1/platform/exposure', {
      ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}),
    }),
  );
  const text = await response.text();
  expect(response.status, text).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  const body = JSON.parse(text) as { admitted: string[] };
  expect(Object.keys(body)).toEqual(['admitted']);
  expect(body.admitted).toEqual([...new Set(body.admitted)].sort());
  const viewer = token
    ? await access.authenticate(token, { pool, deadline: Date.now() + 15_000 })
    : { kind: 'anonymous' as const };
  const visible = await visibleOperations({
    viewer,
    pool,
    access,
    routes: kernel.routes,
    deadline: Date.now() + 15_000,
    clock: () => new Date(now),
  });
  const visibleGroups = visible.flatMap(({ exposure, requiredExposures }) =>
    (requiredExposures ?? [exposure]).flatMap((token) => (token.startsWith('gate:') ? [token.slice(5)] : [])),
  );
  const journeys = visible.flatMap(({ operationId }) =>
    ['commerce_sale.list', ...publicJourneys].includes(operationId) ? [operationId] : [],
  );
  expect(body.admitted).toEqual([...new Set([...visibleGroups, ...journeys, ...scopedOperations])].sort());
  for (const group of mountedGroups().filter((group) => !body.admitted.includes(group))) {
    expect(text).not.toContain(group);
  }
  return body.admitted;
}

beforeAll(async () => {
  configureTestReceiptKeys(pool);
  fixture = await actorFixture(pool);
  ordinaryId = newId(0x1234);
  await fixture.account(ordinaryId);
  const principalRoute = routeOf(fixture.principalId)!;
  const requestId = newId(principalRoute);
  await pool.query(
    `INSERT INTO access.principal_assignment
       (route, principal_id, creator_principal_id, request_id, assigned_actor_id, valid, transaction_id)
     VALUES ($1, $2, $2, $3, $4, '(,)', $5)`,
    [principalRoute, fixture.principalId, requestId, fixture.actorId, fixture.transactionId],
  );
  delegatedRequest = `urn:rezics:request:${fixture.principalId}:${requestId}`;
  keys = await generateKeyPair('ES256', { extractable: true });
  const jwk = { ...(await exportJWK(keys.publicKey)), kid: 'admitted-key' };
  const original = appModule.createApp;
  const composition = spyOn(appModule, 'createApp').mockImplementation((dependencies) => {
    const app = original(dependencies);
    for (const [index, group] of [...Object.values(groups), groups.a].entries()) {
      const detail = {
        operationId: `fixture.${group}_${String.fromCharCode(97 + index)}`,
        'x-action': 'fixture:read',
        'x-exposure': `gate:${group}`,
        security: [{ bearerAuth: [] }, {}],
      };
      app.get(`/v1/admitted-fixture/${group}/${app.routes.length}`, { detail }, () => ({ ok: true }));
    }
    const hidden = { hide: true, 'x-exposure': 'gate:admitted_hidden' };
    app.get(
      '/v1/admitted-hidden',
      {
        detail: hidden,
      },
      () => ({ ok: true }),
    );
    return app;
  });
  try {
    kernel = createKernel({
      pool,
      routeKey: new Uint8Array(32).fill(107),
      receiptKeys,
      clock: () => new Date(now),
      access: (config) => {
        access = createAccess({
          ...config,
          auth: {
            issuer,
            audience,
            jwksUrl: `${issuer}/jwks`,
            fetch: async () => Response.json({ keys: [jwk] }),
          },
        });
        return access;
      },
    });
  } finally {
    composition.mockRestore();
  }
  // The authenticator is lazily composed by the HTTP request stage.
  const earlier = new Date(instant.getTime() - 60_000).toISOString();
  for (const [group, start, end] of [
    [groups.a, instant.toISOString(), null],
    [groups.z, earlier, null],
    [groups.future, new Date(instant.getTime() + 1).toISOString(), null],
    [groups.past, earlier, instant.toISOString()],
    ['admitted_unmounted', earlier, null],
    ['admitted_hidden', earlier, null],
  ]) {
    await pool.query(
      `INSERT INTO access.exposure_opening ("group", valid, transaction_id)
       VALUES ($1, tstzrange($2::timestamptz, $3::timestamptz, '[)'), $4)`,
      [group, start, end, fixture.transactionId],
    );
  }
});

afterAll(async () => {
  await pool.end();
});

test('an anonymous caller sees the mounted groups open at T and public journey markers', async () => {
  expect(await read()).toEqual(opened);
  now = new Date(instant.getTime() - 1);
  try {
    expect(await read()).toEqual([groups.z, groups.past, ...publicJourneys].sort());
  } finally {
    now = new Date(instant);
  }
});

test('an account holding gate:<group> or gate:any on the Global Context also sees that closed group', async () => {
  await grant(fixture.actorId, `gate:${groups.secret}`);
  await grant(fixture.principalId, 'gate:any');
  await grant(ordinaryId, `gate:${groups.secret}`, fixture.resource);
  expect(await read(await bearer(fixture.actorId))).toEqual([...opened, groups.secret].sort());
  expect(await read(await bearer(fixture.actorId, undefined, ['exposure:read']))).toEqual(opened);
  const fixtureGroups = [...Object.values(groups), ...publicJourneys];
  expect(await read(await bearer(fixture.principalId))).toEqual(fixtureGroups.sort());
  expect(await read(await bearer(ordinaryId))).toEqual(opened);
});

test('a delegated caller sees a closed group only when actor and principal both hold the gate', async () => {
  const token = await bearer(fixture.actorId, delegatedRequest);
  expect(await read(token)).toEqual(opened);
  await grant(fixture.principalId, `gate:${groups.secret}`);
  expect(await read(token)).toEqual([...opened, groups.secret].sort());
  await pool.query('DELETE FROM access.resource_grant WHERE subject_id = $1 AND action = $2', [
    fixture.actorId,
    `gate:${groups.secret}`,
  ]);
  expect(await read(token)).toEqual(opened);
});

test('a closed group nobody admits this caller to is absent and its name never appears in the response', async () => {
  expect(await read(await bearer(ordinaryId))).toEqual(opened);
});

test('the answer agrees with visibleOperations for the same viewer and clock', async () => {
  for (const token of [undefined, await bearer(ordinaryId), await bearer(fixture.principalId)]) await read(token);
});

const ownerKnowledgeReadOperations = [
  'knowledge_document.backlinks',
  'knowledge_document.compare',
  'knowledge_document.history',
  'knowledge_document.lifecycle',
  'knowledge_document.own_export',
  'knowledge_document.private_read',
  'knowledge_memo.history',
  'knowledge_memo.list',
  'knowledge_memo.read',
  'knowledge_memo.search',
  'knowledge_memo.views',
  'knowledge_notebook.metadata',
  'knowledge_notebook.outline',
  'knowledge_notebook.owned_list',
  'knowledge_notebook.search',
  'knowledge_notebook.structure_history',
  'knowledge_notebook.trash_list',
  'knowledge_table.list',
  'knowledge_table.read',
];

test('Knowledge controls receive only the mounted operations for the current Account scopes', async () => {
  const readOnly = await bearer(ordinaryId, undefined, ['exposure:read', 'account:read']);
  const writeOnly = await bearer(ordinaryId, undefined, ['exposure:read', 'account:update']);
  await read(readOnly, ownerKnowledgeReadOperations);
  await read(writeOnly, [
    'knowledge_document.copy',
    'knowledge_document.create',
    'knowledge_document.publication_preview',
    'knowledge_document.restore',
    'knowledge_document.revise',
    'knowledge_document.select_publication',
    'knowledge_document.trash',
    'knowledge_memo.create',
    'knowledge_memo.replace_views',
    'knowledge_memo.restore',
    'knowledge_memo.revise',
    'knowledge_memo.trash',
    'knowledge_notebook.create',
    'knowledge_notebook.move_placement',
    'knowledge_notebook.rename',
    'knowledge_table.create',
    'knowledge_table.delete',
    'knowledge_table.rename',
    'knowledge_table.revise',
  ]);
});

test('Knowledge collaboration distinguishes the platform grant from the exact reading and editing scopes', async () => {
  const gate = 'knowledge_collaboration';
  const readScope = 'knowledge_notebook:read';
  const reviseScope = 'knowledge_notebook:revise';
  const readOperations = [
    'knowledge_notebook.collaboration',
    'knowledge_notebook.collaboration_outline',
    'knowledge_document.collaboration_read',
  ];
  const editOperations = ['knowledge_document.collaboration_compare', 'knowledge_document.collaboration_revise'];
  const readOnly = await bearer(ordinaryId, undefined, ['exposure:read', readScope]);
  const reviseOnly = await bearer(ordinaryId, undefined, ['exposure:read', reviseScope]);
  const rosterAndRevise = await bearer(ordinaryId, undefined, ['exposure:read', 'account:read', reviseScope]);
  const both = await bearer(ordinaryId, undefined, ['exposure:read', readScope, reviseScope]);

  expect(await read(both)).not.toContain(gate);
  await grant(ordinaryId, `gate:${gate}`);
  try {
    expect(await read(readOnly, readOperations)).toContain(gate);
    expect(await read(reviseOnly)).not.toContain(gate);
    expect(
      await read(rosterAndRevise, [...ownerKnowledgeReadOperations, 'knowledge_notebook.collaborators']),
    ).toContain(gate);
    expect(await read(both, [...readOperations, ...editOperations])).toContain(gate);
  } finally {
    await pool.query(
      'DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND action=$4',
      [GLOBAL_CONTEXT.route, GLOBAL_CONTEXT.id, ordinaryId, `gate:${gate}`],
    );
  }
});

test('private Realm controls require the exact operation, its full scope set and the matching gate', async () => {
  const account = newId(0x1234);
  await fixture.account(account);
  const discussion = 'realm_discussion_classification';
  const books = 'realm_book_labels';
  const readDiscussion = 'realm:read_discussion_classifications';
  const readBooks = 'realm:read_book_labels';
  const markers = async (scopes: string[], expected: string[] = []) =>
    read(await bearer(account, undefined, ['exposure:read', ...scopes]), expected);

  await grant(account, `gate:${discussion}`);
  const oneGrant = await markers(
    ['realm:read', readDiscussion, readBooks],
    [
      'realm.discussion_subjects',
      'realm.discussion_classifications',
      'realm.discussion_links',
      'realm.discussion_search',
    ],
  );
  expect(oneGrant).toContain(discussion);
  expect(oneGrant).not.toContain(books);

  await grant(account, `gate:${books}`);
  const incomplete = await markers([readDiscussion, readBooks, 'thread:classify', 'realm:manage']);
  expect(incomplete).not.toContain(discussion);
  expect(incomplete).not.toContain(books);
  await markers(['realm:read']);
  await markers(['realm:read', readBooks], ['realm.book_labels']);
  await markers(['realm:read', 'thread:classify'], ['realm.discussion_classifications_set']);
  await markers(
    ['realm:read', 'realm:manage'],
    ['realm.discussion_fields_set', 'realm.discussion_links_set', 'realm.decide_book_label'],
  );
});

test('Interactive Post discovery needs the direct audience key and each independent grant for both identities', async () => {
  const wildcard = newId(0x1234);
  await fixture.account(wildcard);
  const scopes = ['exposure:read', 'post:read', 'post:revise', 'moderation:takedown'];
  await grant(wildcard, 'gate:any');
  expect(await read(await bearer(wildcard, undefined, scopes))).not.toContain('interactive_post_read');

  const token = await bearer(fixture.actorId, delegatedRequest, scopes);
  const restricted = await bearer(fixture.actorId, delegatedRequest, ['exposure:read', 'post:read']);
  const owner = await bearer(fixture.actorId, undefined, [...scopes, 'account:read']);
  const text = ['interactive_post.list', 'interactive_post.inspect', 'interactive_post.source'];
  const execution = [...text, 'interactive_post.admission'];
  // Cancellation and withdrawal remain hidden without the additional account:read scope.
  const author = ['begin', 'append', 'seal', 'status', 'uploads', 'submit'].map((name) => `interactive_post.${name}`);
  const gates = ['read', 'run', 'author', 'review'];
  const action = (name: string) => `gate:interactive_post_${name}`;
  const remove = async (accountId: string, name: string) => {
    await pool.query(
      'DELETE FROM access.resource_grant WHERE route=0 AND resource_id=$1 AND subject_id=$2 AND action=$3',
      [GLOBAL_CONTEXT.id, accountId, action(name)],
    );
  };
  try {
    for (const name of gates) await grant(fixture.actorId, action(name));
    await read(owner, [
      ...ownerKnowledgeReadOperations,
      ...execution,
      ...author,
      'interactive_post.cancel',
      'interactive_post.withdraw',
      'interactive_post.cover',
      'interactive_post.decide',
    ]);
    expect(await read(token)).not.toContain('interactive_post_read');
    await grant(fixture.principalId, action('read'));
    expect(await read(token, text)).not.toContain('interactive_post_run');
    await grant(fixture.principalId, action('run'));
    expect(await read(token, execution)).toContain('interactive_post_run');
    await grant(fixture.principalId, action('author'));
    await grant(fixture.principalId, action('review'));
    await read(restricted, execution);
    await read(token, [...execution, ...author, 'interactive_post.cover', 'interactive_post.decide']);
    await remove(fixture.actorId, 'run');
    await read(token, [...text, ...author, 'interactive_post.cover', 'interactive_post.decide']);
    await remove(fixture.principalId, 'read');
    expect(await read(token)).not.toContain('interactive_post_read');
  } finally {
    await pool.query(
      'DELETE FROM access.resource_grant WHERE route=0 AND resource_id=$1 AND subject_id=ANY($2::uuid[]) AND action=ANY($3::text[])',
      [GLOBAL_CONTEXT.id, [fixture.actorId, fixture.principalId], gates.map(action)],
    );
  }
});

test('A current Global denial blocks pilot notifications even while the direct grant remains', async () => {
  const { interactivePostNoticeAdmission, interactivePostNoticeStanding } =
    await import('../../../src/access/content-adapter.ts');
  const accountId = newId(0x1234);
  await fixture.account(accountId);
  const token = await bearer(accountId, undefined, ['exposure:read', 'post:read']);
  const standing = () => interactivePostNoticeStanding(access, pool, accountId, Date.now() + 15_000);
  await grant(accountId, 'gate:interactive_post_read');
  await read(token, ['interactive_post.list', 'interactive_post.inspect', 'interactive_post.source']);
  expect(await standing()).toBe(true);
  await pool.query(
    `INSERT INTO access.resource_denial (route, resource_id, subject_id, action, reason, valid, transaction_id)
     VALUES (0, $1, $2, 'gate:interactive_post_read', 'resource', '(,)', $3)`,
    [GLOBAL_CONTEXT.id, accountId, fixture.transactionId],
  );
  expect(await interactivePostNoticeAdmission(pool, accountId, now)).toBe(true);
  expect(await standing()).toBe(false);
  expect(await read(token)).not.toContain('interactive_post_read');
});

test('An open Library advertises only the exact control operations covered by each credential', async () => {
  const readOnly = await bearer(ordinaryId, undefined, ['exposure:read', 'library_entry:read', 'library_entry:list']);
  const writeOnly = await bearer(ordinaryId, undefined, ['exposure:read', 'library_entry:update']);
  const deleteOnly = await bearer(ordinaryId, undefined, ['exposure:read', 'library_entry:delete']);
  await read(readOnly);
  await read(writeOnly);
  await read(deleteOnly);

  const opens = new Date(instant.getTime() + 2);
  await pool.query(
    `INSERT INTO access.exposure_opening ("group", valid, transaction_id)
     VALUES ('personal_library', tstzrange($1::timestamptz, NULL, '[)'), $2)`,
    [opens.toISOString(), fixture.transactionId],
  );
  now = opens;
  try {
    await read();
    await read(await bearer(ordinaryId, undefined, ['exposure:read']));
    const readOperations = [
      'library_operation.get',
      'library_operation.outcomes',
      'library_entry_annotation_correction.read',
      'library_label.assignment_list',
      'library_label.list',
      'library_entry_state_history.list',
      'library_entry_state_history.review',
    ];
    const writeOperations = [
      'library_operation.preview',
      'library_operation.confirm',
      'library_operation.cancel',
      'library_entry.restore',
      'library_entry_state_history.restore',
      'library_label.assign',
      'library_label.create',
      'library_label.delete',
      'library_label.rename',
      'library_label.unassign',
    ];
    await read(readOnly, readOperations);
    await read(deleteOnly, ['library_entry.delete']);
    await read(writeOnly, writeOperations);
    // An ordinary Library credential cannot open the question editor and needs no rating scope.
    const questions = await bearer(ordinaryId, undefined, ['exposure:read', 'rating:vote']);
    await read(questions, [
      'rating.personal_directory',
      'rating.personal_answers',
      'rating.personal_questions',
      'rating.personal_question_create',
      'rating.personal_question_lifecycle',
      'rating.personal_answer_set',
    ]);
    const all = await bearer(ordinaryId, undefined, [
      'exposure:read',
      'library_entry:list',
      'library_entry:read',
      'library_entry:update',
    ]);
    await read(all, [
      ...readOperations,
      ...writeOperations,
      'library_entry_annotation_correction.create',
      'library_entry_annotation_correction.confirm_item',
      'library_entry_annotation_correction.cancel',
    ]);
  } finally {
    now = new Date(instant);
  }
});

test('the response is no-store and declares public optional authentication with a read action', async () => {
  await read();
  const route = kernel.routes.find((route) => route.method === 'GET' && route.path === '/v1/platform/exposure');
  expect(route?.hooks?.detail).toMatchObject({
    operationId: 'exposure.read',
    'x-exposure': 'public',
    'x-action': 'exposure:read',
    security: [{ bearerAuth: [] }, {}],
  });
  expect(actionCatalogue(kernel).get('exposure:read')).toMatchObject({ anonymous: true });
  const invalid = await kernel.handle(
    new Request('http://kernel.test/v1/platform/exposure', {
      headers: { authorization: 'Bearer invalid' },
    }),
  );
  expect(invalid.status).toBe(401);
});
