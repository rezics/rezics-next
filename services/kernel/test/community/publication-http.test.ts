import { openRealmHost, type RealmHost, type Person } from './support/realm-registration.ts';
import { realmRequests, grantPlatform } from './support/realm-http.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { newId, routeOf } from '../../src/route/route.ts';

let system: RealmHost;
let governance: Person;
let owner: Person;
let unrelated: Person;
let moderator: Person;
let classificationContext: { id: string; kind: string; labels: Record<string, string> };

type Realm = { realmId: string; headRevisionId: string };
type Head = {
  realmId: string;
  subjectId: string;
  publicationId: string;
  verdict: string;
  subjectRevisionId: null;
  publishedAt: string;
};

const call = realmRequests(() => system.kernel, 'body');

const grant = (accountId: string, actions: string[]) => grantPlatform(call, governance.bearer, accountId, actions);

async function createRealm(
  visibility: 'public' | 'protected',
  contextId = classificationContext.id,
  title = `${visibility} Realm`,
) {
  return call('POST', '/v1/realms', {
    bearer: owner.bearer,
    key: crypto.randomUUID(),
    body: { title, summary: `${title} summary`, visibility, contextId },
  });
}

async function snapshot() {
  const result = await system.admin.query(`SELECT
    (SELECT count(*)::integer FROM community.publication) AS records,
    (SELECT jsonb_agg(p ORDER BY route, publication_id) FROM community.publication p) AS publications,
    (SELECT jsonb_agg(h ORDER BY realm_id, subject_id) FROM community.publication_head h) AS heads,
    (SELECT jsonb_agg(r ORDER BY route, realm_id) FROM community.realm r) AS realms,
    (SELECT count(*)::integer FROM community.realm_revision) AS revisions,
    (SELECT count(*)::integer FROM access.resource_initialization) AS initialized,
    (SELECT count(*)::integer FROM access.resource_role_grant) AS roles,
    (SELECT count(*)::integer FROM access.resource_grant) AS grants,
    (SELECT count(*)::integer FROM core.receipt) AS receipts,
    (SELECT count(*)::integer FROM core.outbox) AS events,
    (SELECT coalesce(sum(position), 0)::text FROM core.partition) AS position`);
  return result.rows[0];
}

async function accessSnapshot() {
  const result = await system.admin.query(`SELECT
    (SELECT jsonb_agg(g ORDER BY route, resource_id, subject_id, grant_role) FROM access.resource_role_grant g) AS roles,
    (SELECT jsonb_agg(g ORDER BY route, resource_id, subject_id, action) FROM access.resource_grant g) AS grants,
    (SELECT jsonb_agg(g ORDER BY route, resource_id) FROM access.resource_initialization g) AS initialized`);
  return result.rows[0];
}

async function subject() {
  const result = await call('POST', '/v1/subjects', {
    bearer: owner.bearer,
    key: crypto.randomUUID(),
    body: { type: 'schema:Book', labels: { en: 'Published book' } },
  });
  expect(result.response.status).toBe(201);
  return (result.value.subject as { id: string }).id;
}

async function fixture(visibility: 'public' | 'protected' = 'public') {
  const created = await createRealm(visibility);
  expect(created.response.status).toBe(201);
  const realm = created.value.realm as Realm;
  return { realm, subjectId: await subject(), path: `/v1/realms/${realm.realmId}/publications` };
}

async function grantModerator(realm: Realm, accountId = moderator.accountId) {
  const body = {
    resource: { route: routeOf(realm.realmId)!, id: realm.realmId },
    subject: { kind: 'account', id: accountId },
    role: 'community.realm.moderator',
    valid: '(,)',
  };
  const result = await call('POST', '/v1/roleGrants', {
    bearer: owner.bearer,
    key: crypto.randomUUID(),
    body,
  });
  expect(result.response.status).toBe(201);
  expect(result.value).toEqual({ grant: body });
}

function withoutRequest(value: Record<string, unknown>) {
  const { request_id: _requestId, ...rest } = value;
  return rest;
}

beforeAll(async () => {
  system = await openRealmHost({ name: 'publication-http', domain: 'publication', key: 93 });
  governance = await system.person('publication_governance');
  owner = await system.person('publication_owner');
  unrelated = await system.person('publication_unrelated');
  moderator = await system.person('publication_moderator');
  await system.bootstrap(governance.accountId);
  await grant(owner.accountId, ['context:create', 'realm:create', 'subject:create']);
  const context = await call('POST', '/v1/contexts', {
    bearer: owner.bearer,
    key: crypto.randomUUID(),
    body: { labels: { en: 'Publication classification' } },
  });
  expect(context.response.status).toBe(201);
  classificationContext = context.value.context as typeof classificationContext;
}, 60_000);

