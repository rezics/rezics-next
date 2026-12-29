import { realmActors } from './support/realm-actors.ts';
import { AuthenticationError } from '../../src/request/access.ts';
import { suspendAccount } from '../support/native-suspension-driver.ts';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { createPool } from '../../src/database/pool.ts';
import { Pool } from 'pg';
import { GrantDeniedError } from '../../src/access/grant-commands.ts';
import { accessCommandAttempt } from '../../src/access/command-admission.ts';
import type { CommandAttempt } from '../../src/command/command.ts';
import { accessCheck, type AccessContext } from '../../src/request/access.ts';
import { anchorRoute, newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';

const routeKey = new Uint8Array(32).fill(37);
const root = { route: 0, id: GLOBAL_CONTEXT };
const input = {
  title: 'First Realm',
  summary: 'A community',
  visibility: 'protected' as const,
  contextId: GLOBAL_CONTEXT,
};
const context = (idempotencyKey: string = randomUUID()) => ({ idempotencyKey, deadline: Date.now() + 90_000 });

let pool: Pool;
let admin: Pool;
let f: Awaited<ReturnType<typeof realmActors>>;
let realm: typeof import('../../src/community/realm.ts');
beforeAll(async () => {
  pool = createPool(process.env.DATABASE_URL!);
  pool.options.max = 1;
  configureTestReceiptKeys(pool);
  admin = new Pool({ connectionString: process.env.DATABASE_URL });
  f = await realmActors(pool, admin, ['realm:create', 'realm:manage', 'realm:read', 'context:read'], { pair: true });
  realm = await import('../../src/community/realm.ts');
});
beforeEach(async () => {
  await admin.query(
    'TRUNCATE community.realm, community.realm_revision, access.resource_initialization, access.resource_role_grant, access.resource_grant, core.receipt, core.outbox, editorial.write_basis CASCADE',
  );
  await f.restoreAccounts();
});
afterAll(async () => {
  await f?.close();
  await pool?.end();
  await admin?.end();
});
const deps = () => ({
  clock: () => new Date(),
  pool,
  access: f.access,
  routeKey,
  deadlineNow: () => Date.now(),
});
async function snapshot() {
  return (
    await admin.query(`SELECT
    (SELECT count(*)::integer FROM community.realm) AS realms,
    (SELECT count(*)::integer FROM community.realm_revision) AS revisions,
    (SELECT count(*)::integer FROM access.resource_initialization) AS initialized,
    (SELECT count(*)::integer FROM access.resource_role_grant) AS roles,
    (SELECT count(*)::integer FROM core.receipt) AS receipts,
    (SELECT count(*)::integer FROM core.outbox) AS events,
    (SELECT count(*)::integer FROM editorial.write_basis) AS bases,
    (SELECT sum(position)::text FROM core.partition) AS position`)
  ).rows;
}
const read = (id: string, actor = f.actor) => realm.readRealm(deps(), actor, id, { deadline: Date.now() + 5000 });

test('Global realm:create mints a Realm and its owner and standing roles in the anchored partition', async () => {
  await f.grant(f.actor.accountId, root, 'realm:create');
  const request = context();
  const preparations: {
    action: string;
    context: AccessContext;
    attempt: CommandAttempt | undefined;
    via: 'prepare' | 'preparePage';
  }[] = [];
  const prepare = f.access.prepare!.bind(f.access);
  const preparePage = f.access.preparePage!.bind(f.access);
  f.access.prepare = async (actor, action, resource, context) => {
    preparations.push({ action, context, attempt: accessCommandAttempt(context), via: 'prepare' });
    return prepare(actor, action, resource, context);
  };
  f.access.preparePage = async (actor, action, page, context) => {
    preparations.push({ action, context, attempt: accessCommandAttempt(context), via: 'preparePage' });
    return preparePage(actor, action, page, context);
  };
  let created;
  try {
    created = await realm.createRealm(deps(), f.actor, input, request);
  } finally {
    f.access.prepare = prepare;
    f.access.preparePage = preparePage;
  }
  const { realmId, revisionId } = created.value;
  const route = anchorRoute(routeKey, `${f.actor.accountId}\ncommunity.realm.create\n${request.idempotencyKey}`);
  expect(routeOf(realmId)).toBe(route);
  expect(routeOf(revisionId)).toBe(route);
  expect(created.partition).toBe(partitionOf(route));
  const parent = preparations.find((entry) => entry.action === 'realm:create');
  const contextRead = preparations.find((entry) => entry.action === 'context:read');
  expect(parent).toBeDefined();
  expect(contextRead).toBeDefined();
  expect(parent!.via).toBe('preparePage');
  expect(contextRead!.via).toBe('prepare');
  expect(contextRead!.context).toBe(parent!.context);
  expect(parent!.attempt).toBeDefined();
  expect(contextRead!.attempt).toBe(parent!.attempt);
  expect(await read(realmId)).toMatchObject({
    realmId,
    address: null,
    title: input.title,
    summary: input.summary,
    visibility: 'protected',
    contextId: GLOBAL_CONTEXT,
    headRevisionId: revisionId,
    predecessor: null,
    creator: f.actor.accountId,
    author: f.actor.accountId,
    state: 'active',
  });
  expect(
    (
      await admin.query(
        'SELECT grant_role,subject_kind,subject_id FROM access.resource_role_grant WHERE route=$1 AND resource_id=$2',
        [route, realmId],
      )
    ).rows,
  ).toEqual([
    {
      grant_role: 'community.realm.standing',
      subject_kind: 'active_accounts',
      subject_id: '00000000-0000-0000-0000-000000000000',
    },
    { grant_role: 'community.realm.owner', subject_kind: 'identity', subject_id: f.actor.accountId },
  ]);
  expect(
    (
      await admin.query('SELECT resource_type FROM access.resource_initialization WHERE route=$1 AND resource_id=$2', [
        route,
        realmId,
      ])
    ).rows,
  ).toEqual([{ resource_type: 'community.realm' }]);
  expect(
    (
      await admin.query(
        'SELECT s.xmin=r.xmin AS same_transaction FROM community.realm s JOIN community.realm_revision r USING(route,realm_id) WHERE s.realm_id=$1',
        [realmId],
      )
    ).rows,
  ).toEqual([{ same_transaction: true }]);
  const before = await snapshot();
  expect(await realm.createRealm(deps(), f.actor, input, context(request.idempotencyKey))).toEqual({
    ...created,
    replayed: true,
  });
  expect(await snapshot()).toEqual(before);
});

test('missing Global permission, a missing Context and suspension write nothing', async () => {
  for (const mode of ['missing-grant', 'missing-context', 'suspended']) {
    if (mode !== 'missing-grant') await f.grant(f.actor.accountId, root, 'realm:create');
    if (mode === 'suspended') await suspendAccount(admin, f.actor.accountId);
    const before = await snapshot();
    expect(
      await realm
        .createRealm(
          deps(),
          f.actor,
          {
            ...input,
            contextId: mode === 'missing-context' ? newId(7) : GLOBAL_CONTEXT,
          },
          context(),
        )
        .catch((e) => e),
    ).toBeInstanceOf(mode === 'suspended' ? AuthenticationError : GrantDeniedError);
    expect(await snapshot()).toEqual(before);
  }
});

test('unreadable classification Context denies both create and context changes without writes', async () => {
  await f.grant(f.actor.accountId, root, 'realm:create');
  const prepare = f.access.prepare!.bind(f.access);
  // Simulate an unavailable public Context observation, retaining production Access for all proofs.
  f.access.prepare = (actor, action, resource, context) =>
    action === 'context:read' ? Promise.resolve(null) : prepare(actor, action, resource, context);
  let before = await snapshot();
  try {
    expect(await realm.createRealm(deps(), f.actor, input, context()).catch((e) => e)).toBeInstanceOf(GrantDeniedError);
    expect(await snapshot()).toEqual(before);
  } finally {
    f.access.prepare = prepare;
  }
  const first = await realm.createRealm(deps(), f.actor, input, context());
  const contextId = newId(9);
  await admin.query(
    "INSERT INTO semantic.context(route,context_id,kind,labels,recorded_transaction_id) VALUES(9,$1,'community','{}',$1)",
    [contextId],
  );
  f.access.prepare = (actor, action, resource, context) =>
    action === 'context:read' ? Promise.resolve(null) : prepare(actor, action, resource, context);
  before = await snapshot();
  try {
    expect(
      await realm
        .updateRealm(
          deps(),
          f.actor,
          { realmId: first.value.realmId, expectedHead: first.value.revisionId, contextId },
          context(),
        )
        .catch((e) => e),
    ).toBeInstanceOf(GrantDeniedError);
    expect(await snapshot()).toEqual(before);
  } finally {
    f.access.prepare = prepare;
  }
});

test('owner updates append revisions, preserve omitted fields, recheck Context and reject stale heads without writes', async () => {
  await f.grant(f.actor.accountId, root, 'realm:create');
  const first = await realm.createRealm(deps(), f.actor, input, context());
  const contextId = newId(8);
  await admin.query(
    "INSERT INTO semantic.context(route,context_id,kind,labels,recorded_transaction_id) VALUES(8,$1,'community','{}',$1)",
    [contextId],
  );
  const request = context();
  const update = {
    realmId: first.value.realmId,
    expectedHead: first.value.revisionId,
    title: 'Changed',
    visibility: 'public' as const,
    contextId,
  };
  const second = await realm.updateRealm(deps(), f.actor, update, request);
  expect(await read(first.value.realmId)).toMatchObject({
    title: 'Changed',
    summary: input.summary,
    visibility: 'public',
    contextId,
    predecessor: first.value.revisionId,
    headRevisionId: second.value.revisionId,
  });
  const before = await snapshot();
  expect(await realm.updateRealm(deps(), f.actor, update, context(request.idempotencyKey))).toEqual({
    ...second,
    replayed: true,
  });
  expect(
    await realm.updateRealm(deps(), f.actor, { ...update, summary: 'Stale' }, context()).catch((e) => e),
  ).toBeInstanceOf(realm.RealmConflictError);
  expect(
    await realm
      .updateRealm(
        deps(),
        f.actor,
        { ...update, expectedHead: second.value.revisionId, contextId: newId(7) },
        context(),
      )
      .catch((e) => e),
  ).toBeInstanceOf(GrantDeniedError);
  expect(
    await realm
      .updateRealm(deps(), f.other, { ...update, expectedHead: second.value.revisionId }, context())
      .catch((e) => e),
  ).toBeInstanceOf(GrantDeniedError);
  expect(await snapshot()).toEqual(before);
  for (const query of [
    "UPDATE community.realm_revision SET title='Changed' WHERE realm_id=$1",
    'DELETE FROM community.realm_revision WHERE realm_id=$1',
  ])
    expect(await admin.query(query, [first.value.realmId]).catch((e) => e)).toMatchObject({ code: '23514' });
});

test('protected reads hide existence from non-members; public eligibility tracks the current visibility', async () => {
  await f.grant(f.actor.accountId, root, 'realm:create');
  const first = await realm.createRealm(deps(), f.actor, input, context());
  const realmId = first.value.realmId;
  const resource = { route: routeOf(realmId)!, id: realmId };
  expect(await read(realmId, f.other)).toBeNull();
  expect(await realm.readRealm(deps(), { kind: 'anonymous' }, realmId, { deadline: Date.now() + 5000 })).toBeNull();
  expect(await read(newId(resource.route), f.other)).toBeNull();
  expect(await read('invalid', f.other)).toBeNull();
  expect(await read(realmId)).toMatchObject({
    visibility: 'protected',
    discoverability: 'hidden',
    joinPolicy: 'invite_only',
    publicDescription: '',
  });
  const check = await accessCheck(
    f.access,
    { kind: 'anonymous' },
    'realm:read',
    { ...resource, eligibility: realm.realmReadEligibility(resource) },
    { pool, deadline: Date.now() + 5000 },
  );
  expect(await realm.allowRealmRead(check, pool)).toBe(false);
  const second = await realm.updateRealm(
    deps(),
    f.actor,
    { realmId, expectedHead: first.value.revisionId, visibility: 'public' },
    context(),
  );
  expect(await realm.allowRealmRead(check, pool)).toBe(true);
  expect(await realm.readRealm(deps(), { kind: 'anonymous' }, realmId, { deadline: Date.now() + 5000 })).toMatchObject({
    visibility: 'public',
    discoverability: 'listed',
    joinPolicy: 'open',
    publicDescription: '',
  });
  const standing = await accessCheck(f.access, f.other, 'realm:read', resource, { pool, deadline: Date.now() + 5000 });
  expect(await realm.allowRealmRead(standing, pool)).toBe(false);
  await realm.updateRealm(
    deps(),
    f.actor,
    { realmId, expectedHead: second.value.revisionId, visibility: 'protected' },
    context(),
  );
  expect(await realm.allowRealmRead(check, pool)).toBe(false);
  expect(await read(realmId)).toMatchObject({ discoverability: 'hidden', joinPolicy: 'invite_only' });
  await suspendAccount(admin, f.actor.accountId);
  const before = await snapshot();
  expect(
    await realm
      .updateRealm(deps(), f.actor, { realmId, expectedHead: second.value.revisionId, title: 'Denied' }, context())
      .catch((e) => e),
  ).toBeInstanceOf(AuthenticationError);
  expect(await snapshot()).toEqual(before);
});

test('concurrent retries of the same Realm creation mint one identity', async () => {
  await f.grant(f.actor.accountId, root, 'realm:create');
  const request = context();
  const [first, retry] = await Promise.all([
    realm.createRealm(deps(), f.actor, input, request),
    realm.createRealm(deps(), f.actor, input, request),
  ]);
  expect(first.value).toEqual(retry.value);
  expect([first.replayed, retry.replayed].filter(Boolean)).toHaveLength(1);
  expect((await admin.query('SELECT count(*)::integer AS n FROM community.realm')).rows).toEqual([{ n: 1 }]);
  expect((await admin.query('SELECT count(*)::integer AS n FROM community.realm_revision')).rows).toEqual([{ n: 1 }]);
});

test('invalid Realm metadata and visibility leave no writes', async () => {
  await f.grant(f.actor.accountId, root, 'realm:create');
  for (const invalid of [
    { title: '' },
    { title: 'x'.repeat(1025) },
    { summary: 'x'.repeat(4097) },
    { visibility: 'private' as 'public' },
    { publicDescription: 'x'.repeat(1025) },
    { visibility: 'public', discoverability: 'hidden', joinPolicy: 'closed' },
    { visibility: 'protected', discoverability: 'listed', joinPolicy: 'open' },
    { visibility: 'protected', discoverability: 'hidden', joinPolicy: 'approval_required' },
  ] as const) {
    const before = await snapshot();
    expect(
      await realm.createRealm(deps(), f.actor, { ...input, ...invalid }, context()).catch((e) => e),
    ).toBeInstanceOf(realm.RealmInputError);
    expect(await snapshot()).toEqual(before);
  }
});

test('omission skips editorial preparation, while a supplied Global choice is reauthorized even on replay', async () => {
  await f.grant(f.actor.accountId);
  const workshop = { title: 'Workshop', visibility: 'protected' as const };
  const prepare = f.access.prepare!.bind(f.access);
  let reads = 0;
  let available = false;
  f.access.prepare = (actor, action, resource, request) => {
    if (action === 'context:read') {
      reads++;
      if (!available) return Promise.resolve(null);
    }
    return prepare(actor, action, resource, request);
  };
  try {
    const created = await realm.createRealm(deps(), f.actor, workshop, context());
    const { realmId, revisionId } = created.value;
    const renamed = await realm.updateRealm(
      deps(),
      f.actor,
      { realmId, expectedHead: revisionId, title: 'Thursday' },
      context(),
    );
    expect(await read(realmId)).toMatchObject({ title: 'Thursday', contextId: null });
    expect(reads).toBe(0);
    const choice = { realmId, expectedHead: renamed.value.revisionId, contextId: GLOBAL_CONTEXT };
    const key = randomUUID();
    const enable = () => realm.updateRealm(deps(), f.actor, choice, context(key));
    const before = await snapshot();
    await expect(enable()).rejects.toBeInstanceOf(GrantDeniedError);
    expect(await snapshot()).toEqual(before);
    available = true;
    const configured = await enable();
    expect(reads).toBeGreaterThan(0);
    available = false;
    const committed = await snapshot();
    await expect(enable()).rejects.toBeInstanceOf(GrantDeniedError);
    expect(await snapshot()).toEqual(committed);
    const deniedReads = reads;
    await realm.updateRealm(
      deps(),
      f.actor,
      { realmId, expectedHead: configured.value.revisionId, title: 'Friday' },
      context(),
    );
    expect(await read(realmId)).toMatchObject({ title: 'Friday', contextId: GLOBAL_CONTEXT });
    expect(reads).toBe(deniedReads);
  } finally {
    f.access.prepare = prepare;
  }
});

test('a null Context keeps the routed head, visibility and choice bound to the same revision', async () => {
  await f.grant(f.actor.accountId);
  const initial = await realm.createRealm(deps(), f.actor, { title: 'Workshop', visibility: 'public' }, context());
  const { realmId, revisionId } = initial.value;
  const route = routeOf(realmId)!;
  const client = await admin.connect();
  try {
    async function rejected(sql: string, values: string[], error: { code: string; constraint?: string }) {
      await client.query('BEGIN');
      try {
        await client.query('SET CONSTRAINTS community.realm_head_revision_fk IMMEDIATE');
        await expect(client.query(sql, values)).rejects.toMatchObject(error);
      } finally {
        await client.query('ROLLBACK');
      }
    }
    const mismatch = { code: '23503', constraint: 'realm_head_revision_fk' };
    await rejected(
      "UPDATE community.realm SET visibility='protected', join_policy='invite_only' WHERE realm_id=$1",
      [realmId],
      mismatch,
    );
    await rejected("UPDATE community.realm SET discoverability='unlisted' WHERE realm_id=$1", [realmId], mismatch);
    await rejected("UPDATE community.realm SET join_policy='approval_required' WHERE realm_id=$1", [realmId], mismatch);
    await rejected(
      'UPDATE community.realm SET head_revision_id=$2 WHERE realm_id=$1',
      [realmId, newId(route)],
      mismatch,
    );
    await rejected('UPDATE community.realm SET context_id=$2 WHERE realm_id=$1', [realmId, GLOBAL_CONTEXT], mismatch);
    await rejected(
      `WITH candidate AS (
         INSERT INTO community.realm_revision
           (route, realm_id, revision_id, predecessor, title, summary, visibility, context_id, created_at, author)
         SELECT route, realm_id, $2::uuid, revision_id, title, summary, visibility, $3::uuid, created_at, author
         FROM community.realm_revision WHERE realm_id=$1 AND revision_id=$4
         RETURNING revision_id
       )
       UPDATE community.realm SET head_revision_id=candidate.revision_id FROM candidate WHERE realm_id=$1`,
      [realmId, newId(route), GLOBAL_CONTEXT, revisionId],
      mismatch,
    );
    const configured = await realm.updateRealm(
      deps(),
      f.actor,
      { realmId, expectedHead: revisionId, contextId: GLOBAL_CONTEXT },
      context(),
    );
    await rejected('UPDATE community.realm SET context_id=$2 WHERE realm_id=$1', [realmId, newId(4)], mismatch);
    await rejected(
      'UPDATE community.realm SET context_id=NULL, head_revision_id=$2 WHERE realm_id=$1',
      [realmId, revisionId],
      { code: '23514' },
    );
    expect(await read(realmId)).toMatchObject({
      contextId: GLOBAL_CONTEXT,
      headRevisionId: configured.value.revisionId,
    });
  } finally {
    client.release();
  }
});

test('expiry of the selected Context evidence before the Realm transaction denies creation', async () => {
  await f.grant(f.actor.accountId);
  const before = await snapshot();
  const authorize = f.access.authorize.bind(f.access);
  let checked = false;
  f.access.authorize = async (client, actor, action, resource, evidence, time) => {
    const allowed = await authorize(client, actor, action, resource, evidence, time);
    if (action === 'context:read' && allowed) checked = true;
    return allowed;
  };
  try {
    const current = { ...deps(), deadlineNow: () => (checked ? Number.MAX_SAFE_INTEGER : Date.now()) };
    await expect(realm.createRealm(current, f.actor, input, context())).rejects.toBeInstanceOf(GrantDeniedError);
    expect(checked).toBe(true);
    expect(await snapshot()).toEqual(before);
  } finally {
    f.access.authorize = authorize;
  }
});
