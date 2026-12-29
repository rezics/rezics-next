import { afterAll, beforeAll, expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createCurrentConsentReader } from '@rezics/auth/current-consent';
import { fromPlainText } from '@rezics/document';
import type { PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { createKernel, type Kernel } from '../../src/http/kernel.ts';
import { TEST_REQUEST_DEADLINE_MS } from '../support/test-kernel.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { seedGovernanceAuthority } from './support/disclosure-fixtures.ts';
import { createNativeContentSystem, type NativeContentSystem } from './support/native-system.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';

let native: NativeContentSystem;
let app: Kernel;
let author: string;
let other: string;
let realm: { realmId: string; headRevisionId: string };
let thread: { id: string; firstPost: { id: string; revisionId: string } };
let edition: { editionId: string; editionRevision: string };
type Entry = { type: string; id: string; error?: string; viewerActions?: { action: string; operations: string[] }[] };
async function wire(token: string | undefined, path: string, method = 'GET', body?: unknown, version?: string) {
  return app.handle(
    new Request(`https://content.test${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'idempotency-key': JSON.stringify(randomUUID()),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(version ? { 'if-match': JSON.stringify(version) } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}
async function value<T>(response: Promise<Response>, status: number): Promise<T> {
  const result = await response;
  const body = await result.json();
  expect({ status: result.status, error: result.status === status ? null : body }).toEqual({ status, error: null });
  return body as T;
}
const reference = (kind: string, id: string) => ({ type: `content.${kind}`, id });
async function actions(token?: string, refs = [reference('post', thread.firstPost.id)]) {
  const response = await wire(token, '/v1/viewerActions', 'POST', { resources: refs });
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  return value<{ resources: Entry[] }>(Promise.resolve(response), 200).then((body) => body.resources);
}
const operations = (entry: Entry) => entry.viewerActions?.flatMap((action) => action.operations) ?? [];

beforeAll(async () => {
  native = await createNativeContentSystem({ databaseUrl: process.env.DATABASE_URL! });
  await bootstrapRelease(native.database.pool, bundledRelease);
  const consent = createCurrentConsentReader({ database: native.database.authPool });
  app = createKernel({
    requestDeadlineMs: TEST_REQUEST_DEADLINE_MS,
    writeRate: createWriteRateLimiter({ secret: randomUUID() + randomUUID(), overrides: '{}' }),
    ratePeer: () => '127.0.0.1',
    pool: native.database.pool,
    access: native.access,
    routeKey: native.routeKey,
    tokens: native.tokenKeys,
    receiptKeys: testReceiptKeys(),
    content: {
      readConsent: ({ actorAccountId, clientId }) => consent.readCurrentConsent({ actorAccountId, clientId }),
    },
  });
  author = native.actors.author.bearer;
  other = native.actors.other.bearer;
  const scheme = await value<{ subject: { id: string } }>(
    wire(author, '/v1/subjects', 'POST', {
      type: 'skos:ConceptScheme',
      labels: { en: 'Viewer topics' },
    }),
    201,
  );
  const concept = await value<{ subject: { id: string } }>(
    wire(author, '/v1/subjects', 'POST', {
      type: 'skos:Concept',
      labels: { en: 'Viewer source' },
      statements: {
        'skos:inScheme': [{ property: { id: 'skos:inScheme' }, value: { type: 'value', content: scheme.subject.id } }],
      },
    }),
    201,
  );
  const created = await value<{ realm: typeof realm }>(
    wire(author, '/v1/realms', 'POST', { title: 'Viewer Realm', visibility: 'public' }),
    201,
  );
  realm = created.realm;
  expect(realm).toMatchObject({ contextId: null });
  expect(realm.realmId).not.toBe(GLOBAL_CONTEXT);
  thread = (
    await value<{ thread: typeof thread }>(
      wire(author, '/v1/threads', 'POST', {
        title: 'Viewer post',
        body: fromPlainText('An authored edition source'),
        licence: 'CC0-1.0',
        subjectIds: [concept.subject.id],
        placeId: realm.realmId,
        visibility: 'published',
      }),
      201,
    )
  ).thread;
  expect(thread).toMatchObject({ placeId: realm.realmId });
  edition = await value(
    wire(author, '/v1/contentEditions', 'POST', {
      postId: thread.firstPost.id,
      revisionId: thread.firstPost.revisionId,
      targetSubjectId: concept.subject.id,
    }),
    201,
  );
});
afterAll(async () => {
  await native?.close();
});

test('native author, another account and anonymous see only their permitted mounted Content operations', async () => {
  const refs = [
    { type: 'community.realm', id: realm.realmId },
    reference('thread', thread.id),
    reference('post', thread.firstPost.id),
    reference('edition', edition.editionId),
    reference('post', newId(routeOf(thread.id)!)),
  ];
  const own = await actions(author, refs);
  expect(own.map(({ type, id }) => ({ type, id }))).toEqual(refs);
  expect(operations(own[0]!)).toContain('realm.get');
  expect(operations(own[1]!)).toContain('thread.get');
  expect(own[2]!.viewerActions).toContainEqual({
    action: 'post:revise',
    operations: expect.arrayContaining(['content_edition.create', 'post.reapply_block', 'post.revise']),
  });
  expect(own[3]!.viewerActions).toContainEqual({ action: 'edition:sell', operations: ['content_edition.publish'] });
  expect(own[4]).toEqual({ ...refs[4]!, error: 'not_found' });
  for (const token of [other, undefined]) {
    const entries = await actions(token, refs);
    expect(operations(entries[0]!)).toContain('realm.get');
    expect(operations(entries[2]!)).toContain('post.get');
    expect(entries[2]!.viewerActions?.map(({ action }) => action)).not.toContain('post:revise');
    expect(operations(entries[2]!)).not.toContain('post.revise');
    expect(operations(entries[2]!)).not.toContain('content_edition.create');
    expect(entries[3]).toEqual({ ...refs[3]!, error: 'not_found' });
  }
  // The advertised owner operation actually publishes the draft on the real kernel.
  await value(
    wire(author, `/v1/contentEditions/${edition.editionId}:publish`, 'POST', {}, edition.editionRevision),
    200,
  );
  expect((await actions(author, [refs[3]!]))[0]!.viewerActions).toContainEqual({
    action: 'edition:sell',
    operations: ['content_edition.publish'],
  });
});

test('explicit native moderator and reader grants offer take-down and report without inventing author authority', async () => {
  await seedGovernanceAuthority(
    native.database.pool,
    routeOf(thread.id)!,
    thread.firstPost.id,
    native.actors.other.actor.accountId,
    ['report:create', 'moderation:takedown'],
  );
  const [entry] = await actions(other);
  const joined = await actions(other, [reference('thread', thread.id), reference('post', thread.firstPost.id)]);
  expect(joined[1]).toEqual(entry);
  expect(operations(entry!)).toContain('report.create');
  expect(operations(entry!)).toContain('post.takedown');
  expect(operations(entry!)).not.toContain('content_edition.create');
});

test('Global moderation applies to the same Thread and Post in a mixed projection', async () => {
  const refs = [reference('thread', thread.id), reference('post', thread.firstPost.id)];
  const baseline = await actions(other, refs);
  expect(operations(baseline[0]!)).not.toContain('thread.takedown');
  const account = native.actors.other.actor.accountId;
  const tx = newId(0);
  // The Global resource differs from the active-account subject.
  await native.database.pool.query(
    `INSERT INTO access.resource_grant
       (route, resource_id, subject_kind, subject_id, subject_role, action, valid, transaction_id)
     VALUES (0,$1,'identity',$2,'','moderation:takedown','(,)',$3)`,
    [GLOBAL_CONTEXT, account, tx],
  );
  try {
    const mixed = await actions(other, refs);
    expect(mixed).toEqual([...(await actions(other, [refs[0]!])), ...(await actions(other, [refs[1]!]))]);
    expect(operations(mixed[0]!)).toContain('thread.takedown');
    expect(operations(mixed[1]!)).toContain('post.takedown');
  } finally {
    await native.database.pool.query(
      'DELETE FROM access.resource_grant WHERE route=0 AND resource_id=$1 AND transaction_id=$2',
      [GLOBAL_CONTEXT, tx],
    );
  }
  expect(await actions(other, refs)).toEqual(baseline);
});

test('mixed discussion advice has exact standalone parity and observes a subsequent action denial', async () => {
  const first = reference('thread', thread.id);
  const post = reference('post', thread.firstPost.id);
  const missing = reference('post', newId(routeOf(thread.id)!));
  const refs = [first, missing, post];
  for (const token of [author, other, undefined]) {
    const expected = [...await actions(token, [first]), ...await actions(token, [missing, post])];
    expect(await actions(token, refs)).toEqual(expected);
  }

  const tx = newId(routeOf(post.id)!);
  await native.database.pool.query(
    "INSERT INTO access.resource_denial(route,resource_id,subject_id,action,reason,valid,transaction_id) " +
      "VALUES ($1,$2,$3,'post:revise','resource','(,)',$4)",
    [routeOf(post.id), post.id, native.actors.author.actor.accountId, tx],
  );
  try {
    const result = await actions(author, refs);
    expect(result[2]).toEqual((await actions(author, [post]))[0]);
    expect(operations(result[2]!)).toContain('post.get');
    expect(operations(result[2]!)).not.toContain('post.revise');
    expect(result[1]).toEqual({ ...missing, error: 'not_found' });
  } finally {
    await native.database.pool.query(
      'DELETE FROM access.resource_denial WHERE route=$1 AND resource_id=$2 AND transaction_id=$3',
      [routeOf(post.id), post.id, tx],
    );
  }
  expect(operations((await actions(author, refs))[2]!)).toContain('post.revise');
});

test('a missing ordinary policy point fails the complete mixed advice without replay', async () => {
  const refs = [reference('thread', thread.id), reference('post', thread.firstPost.id)];
  const originals = new Map<PoolClient, PoolClient['query']>();
  let packets = 0;
  let drop = false;
  const attach = (client: PoolClient) => {
    if (originals.has(client)) return;
    const original = client.query;
    originals.set(client, original);
    client.query = function (this: PoolClient, ...args: unknown[]) {
      const call = args[0] as string | { text?: string };
      const sql = typeof call === 'string' ? call : call?.text;
      if (sql?.includes('"directGrant"') && sql.includes('"roleGrant"')) {
        packets++;
        if (drop) {
          const text = sql.replace(/;?\s*$/, ' LIMIT 0');
          args[0] = typeof call === 'string' ? text : { ...call, text };
        }
      }
      return Reflect.apply(original, this, args);
    } as PoolClient['query'];
  };
  const pool = native.database.pool;
  pool.on('acquire', attach);
  try {
    await actions(other, refs);
    expect(packets).toBe(2);
    drop = true;
    expect((await wire(other, '/v1/viewerActions', 'POST', { resources: refs })).status).toBe(503);
    expect(packets).toBe(3);
  } finally {
    pool.off('acquire', attach);
    for (const [client, original] of originals) client.query = original;
  }
});

test('protected containers, taken-down posts, rootless ancestors and Realm bans conceal action references', async () => {
  const post = reference('post', thread.firstPost.id);
  const update = (visibility: string) =>
    value<{ realm: typeof realm }>(
      wire(author, `/v1/realms/${realm.realmId}`, 'PATCH', { visibility }, realm.headRevisionId),
      200,
    );
  realm = (await update('protected')).realm;
  try {
    for (const viewer of [other, undefined]) {
      expect((await actions(viewer))[0]).toEqual({ ...post, error: 'not_found' });
    }
    expect(operations((await actions(author))[0]!)).toContain('post.get');

    // The reader holds no Thread or Post read grant. Only the Realm is protected.
    const grant = {
      resource: { route: routeOf(realm.realmId)!, id: realm.realmId },
      subject: { kind: 'account', id: native.actors.other.actor.accountId },
      actions: ['realm:read'],
      valid: '(,)',
    };
    const discussion = [reference('thread', thread.id), post];
    const concealed = discussion.map((ref) => ({ ...ref, error: 'not_found' }));
    await value(wire(author, '/v1/grants', 'POST', grant), 201);
    try {
      const [topic, opening] = await actions(other, discussion);
      expect(operations(topic!)).toContain('post.create');
      expect(operations(opening!)).toContain('post.get');
      expect(operations(opening!)).not.toContain('post.revise');
      expect(await actions(undefined, discussion)).toEqual(concealed);

      const { post: reply } = await value<{ post: typeof thread.firstPost }>(
        wire(author, `/v1/threads/${thread.id}/posts`, 'POST', {
          body: fromPlainText('A reply with an independently restricted head'),
          licence: 'CC0-1.0',
        }),
        201,
      );
      const target = reference('post', reply.id);
      expect(operations((await actions(other, [target]))[0]!)).toContain('post.get');
      await value(
        wire(author, `/v1/posts/${reply.id}:restrictRevision`, 'POST', {
          revisionId: reply.revisionId,
          mode: 'hard',
          reason: 'Withdraw this exact reply revision',
        }),
        200,
      );
      expect(await actions(other, [target, post])).toEqual([{ ...target, error: 'not_found' }, opening]);
    } finally {
      await value(wire(author, '/v1/grants:revoke', 'POST', grant), 200);
    }
    expect(await actions(other, discussion)).toEqual(concealed);
  } finally {
    realm = (await update('public')).realm;
  }
  expect(operations((await actions(other))[0]!)).toContain('post.get');
  await native.database.pool.query("UPDATE content.post SET security_revision=security_revision+1, visibility='taken_down' WHERE route=$1 AND post_id=$2", [
    routeOf(post.id),
    post.id,
  ]);
  try {
    expect((await actions(author))[0]).toEqual({ ...post, error: 'not_found' });
  } finally {
    await native.database.pool.query("UPDATE content.post SET security_revision=security_revision+1, visibility='published' WHERE route=$1 AND post_id=$2", [
      routeOf(post.id),
      post.id,
    ]);
  }
  // Parent identity is immutable. Insert a closed two-post cycle with both heads
  // present and one rooted control. Only the control has a path to a null parent.
  const route = routeOf(post.id)!;
  const left = newId(route);
  const right = newId(route);
  const rooted = newId(route);
  const inserted = await native.database.pool.query(
    `WITH links(id, parent, head) AS (
       VALUES ($3::uuid, $4::uuid, $5::uuid), ($4, $3, $6::uuid), ($7::uuid, $2::uuid, $8::uuid)
     ), replies AS (
       INSERT INTO content.post
         (route, thread_id, post_id, reply_to_post_id, author_account_id, head_revision_id,
          visibility, security_revision, recorded_transaction_id)
       SELECT p.route, p.thread_id, l.id, l.parent, p.author_account_id, l.head, 'published', 1, l.head
       FROM content.post p CROSS JOIN links l WHERE p.route=$1 AND p.post_id=$2
       RETURNING route, thread_id, post_id, head_revision_id
     )
     INSERT INTO content.revision
       (route, thread_id, post_id, revision_id, body, body_sha256, search_text, licence, subject_ids,
        board_id, availability, recorded_transaction_id)
     SELECT p.route, p.thread_id, p.post_id, p.head_revision_id, r.body, r.body_sha256, r.search_text, r.licence,
            r.subject_ids, r.board_id, 'available', p.head_revision_id
     FROM replies p JOIN content.revision r ON r.route=p.route AND r.thread_id=p.thread_id
       AND r.post_id=$2 AND r.revision_id=$9`,
    [route, post.id, left, right, newId(route), newId(route), rooted, newId(route), thread.firstPost.revisionId],
  );
  expect(inserted.rowCount).toBe(3);
  const refs = [left, rooted, right].map((id) => reference('post', id));
  const entries = await actions(author, refs);
  expect(entries[0]).toEqual({ ...refs[0]!, error: 'not_found' });
  expect(operations(entries[1]!)).toContain('post.get');
  expect(entries[2]).toEqual({ ...refs[2]!, error: 'not_found' });

  await native.database.pool.query(
    `INSERT INTO community.realm_ban(route,realm_id,account_id,valid,reason,transaction_id)
     VALUES ($1,$2,$3,tstzrange(transaction_timestamp(),NULL,'[)'),'Viewer ban',$4)`,
    [routeOf(realm.realmId), realm.realmId, native.actors.other.actor.accountId, newId(routeOf(realm.realmId)!)],
  );
  try {
    expect((await actions(other))[0]).toEqual({ ...post, error: 'not_found' });
  } finally {
    await native.database.pool.query(
      'DELETE FROM community.realm_ban WHERE route=$1 AND realm_id=$2 AND account_id=$3',
      [routeOf(realm.realmId), realm.realmId, native.actors.other.actor.accountId],
    );
  }
});

test('101 references are rejected before any positive answer', async () => {
  await value(
    wire(author, '/v1/viewerActions', 'POST', {
      resources: Array.from({ length: 101 }, () => reference('post', newId(routeOf(thread.id)!))),
    }),
    400,
  );
});
