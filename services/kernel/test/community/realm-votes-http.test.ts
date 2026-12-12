import { openRealmHost, type RealmHost, type Person } from './support/realm-registration.ts';
import { realmRequests, grantPlatform } from './support/realm-http.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';

let system: RealmHost;
let governance: Person;
let contextAuthor: Person;
let reader: Person;
let manager: Person;
let refuser: Person;
let outsider: Person;
let classificationContext: { id: string };

type Realm = {
  realmId: string;
  state: string;
  visibility: string;
  contextId: string;
  headRevisionId: string;
  createdAt: string;
  creator: string;
  predecessor: string | null;
  title: string;
  summary: string;
  revisionCreatedAt: string;
  author: string;
  votes: Record<string, number>;
};

const call = realmRequests(() => system.kernel, 'raw');

const grant = (accountId: string, actions: string[]) => grantPlatform(call, governance.bearer, accountId, actions);

function realmInput(title: string, votes?: Record<string, number>) {
  return {
    title,
    summary: `${title} summary`,
    visibility: 'public' as const,
    contextId: classificationContext.id,
    ...(votes === undefined ? {} : { votes }),
  };
}

async function snapshot() {
  const result = await system.admin.query(`SELECT
    (SELECT count(*)::integer FROM community.realm) AS realms,
    (SELECT count(*)::integer FROM community.realm_revision) AS revisions,
    (SELECT count(*)::integer FROM access.resource_initialization) AS initialized,
    (SELECT count(*)::integer FROM access.resource_role_grant) AS roles,
    (SELECT count(*)::integer FROM access.resource_grant) AS grants,
    (SELECT count(*)::integer FROM core.receipt) AS receipts,
    (SELECT count(*)::integer FROM core.outbox) AS events,
    (SELECT count(*)::integer FROM editorial.write_basis) AS bases,
    (SELECT coalesce(sum(position), 0)::text FROM core.partition) AS position`);
  return result.rows[0];
}

async function storedVotes(realmId: string, revisionId: string) {
  const realm = await system.admin.query<{ votes: unknown }>(`SELECT votes FROM community.realm WHERE realm_id = $1`, [
    realmId,
  ]);
  const revision = await system.admin.query<{ votes: unknown }>(
    `SELECT votes FROM community.realm_revision WHERE revision_id = $1`,
    [revisionId],
  );
  return { realm: realm.rows[0]?.votes, revision: revision.rows[0]?.votes };
}

beforeAll(async () => {
  system = await openRealmHost({ name: 'realm-votes-http', domain: 'realm-votes-http', key: 96 });
  governance = await system.person('votes_http_governance');
  contextAuthor = await system.person('votes_http_context');
  reader = await system.person('votes_http_reader');
  manager = await system.person('votes_http_manager');
  refuser = await system.person('votes_http_refuser');
  outsider = await system.person('votes_http_outsider');
  await system.bootstrap(governance.accountId);
  await grant(contextAuthor.accountId, ['context:create']);
  const context = await call('POST', '/v1/contexts', {
    bearer: contextAuthor.bearer,
    key: crypto.randomUUID(),
    body: { labels: { en: 'Realm vote classification' } },
  });
  expect(context.response.status).toBe(201);
  classificationContext = (context.value as { context: { id: string } }).context;
}, 120_000);

afterAll(() => system?.close());