afterAll(() => system?.close());

test.serial('a Realm moderator publishes a subject, and anonymous lists and reads it in a public Realm', async () => {
  const f = await fixture();
  await grantModerator(f.realm);
  const ids = [f.subjectId, await subject(), await subject()];
  const before = await accessSnapshot();
  const heads: Head[] = [];
  for (const subjectId of ids) {
    const key = crypto.randomUUID();
    const created = await call('POST', f.path, { bearer: moderator.bearer, key, body: { subjectId } });
    expect(created.response.status).toBe(201);
    const head = created.value.publication as Head;
    expect(head).toEqual({
      realmId: f.realm.realmId,
      subjectId,
      publicationId: expect.any(String),
      verdict: 'adopt',
      subjectRevisionId: null,
      publishedAt: expect.any(String),
    });
    expect(created.response.headers.get('etag')).toBe(JSON.stringify(head.publicationId));
    expect(created.response.headers.get('location')).toBe(`${f.path}/${subjectId}`);
    const replay = await call('POST', f.path, { bearer: moderator.bearer, key, body: { subjectId } });
    expect(replay.response.status).toBe(201);
    expect(replay.value).toEqual(created.value);
    heads.push(head);
    const read = await call('GET', `${f.path}/${subjectId}`);
    expect(read.response.status).toBe(200);
    expect(read.value).toEqual({ publication: head });
    expect(read.response.headers.get('etag')).toBe(JSON.stringify(head.publicationId));
  }
  expect(await accessSnapshot()).toEqual(before);
  const first = await call('GET', `${f.path}?limit=2`);
  expect(first.response.status).toBe(200);
  expect(first.value.items).toHaveLength(2);
  expect(first.value.next).toBeString();
  const second = await call('GET', `${f.path}?limit=2&cursor=${encodeURIComponent(first.value.next as string)}`);
  expect(second.response.status).toBe(200);
  expect(second.value.items).toHaveLength(1);
  expect(second.value.next).toBeNull();
  const items = [...(first.value.items as Head[]), ...(second.value.items as Head[])];
  expect(new Set(items.map((head) => head.subjectId))).toEqual(new Set(ids));
  expect(new Set(items.map((head) => head.publicationId))).toEqual(new Set(heads.map((head) => head.publicationId)));
  expect(items.map((head) => head.publishedAt)).toEqual(
    items
      .map((head) => head.publishedAt)
      .sort()
      .reverse(),
  );
  for (const query of ['limit=0', 'limit=101', 'limit=1.5', 'cursor=invalid']) {
    const invalid = await call('GET', `${f.path}?${query}`);
    expect(invalid.response.status).toBe(400);
  }
  await call('POST', `${f.path}/${ids[1]}:withdraw`, {
    bearer: moderator.bearer,
    key: crypto.randomUUID(),
    headers: { 'if-match': JSON.stringify(heads[1]!.publicationId) },
  });
  const disclosed = await call('GET', `${f.path}?limit=10`);
  expect(disclosed.response.status).toBe(200);
  expect(new Set((disclosed.value.items as Head[]).map((head) => head.subjectId))).toEqual(new Set([ids[0]!, ids[2]!]));
  const hidden = await call('GET', `${f.path}/${ids[1]}`);
  const missing = await call('GET', `${f.path}/${newId(27)}`);
  expect(hidden.response.status).toBe(404);
  expect(withoutRequest(hidden.value)).toEqual(withoutRequest(missing.value));
});

test.serial('publishing into an occupied slot without its head answers 409 to an authorized publisher', async () => {
  const f = await fixture();
  const created = await call('POST', f.path, {
    bearer: owner.bearer,
    key: crypto.randomUUID(),
    body: { subjectId: f.subjectId },
  });
  expect(created.response.status).toBe(201);
  const before = await snapshot();

  const conflict = await call('POST', f.path, {
    bearer: owner.bearer,
    key: crypto.randomUUID(),
    body: { subjectId: f.subjectId },
  });

  expect(conflict.response.status).toBe(409);
  expect(conflict.value).toMatchObject({ code: 'conflict', effect_status: 'not_applied' });
  expect(conflict.value).not.toHaveProperty('publication');
  expect(await snapshot()).toEqual(before);

  const wrongHead = await call('POST', f.path, {
    bearer: owner.bearer,
    key: crypto.randomUUID(),
    headers: { 'if-match': JSON.stringify(newId(routeOf(f.realm.realmId)!)) },
    body: { subjectId: f.subjectId },
  });

  expect(wrongHead.response.status).toBe(412);
  expect(wrongHead.value).toMatchObject({ code: 'precondition_failed', effect_status: 'not_applied' });
  expect(wrongHead.value).not.toHaveProperty('publication');
  expect(await snapshot()).toEqual(before);
});

