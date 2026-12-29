import { openRealmHost, type RealmHost, type Person } from './support/realm-registration.ts';
import { realmRequests, grantPlatform } from './support/realm-http.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readRealmCategoryById, readRealmCategoryIdentity } from '../../src/community/realm-category-identity.ts';
import { actionCatalogue } from '../../src/http/request.ts';
import { derivedId, newId, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';

const expectedCategoryKeys = ['characters', 'works', 'concepts'] as const;

let system: RealmHost;
let governance: Person;
let owner: Person;
let unrelated: Person;
let contextAuthor: Person;
let classificationContext: { id: string; kind: string; labels: Record<string, string> };
let protectedRealm: Realm;

type Realm = {
  realmId: string;
  address: string | null;
  state: string;
  visibility: string;
  contextId: string | null;
  headRevisionId: string;
  createdAt: string;
  creator: string;
  predecessor: string | null;
  title: string;
  summary: string;
  revisionCreatedAt: string;
  author: string;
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

async function categories(realmId: string) {
  const result = await system.admin.query<{ category_key: string; category_id: string; created: string }>(
    `SELECT category_key, category_id, xmin::text AS created
     FROM community.realm_category WHERE realm_id=$1 ORDER BY category_key`,
    [realmId],
  );
  return result.rows;
}

async function expectFirstCategories({ realmId, headRevisionId }: Realm) {
  const rows = await categories(realmId);
  const head = await system.admin.query<{ created: string }>(
    'SELECT xmin::text AS created FROM community.realm_revision WHERE realm_id=$1 AND revision_id=$2',
    [realmId, headRevisionId],
  );
  expect(head.rows).toHaveLength(1);
  expect(rows).toHaveLength(expectedCategoryKeys.length);
  expect(new Set(rows.map((row) => row.category_id)).size).toBe(expectedCategoryKeys.length);
  const deadline = Date.now() + 30_000;
  for (const key of expectedCategoryKeys) {
    const id = derivedId(realmId, `realm-category:${key}`, routeOf(realmId)!);
    expect(rows).toContainEqual({ category_key: key, category_id: id, created: head.rows[0]!.created });
    expect(await readRealmCategoryIdentity(system.pool, realmId, key, deadline)).toEqual({ id, realmId, key });
    expect(await readRealmCategoryById(system.pool, id, deadline)).toEqual({ id, realmId, key });
  }
  return rows;
}

async function snapshot() {
  const result = await system.admin.query(`SELECT
    (SELECT count(*)::integer FROM community.realm) AS realms,
    (SELECT count(*)::integer FROM community.realm_revision) AS revisions,
    (SELECT count(*)::integer FROM community.realm_category) AS categories,
    (SELECT count(*)::integer FROM content.publication_policy) AS policies,
    (SELECT count(*)::integer FROM access.resource_initialization) AS initialized,
    (SELECT count(*)::integer FROM access.resource_role_grant) AS roles,
    (SELECT count(*)::integer FROM access.resource_grant) AS grants,
    (SELECT count(*)::integer FROM core.receipt) AS receipts,
    (SELECT count(*)::integer FROM core.outbox) AS events,
    (SELECT count(*)::integer FROM editorial.write_basis) AS bases,
    (SELECT coalesce(sum(position), 0)::text FROM core.partition) AS position`);
  return result.rows[0];
}

function withoutRequest(value: Record<string, unknown>) {
  const { request_id: _requestId, ...rest } = value;
  return rest;
}

beforeAll(async () => {
  system = await openRealmHost({ name: 'realm-http', domain: 'realm', key: 93, connectionTimeoutMillis: 10_000 });
  governance = await system.person('realm_governance');
  owner = await system.person('realm_owner');
  unrelated = await system.person('realm_unrelated');
  contextAuthor = await system.person('realm_context_author');
  await system.bootstrap(governance.accountId);
}, 60_000);

afterAll(() => system?.close());

test.serial(
  'an account granted realm:create creates a protected Realm with a classification Context and reads its head',
  async () => {
    const actions = actionCatalogue(system.kernel);
    expect(actions.has('realm:create')).toBe(true);
    expect(actions.has('space:create')).toBe(false);
    expect(system.kernel.routes.some(({ path }) => path.startsWith('/v1/spaces'))).toBe(false);
    await grant(owner.accountId, ['realm:create']);
    await grant(contextAuthor.accountId, ['context:create']);

    const context = await call('POST', '/v1/contexts', {
      bearer: contextAuthor.bearer,
      key: crypto.randomUUID(),
      body: { labels: { en: 'Editorial classification' } },
    });
    expect(context.response.status).toBe(201);
    classificationContext = (context.value as { context: typeof classificationContext }).context;
    expect(typeof classificationContext.id).toBe('string');
    expect(classificationContext.kind).toBe('community');
    expect(classificationContext.labels).toEqual({ en: 'Editorial classification' });

    const created = await createRealm('protected', classificationContext.id, 'Owner Realm');
    expect(created.response.status).toBe(201);
    protectedRealm = created.value.realm as Realm;
    expect(typeof protectedRealm.realmId).toBe('string');
    expect(protectedRealm.address).toBeNull();
    expect(protectedRealm.state).toBe('active');
    expect(protectedRealm.visibility).toBe('protected');
    expect(protectedRealm.contextId).toBe(classificationContext.id);
    expect(protectedRealm.title).toBe('Owner Realm');
    expect(protectedRealm.summary).toBe('Owner Realm summary');
    expect(protectedRealm.creator).toBe(owner.accountId);
    expect(protectedRealm.author).toBe(owner.accountId);
    expect(protectedRealm.predecessor).toBeNull();
    expect(typeof protectedRealm.headRevisionId).toBe('string');
    expect(created.response.headers.get('location')).toBe(`/v1/realms/${protectedRealm.realmId}`);
    expect(created.response.headers.get('etag')).toBe(JSON.stringify(protectedRealm.headRevisionId));
    await expectFirstCategories(protectedRealm);

    const read = await call('GET', `/v1/realms/${protectedRealm.realmId}`, { bearer: owner.bearer });
    expect(read.response.status).toBe(200);
    expect(read.value).toEqual({ realm: protectedRealm });
    expect(read.response.headers.get('etag')).toBe(JSON.stringify(protectedRealm.headRevisionId));
  },
);

test.serial(
  'anonymous reads a public Realm, while a protected Realm is the same 404 as a missing one for anonymous and for a non-member',
  async () => {
    const created = await createRealm('public', classificationContext.id, 'Public Realm');
    expect(created.response.status).toBe(201);
    const realm = created.value.realm as Realm;

    const anonymous = await call('GET', `/v1/realms/${realm.realmId}`);
    expect(anonymous.response.status).toBe(200);
    expect(anonymous.value).toEqual({ realm });
    expect(anonymous.response.headers.get('etag')).toBe(JSON.stringify(realm.headRevisionId));

    const missing = await call('GET', `/v1/realms/${newId(27)}`);
    const hiddenAnonymous = await call('GET', `/v1/realms/${protectedRealm.realmId}`);
    const hiddenMemberless = await call('GET', `/v1/realms/${protectedRealm.realmId}`, { bearer: unrelated.bearer });
    for (const hidden of [missing, hiddenAnonymous, hiddenMemberless]) {
      expect(hidden.response.status).toBe(404);
      expect(hidden.value).toMatchObject({ code: 'not_found', effect_status: 'not_applicable' });
      expect(hidden.value).not.toHaveProperty('realm');
    }
    expect(withoutRequest(hiddenAnonymous.value)).toEqual(withoutRequest(missing.value));
    expect(withoutRequest(hiddenMemberless.value)).toEqual(withoutRequest(missing.value));
  },
);

test.serial('a claimed address obeys current Realm read authority', async () => {
  const address = 'owner-realm-address';
  const claimed = await call('PUT', `/v1/realms/${protectedRealm.realmId}/address`, {
    bearer: owner.bearer,
    key: crypto.randomUUID(),
    headers: { 'if-match': JSON.stringify(protectedRealm.headRevisionId) },
    body: { address },
  });
  expect(claimed.response.status).toBe(200);
  protectedRealm = claimed.value.realm as Realm;
  expect(protectedRealm.address).toBe(address);
  const path = `/v1/realmAddresses/${address}`;
  expect((await call('GET', path)).response.status).toBe(404);
  expect((await call('GET', path, { bearer: unrelated.bearer })).response.status).toBe(404);
  const resolved = await call('GET', path, { bearer: owner.bearer });
  expect(resolved.response.status).toBe(200);
  expect(resolved.value).toEqual({ realmId: protectedRealm.realmId });
  const lookup = `/v1/paths/resolve?path=r/${address}`;
  expect((await call('GET', lookup)).response.status).toBe(404);
  expect((await call('GET', lookup, { bearer: unrelated.bearer })).response.status).toBe(404);
  expect((await call('GET', lookup, { bearer: owner.bearer })).value.target).toMatchObject({
    family: 'realm',
    id: protectedRealm.realmId,
    title: protectedRealm.title,
  });
});

test.serial('reviewed membership survives address edits and narrows only the immediate join operation', async () => {
  const bearer = owner.bearer;
  const policy = {
    visibility: 'public',
    discoverability: 'unlisted',
    joinPolicy: 'approval_required',
    publicDescription: 'Tell us which edition you are reading.',
  };
  const created = await call('POST', '/v1/realms', {
    bearer,
    key: crypto.randomUUID(),
    body: { title: 'Reading group', ...policy },
  });
  expect(created.response.status).toBe(201);
  const { realmId, headRevisionId } = created.value.realm as Realm;
  const path = `/v1/realms/${realmId}`;
  const claimed = await call('PUT', `${path}/address`, {
    bearer,
    key: crypto.randomUUID(),
    headers: { 'if-match': JSON.stringify(headRevisionId) },
    body: { address: 'reviewed-readers' },
  });
  expect(claimed.value.realm).toMatchObject(policy);
  const current = claimed.value.realm as Realm;
  expect((await call('GET', `${path}/settings`, { bearer })).value.snapshot).toMatchObject({
    ...policy,
    head: current.headRevisionId,
  });
  const operations = async () => {
    const actions = await call('POST', '/v1/viewerActions', {
      bearer: unrelated.bearer,
      body: { resources: [{ type: 'community.realm', id: realmId }] },
    });
    expect(actions.response.status).toBe(200);
    const [resource] = actions.value.resources as { viewerActions: { action: string; operations: string[] }[] }[];
    return resource!.viewerActions.find(({ action }) => action === 'realm:join')!.operations;
  };
  const reviewed = await operations();
  expect(reviewed).toContain('realm.leave');
  expect(reviewed).not.toContain('realm.join');

  const key = crypto.randomUUID();
  const patch = (body: unknown) =>
    call('PATCH', path, {
      bearer,
      key,
      headers: { 'if-match': JSON.stringify(current.headRevisionId) },
      body,
    });
  const opened = await patch({ joinPolicy: 'open' });
  expect(opened.value.realm).toMatchObject({ ...policy, joinPolicy: 'open' });
  expect(await operations()).toContain('realm.join');
  expect((await patch({ joinPolicy: 'open', discoverability: 'listed' })).value.code).toBe('idempotency_conflict');
  expect((await patch({ joinPolicy: 'open', publicDescription: '' })).value.code).toBe('idempotency_conflict');
});

test.serial('non-owner updates, an unknown Context and stale-head updates are denied without writes', async () => {
  let before = await snapshot();
  const unauthorized = await call('PATCH', `/v1/realms/${protectedRealm.realmId}`, {
    bearer: unrelated.bearer,
    key: crypto.randomUUID(),
    headers: { 'if-match': JSON.stringify(protectedRealm.headRevisionId) },
    body: { title: 'Unrelated edit' },
  });
  expect(unauthorized.response.status).toBe(403);
  expect(unauthorized.value).toMatchObject({ code: 'forbidden', effect_status: 'not_applied' });
  expect(unauthorized.value).not.toHaveProperty('realm');
  expect(JSON.stringify(unauthorized.value)).not.toContain('Unrelated edit');
  expect(await snapshot()).toEqual(before);

  before = await snapshot();
  const unreadable = await createRealm('public', newId(28), 'Unreadable Context Realm');
  expect(unreadable.response.status).toBe(403);
  expect(unreadable.value).toMatchObject({ code: 'forbidden', effect_status: 'not_applied' });
  expect(unreadable.value).not.toHaveProperty('realm');
  expect(await snapshot()).toEqual(before);

  const current = await call('PATCH', `/v1/realms/${protectedRealm.realmId}`, {
    bearer: owner.bearer,
    key: crypto.randomUUID(),
    headers: { 'if-match': JSON.stringify(protectedRealm.headRevisionId) },
    body: { summary: 'Owner moved the head' },
  });
  expect(current.response.status).toBe(200);
  const moved = (current.value as { realm: Realm }).realm;
  expect(moved.headRevisionId).not.toBe(protectedRealm.headRevisionId);
  expect(moved.predecessor).toBe(protectedRealm.headRevisionId);

  before = await snapshot();
  const stale = await call('PATCH', `/v1/realms/${protectedRealm.realmId}`, {
    bearer: owner.bearer,
    key: crypto.randomUUID(),
    headers: { 'if-match': JSON.stringify(protectedRealm.headRevisionId) },
    body: { title: 'Stale leaked title' },
  });
  expect(stale.response.status).toBe(412);
  expect(stale.value).toMatchObject({ code: 'precondition_failed', effect_status: 'not_applied' });
  expect(stale.value).not.toHaveProperty('realm');
  expect(JSON.stringify(stale.value)).not.toContain('Stale leaked title');
  expect(JSON.stringify(stale.value)).not.toContain(moved.headRevisionId);
  expect(await snapshot()).toEqual(before);
});

test.serial(
  'a protected workshop can configure its catalogue once at the exact current head',
  async () => {
    const bearer = unrelated.bearer;
    const input = { title: 'Poetry workshop', visibility: 'protected' };
    const createKey = crypto.randomUUID();
    const create = (body: unknown = input, key: string = createKey) =>
      call('POST', '/v1/realms', { bearer, key, body });
    const denied = await snapshot();
    expect((await create()).response.status).toBe(403);
    expect(await snapshot()).toEqual(denied);
    await grant(unrelated.accountId, ['realm:create']);

    const before = await snapshot();
    for (const contextId of [null, '', 'malformed', crypto.randomUUID()]) {
      expect((await create({ ...input, contextId }, crypto.randomUUID())).response.status).toBe(400);
    }
    expect(await snapshot()).toEqual(before);
    const created = await create();
    expect(created.response.status).toBe(201);
    const realm = created.value.realm as Realm;
    expect(realm).toMatchObject({ ...input, contextId: null, predecessor: null });
    const id = realm.realmId;
    const path = `/v1/realms/${id}`;
    const patch = (head: string, body: unknown, key: string = crypto.randomUUID()) =>
      call('PATCH', path, { bearer, body, key, headers: { 'if-match': JSON.stringify(head) } });
    const dependencies = async () =>
      (
        await system.admin.query(
          "SELECT dependency FROM community.realm_discovery_dependency WHERE realm_id=$1 AND dependency->>'kind'='context'",
          [id],
        )
      ).rows;
    const initial = await snapshot();
    expect((await create()).value).toEqual(created.value);
    expect((await create({ ...input, contextId: GLOBAL_CONTEXT })).response.status).toBe(422);
    expect(await snapshot()).toEqual(initial);
    expect((await call('GET', path)).response.status).toBe(404);
    expect((await call('GET', path, { bearer: owner.bearer })).response.status).toBe(404);
    expect((await call('GET', path, { bearer })).value).toEqual(created.value);
    expect((await call('GET', `${path}/settings`, { bearer })).value.snapshot).toMatchObject({
      head: realm.headRevisionId,
      contextId: null,
      canManage: true,
    });
    expect(
      (
        await system.admin.query('SELECT purpose FROM content.publication_policy WHERE realm_id=$1 ORDER BY purpose', [
          id,
        ])
      ).rows,
    ).toEqual([{ purpose: 'discussion' }, { purpose: 'reviews' }]);
    expect(await categories(id)).toEqual([]);
    for (const key of expectedCategoryKeys) {
      expect(await readRealmCategoryIdentity(system.pool, id, key, Date.now() + 30_000)).toBeNull();
    }
    expect(await dependencies()).toEqual([]);

    const edit = await patch(realm.headRevisionId, { title: 'Weekly poetry workshop' });
    expect(edit.response.status).toBe(200);
    const edited = edit.value.realm as Realm;
    expect(edited).toMatchObject({ contextId: null, predecessor: realm.headRevisionId });
    const claimed = await call('PUT', `${path}/address`, {
      bearer,
      key: crypto.randomUUID(),
      headers: { 'if-match': JSON.stringify(edited.headRevisionId) },
      body: { address: 'poetry-workshop' },
    });
    expect(claimed.response.status).toBe(200);
    const current = claimed.value.realm as Realm;
    expect(current).toMatchObject({ address: 'poetry-workshop', contextId: null, predecessor: edited.headRevisionId });
    const choice = { contextId: GLOBAL_CONTEXT };
    const untouched = await snapshot();
    expect((await patch(edited.headRevisionId, choice)).response.status).toBe(412);
    expect((await patch(current.headRevisionId, { contextId: newId(7) })).response.status).toBe(403);
    expect((await patch(current.headRevisionId, { contextId: null })).response.status).toBe(400);
    expect(await snapshot()).toEqual(untouched);
    expect(await categories(id)).toEqual([]);
    expect(await dependencies()).toEqual([]);

    const enableKey = crypto.randomUUID();
    const enabled = await patch(current.headRevisionId, choice, enableKey);
    expect(enabled.response.status).toBe(200);
    const configured = enabled.value.realm as Realm;
    expect(configured).toMatchObject({ ...choice, predecessor: current.headRevisionId });
    const seeded = await expectFirstCategories(configured);
    const committed = await snapshot();
    expect((await patch(current.headRevisionId, choice, enableKey)).value).toEqual(enabled.value);
    expect((await patch(configured.headRevisionId, { contextId: null })).response.status).toBe(400);
    expect(await snapshot()).toEqual(committed);
    expect(await categories(id)).toEqual(seeded);
    expect(await dependencies()).toEqual([{ dependency: { kind: 'context', id: GLOBAL_CONTEXT } }]);
    await grant(unrelated.accountId, ['context:create']);
    const local = await call('POST', '/v1/contexts', {
      bearer,
      key: crypto.randomUUID(),
      body: { labels: { en: 'Workshop catalogue' } },
    });
    expect(local.response.status).toBe(201);
    const contextId = (local.value.context as { id: string }).id;
    const changed = await patch(configured.headRevisionId, { contextId });
    expect(changed.response.status).toBe(200);
    expect(changed.value.realm).toMatchObject({ contextId });
    expect(await categories(id)).toEqual(seeded);
    expect(await dependencies()).toEqual([{ dependency: { kind: 'context', id: contextId } }]);
  },
  60_000,
);

test.serial(
  'Realm app selections bind order to the head, survive edits and clear explicitly',
  async () => {
    const created = await createRealm('public', classificationContext.id, 'Readers meet');
    expect(created.response.status).toBe(201);
    const first = created.value.realm as Realm;
    expect(first).not.toHaveProperty('appIds');
    const path = `/v1/realms/${first.realmId}`;
    const patch = (head: string, body: unknown, key = crypto.randomUUID()) =>
      call('PATCH', path, { bearer: owner.bearer, key, body, headers: { 'if-match': JSON.stringify(head) } });
    const id = 'b810651c-9bbb-4b5b-8ea1-4c1c9347f5ef';
    const appIds = [id, '0386838a-d89f-49ed-a21c-70bcef893ef0', crypto.randomUUID(), crypto.randomUUID()];
    for (const invalid of [
      null,
      [id, id],
      [id.toUpperCase()],
      [id.replace('-4b5b-', '-7b5b-')],
      [id.replace('-8ea1-', '-cea1-')],
      [...appIds, crypto.randomUUID()],
      ['https://example.org'],
      [{ id, name: 'App' }],
    ]) {
      expect((await patch(first.headRevisionId, { appIds: invalid })).response.status).toBe(400);
    }
    const presentation = { avatarMediaId: null, bannerMediaId: null, rules: null, appIds };
    expect((await patch(first.headRevisionId, { presentation })).response.status).toBe(400);
    const key = crypto.randomUUID();
    const selected = await patch(first.headRevisionId, { appIds }, key);
    expect(selected.response.status).toBe(200);
    expect(selected.value.realm).toMatchObject({ appIds });
    expect((await patch(first.headRevisionId, { appIds }, key)).value).toEqual(selected.value);
    expect((await patch(first.headRevisionId, { appIds: [...appIds].reverse() }, key)).value.code).toBe(
      'idempotency_conflict',
    );

    const edited = await patch((selected.value.realm as Realm).headRevisionId, { summary: 'New meeting' });
    expect(edited.value.realm).toMatchObject({ appIds });
    const renamed = await call('PUT', `${path}/address`, {
      bearer: owner.bearer,
      key: crypto.randomUUID(),
      headers: { 'if-match': JSON.stringify((edited.value.realm as Realm).headRevisionId) },
      body: { address: 'readers-meet' },
    });
    expect(renamed.value.realm).toMatchObject({ appIds });
    expect((await call('GET', path)).value.realm).toEqual(renamed.value.realm);
    expect((await call('GET', `${path}/home`)).value.realm).toEqual(renamed.value.realm);
    expect((await patch(first.headRevisionId, { appIds: [] })).response.status).toBe(412);
    const cleared = await patch((renamed.value.realm as Realm).headRevisionId, { appIds: [] });
    expect(cleared.response.status).toBe(200);
    expect(cleared.value.realm).not.toHaveProperty('appIds');
    expect((await call('GET', path)).value.realm).toEqual(cleared.value.realm);
  },
  60_000,
);