test.serial('a Realm read returns its votes', async () => {
  await grant(reader.accountId, ['realm:create']);
  const created = await call('POST', '/v1/realms', {
    bearer: reader.bearer,
    key: crypto.randomUUID(),
    body: realmInput('Readable Realm'),
  });
  expect(created.response.status).toBe(201);
  const realm = created.value.realm as Realm;
  expect(realm.votes).toEqual({ upvote: 1, downvote: -1 });
  expect(created.response.headers.get('etag')).toBe(JSON.stringify(realm.headRevisionId));
  expect(await storedVotes(realm.realmId, realm.headRevisionId)).toEqual({
    realm: { upvote: 1, downvote: -1 },
    revision: { upvote: 1, downvote: -1 },
  });

  const owner = await call('GET', `/v1/realms/${realm.realmId}`, { bearer: reader.bearer });
  expect(owner.response.status).toBe(200);
  expect(owner.value).toEqual({ realm });
  expect(owner.response.headers.get('etag')).toBe(JSON.stringify(realm.headRevisionId));

  const anonymous = await call('GET', `/v1/realms/${realm.realmId}`);
  expect(anonymous.response.status).toBe(200);
  expect(anonymous.value).toEqual({
    realm: {
      realmId: realm.realmId,

      state: realm.state,
      visibility: realm.visibility,
      contextId: realm.contextId,
      address: null,
      claimEligibleAt: null,
      governanceReadOnly: false,
      orphanedAt: null,
      ownershipState: 'owned',
      presentation: { avatarMediaId: null, bannerMediaId: null, rules: null },
      headRevisionId: realm.headRevisionId,
      createdAt: realm.createdAt,
      creator: realm.creator,
      predecessor: realm.predecessor,
      title: realm.title,
      summary: realm.summary,
      revisionCreatedAt: realm.revisionCreatedAt,
      author: realm.author,
      votes: { upvote: 1, downvote: -1 },
    },
  });
});

test.serial(
  'a Realm manager sets votes at creation and changes them through the Realm update with If-Match, as a new revision',
  async () => {
    await grant(manager.accountId, ['realm:create']);
    const created = await call('POST', '/v1/realms', {
      bearer: manager.bearer,
      key: crypto.randomUUID(),
      body: realmInput('Managed Realm', { like: 1, sad: -1 }),
    });
    expect(created.response.status).toBe(201);
    const realm = created.value.realm as Realm;
    expect(realm.votes).toEqual({ like: 1, sad: -1 });
    expect(realm.predecessor).toBeNull();
    expect(await storedVotes(realm.realmId, realm.headRevisionId)).toEqual({
      realm: { like: 1, sad: -1 },
      revision: { like: 1, sad: -1 },
    });
    const createdEvent = await system.admin.query<{ data: unknown }>(
      `SELECT data FROM core.outbox WHERE subject = $1 AND type = 'com.rezics.community.realm.created.v1'`,
      [realm.realmId],
    );
    expect(createdEvent.rows.map((row) => row.data)).toEqual([
      { realmId: realm.realmId, revisionId: realm.headRevisionId },
    ]);

    const changed = await call('PATCH', `/v1/realms/${realm.realmId}`, {
      bearer: manager.bearer,
      key: crypto.randomUUID(),
      headers: { 'if-match': JSON.stringify(realm.headRevisionId) },
      body: { votes: { upvote: -1, downvote: 1, insightful: 1 } },
    });
    expect(changed.response.status).toBe(200);
    const next = changed.value.realm as Realm;
    expect(next.headRevisionId).not.toBe(realm.headRevisionId);
    expect(next.predecessor).toBe(realm.headRevisionId);
    expect(next.title).toBe(realm.title);
    expect(next.summary).toBe(realm.summary);
    expect(next.votes).toEqual({ upvote: -1, downvote: 1, insightful: 1 });
    expect(changed.response.headers.get('etag')).toBe(JSON.stringify(next.headRevisionId));
    expect(await storedVotes(realm.realmId, realm.headRevisionId)).toEqual({
      realm: { upvote: -1, downvote: 1, insightful: 1 },
      revision: { like: 1, sad: -1 },
    });
    expect(await storedVotes(realm.realmId, next.headRevisionId)).toEqual({
      realm: { upvote: -1, downvote: 1, insightful: 1 },
      revision: { upvote: -1, downvote: 1, insightful: 1 },
    });

    const kept = await call('PATCH', `/v1/realms/${realm.realmId}`, {
      bearer: manager.bearer,
      key: crypto.randomUUID(),
      headers: { 'if-match': JSON.stringify(next.headRevisionId) },
      body: { summary: 'Votes stay on the new head' },
    });
    expect(kept.response.status).toBe(200);
    const carried = kept.value.realm as Realm;
    expect(carried.headRevisionId).not.toBe(next.headRevisionId);
    expect(carried.predecessor).toBe(next.headRevisionId);
    expect(carried.summary).toBe('Votes stay on the new head');
    expect(carried.votes).toEqual({ upvote: -1, downvote: 1, insightful: 1 });
    expect(await storedVotes(realm.realmId, carried.headRevisionId)).toEqual({
      realm: { upvote: -1, downvote: 1, insightful: 1 },
      revision: { upvote: -1, downvote: 1, insightful: 1 },
    });

    const read = await call('GET', `/v1/realms/${realm.realmId}`, { bearer: manager.bearer });
    expect(read.response.status).toBe(200);
    expect(read.value).toEqual({ realm: carried });

    const updated = await system.admin.query<{ data: unknown }>(
      `SELECT data FROM core.outbox
       WHERE subject = $1 AND type = 'com.rezics.community.realm.updated.v1'
       ORDER BY position, event_seq`,
      [realm.realmId],
    );
    expect(updated.rows.map((row) => row.data)).toEqual([
      { realmId: realm.realmId, revisionId: next.headRevisionId },
      { realmId: realm.realmId, revisionId: carried.headRevisionId },
    ]);
  },
);