test.serial('a publisher can re-publish a withdrawn or rejected subject from its current head', async () => {
  const f = await fixture();
  for (const [subjectId, verdict] of [
    [f.subjectId, 'withdraw'],
    [await subject(), 'reject'],
  ] as const) {
    const created = await call('POST', f.path, {
      bearer: owner.bearer,
      key: crypto.randomUUID(),
      body: { subjectId },
    });
    expect(created.response.status).toBe(201);

    const decision = await call('POST', `${f.path}/${subjectId}:${verdict}`, {
      bearer: owner.bearer,
      key: crypto.randomUUID(),
      headers: { 'if-match': created.response.headers.get('etag')! },
    });
    expect(decision.response.status).toBe(200);

    const republished = await call('POST', f.path, {
      bearer: owner.bearer,
      key: crypto.randomUUID(),
      headers: { 'if-match': decision.response.headers.get('etag')! },
      body: { subjectId },
    });
    expect(republished.response.status).toBe(201);
    expect(republished.value.publication).toMatchObject({
      realmId: f.realm.realmId,
      subjectId,
      publicationId: expect.any(String),
      verdict: 'adopt',
      subjectRevisionId: null,
      publishedAt: expect.any(String),
    });
    expect(republished.response.headers.get('etag')).not.toBe(decision.response.headers.get('etag'));
    const current = await call('GET', `${f.path}/${subjectId}`);
    expect(current.response.status).toBe(200);
    expect(current.value).toEqual(republished.value);
  }
});

test.serial(
  'withdraw and reject remove the publication from the next list and read, and nothing is granted on the subject or the Global Context',
  async () => {
    const f = await fixture();
    await grantModerator(f.realm);
    const other = await subject();
    const accessBefore = await accessSnapshot();
    const missing = await call('GET', `${f.path}/${newId(28)}`);
    expect(missing.response.status).toBe(404);
    for (const [subjectId, verb, actor] of [
      [f.subjectId, 'withdraw', owner],
      [other, 'reject', moderator],
    ] as const) {
      const created = await call('POST', f.path, {
        bearer: actor.bearer,
        key: crypto.randomUUID(),
        body: { subjectId },
      });
      expect(created.response.status).toBe(201);
      const head = created.value.publication as Head;
      const key = crypto.randomUUID();
      const options = { bearer: actor.bearer, key, headers: { 'if-match': JSON.stringify(head.publicationId) } };
      const decision = await call('POST', `${f.path}/${subjectId}:${verb}`, options);
      expect(decision.response.status).toBe(200);
      expect(decision.value.publication).toMatchObject({
        realmId: f.realm.realmId,
        subjectId,
        verdict: verb,
        predecessor: head.publicationId,
        subjectRevisionId: null,
      });
      const moved = decision.value.publication as Head;
      expect(moved.publicationId).not.toBe(head.publicationId);
      expect(decision.response.headers.get('etag')).toBe(JSON.stringify(moved.publicationId));
      const replay = await call('POST', `${f.path}/${subjectId}:${verb}`, options);
      expect(replay.response.status).toBe(200);
      expect(replay.value).toEqual(decision.value);
      const list = await call('GET', f.path);
      expect(list.response.status).toBe(200);
      expect(list.value).toEqual({ items: [], next: null });
      const read = await call('GET', `${f.path}/${subjectId}`);
      expect(read.response.status).toBe(404);
      expect(withoutRequest(read.value)).toEqual(withoutRequest(missing.value));
      expect(await accessSnapshot()).toEqual(accessBefore);
    }
  },
);