test.serial('invalid vote maps are refused and a non-manager cannot change them', async () => {
  await grant(refuser.accountId, ['realm:create']);
  const invalid = [
    [],
    null,
    'upvote',
    1,
    true,
    { nope: 1 },
    { upvote: 0 },
    { upvote: 2 },
    { upvote: -2 },
    { upvote: 1.5 },
    { upvote: '1' },
    { upvote: true },
    { upvote: { weight: 1 } },
    { Upvote: 1 },
    { upvote: 1, extra: -1 },
  ];
  for (const votes of invalid) {
    const before = await snapshot();
    const refused = await call('POST', '/v1/realms', {
      bearer: refuser.bearer,
      key: crypto.randomUUID(),
      body: { ...realmInput('Refused Realm'), votes },
    });
    expect(refused.response.status).toBe(400);
    expect(refused.value).toMatchObject({ code: 'invalid_request', status: 400, effect_status: 'not_applied' });
    expect(refused.value).not.toHaveProperty('realm');
    expect(await snapshot()).toEqual(before);
  }

  const created = await call('POST', '/v1/realms', {
    bearer: refuser.bearer,
    key: crypto.randomUUID(),
    body: realmInput('Refusable Realm', { like: 1 }),
  });
  expect(created.response.status).toBe(201);
  const realm = created.value.realm as Realm;
  expect(realm.votes).toEqual({ like: 1 });

  for (const votes of invalid) {
    const before = await snapshot();
    const refused = await call('PATCH', `/v1/realms/${realm.realmId}`, {
      bearer: refuser.bearer,
      key: crypto.randomUUID(),
      headers: { 'if-match': JSON.stringify(realm.headRevisionId) },
      body: { votes },
    });
    expect(refused.response.status).toBe(400);
    expect(refused.value).toMatchObject({ code: 'invalid_request', status: 400, effect_status: 'not_applied' });
    expect(refused.value).not.toHaveProperty('realm');
    expect(await snapshot()).toEqual(before);
  }

  const before = await snapshot();
  const denied = await call('PATCH', `/v1/realms/${realm.realmId}`, {
    bearer: outsider.bearer,
    key: crypto.randomUUID(),
    headers: { 'if-match': JSON.stringify(realm.headRevisionId) },
    body: { votes: { insightful: -1 } },
  });
  expect(denied.response.status).toBe(403);
  expect(denied.value).toMatchObject({ code: 'forbidden', effect_status: 'not_applied' });
  expect(denied.value).not.toHaveProperty('realm');
  expect(await snapshot()).toEqual(before);

  const read = await call('GET', `/v1/realms/${realm.realmId}`, { bearer: refuser.bearer });
  expect(read.response.status).toBe(200);
  expect((read.value.realm as Realm).headRevisionId).toBe(realm.headRevisionId);
  expect((read.value.realm as Realm).votes).toEqual({ like: 1 });
});