test.serial(
  'a non-moderator and a stale head are denied with no effect, and protected publications are the same 404 to a non-member',
  async () => {
    const f = await fixture();
    let before = await snapshot();
    for (const bearer of [undefined, unrelated.bearer]) {
      const denied = await call('POST', f.path, {
        ...(bearer === undefined ? {} : { bearer }),
        key: crypto.randomUUID(),
        body: { subjectId: f.subjectId },
      });
      expect(denied.response.status).toBe(bearer === undefined ? 401 : 403);
      expect(denied.value).toMatchObject({ effect_status: 'not_applied' });
      expect(await snapshot()).toEqual(before);
    }
    const created = await call('POST', f.path, {
      bearer: owner.bearer,
      key: crypto.randomUUID(),
      body: { subjectId: f.subjectId },
    });
    expect(created.response.status).toBe(201);
    const head = created.value.publication as Head;
    before = await snapshot();
    for (const verb of ['withdraw', 'reject']) {
      const denied = await call('POST', `${f.path}/${f.subjectId}:${verb}`, {
        bearer: unrelated.bearer,
        key: crypto.randomUUID(),
        headers: { 'if-match': JSON.stringify(head.publicationId) },
      });
      expect(denied.response.status).toBe(403);
      expect(denied.value).toMatchObject({ effect_status: 'not_applied' });
      expect(denied.value).not.toHaveProperty('publication');
      expect(await snapshot()).toEqual(before);
    }
    const read = await call('GET', `${f.path}/${f.subjectId}`);
    expect(read.response.status).toBe(200);
    expect(read.value).toEqual({ publication: head });
    const withdrawn = await call('POST', `${f.path}/${f.subjectId}:withdraw`, {
      bearer: owner.bearer,
      key: crypto.randomUUID(),
      headers: { 'if-match': JSON.stringify(head.publicationId) },
    });
    expect(withdrawn.response.status).toBe(200);
    expect((withdrawn.value.publication as Head).publicationId).not.toBe(head.publicationId);
    before = await snapshot();
    for (const verb of ['withdraw', 'reject']) {
      const stale = await call('POST', `${f.path}/${f.subjectId}:${verb}`, {
        bearer: owner.bearer,
        key: crypto.randomUUID(),
        headers: { 'if-match': JSON.stringify(head.publicationId) },
      });
      expect(stale.response.status).toBe(412);
      expect(stale.value).toMatchObject({ code: 'precondition_failed', effect_status: 'not_applied' });
      expect(stale.value).not.toHaveProperty('publication');
      expect(JSON.stringify(stale.value)).not.toContain((withdrawn.value.publication as Head).publicationId);
      expect(await snapshot()).toEqual(before);
    }
    const protectedFixture = await fixture('protected');
    const adopted = await call('POST', protectedFixture.path, {
      bearer: owner.bearer,
      key: crypto.randomUUID(),
      body: { subjectId: protectedFixture.subjectId },
    });
    expect(adopted.response.status).toBe(201);
    await grantModerator(protectedFixture.realm);
    for (const bearer of [owner.bearer, moderator.bearer]) {
      const member = await call('GET', `${protectedFixture.path}/${protectedFixture.subjectId}`, { bearer });
      expect(member.response.status).toBe(200);
      expect(member.value).toEqual(adopted.value);
    }
    for (const bearer of [undefined, unrelated.bearer]) {
      const options = bearer === undefined ? {} : { bearer };
      const missing = await call('GET', `/v1/realms/${newId(29)}/publications/${protectedFixture.subjectId}`, options);
      expect(missing.response.status).toBe(404);
      for (const path of [protectedFixture.path, `${protectedFixture.path}/${protectedFixture.subjectId}`]) {
        const hidden = await call('GET', path, options);
        expect(hidden.response.status).toBe(404);
        expect(withoutRequest(hidden.value)).toEqual(withoutRequest(missing.value));
      }
    }
  },
);

test.serial('a suspended account cannot publish, withdraw or reject and writes nothing', async () => {
  const suspended = await system.person('publication_suspended');
  const f = await fixture();
  await grantModerator(f.realm, suspended.accountId);
  const created = await call('POST', f.path, {
    bearer: suspended.bearer,
    key: crypto.randomUUID(),
    body: { subjectId: f.subjectId },
  });
  expect(created.response.status).toBe(201);
  const head = created.value.publication as Head;
  const result = await call('POST', `/v1/accounts/${suspended.accountId}:suspend`, {
    bearer: governance.bearer,
    key: crypto.randomUUID(),
    body: {},
  });
  expect(result.response.status).toBe(200);
  const before = await snapshot();
  for (const path of [f.path, `${f.path}/${f.subjectId}:withdraw`, `${f.path}/${f.subjectId}:reject`]) {
    const denied = await call('POST', path, {
      bearer: suspended.bearer,
      key: crypto.randomUUID(),
      headers: { 'if-match': JSON.stringify(head.publicationId) },
      ...(path === f.path ? { body: { subjectId: f.subjectId } } : {}),
    });
    expect(denied.response.status).toBe(401);
    expect(denied.value).toMatchObject({ effect_status: 'not_applied' });
    expect(denied.value).not.toHaveProperty('publication');
    expect(await snapshot()).toEqual(before);
  }
});
