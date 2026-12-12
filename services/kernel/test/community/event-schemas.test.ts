import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { Pool } from 'pg';
import { Value } from 'typebox/value';

// The focused acceptance command also runs from the repository root.
await import('reylo/register');
const { realmActors } = await import('./support/realm-actors.ts');
const { createPool } = await import('../../src/database/pool.ts');
const { configureTestReceiptKeys } = await import('../support/receipt-keys.ts');
const { readAccount } = await import('../../src/access/account-data.ts');
const { createRealmMembership } = await import('../../src/community/membership.ts');
const { publish, reject, withdraw } = await import('../../src/community/publication.ts');
const { createRealm, updateRealm } = await import('../../src/community/realm.ts');
const { claimRealmAddress } = await import('../../src/community/realm-address.ts');
const { createPost, createThread, revisePost } = await import('../../src/content/commands.ts');
const { EVENT_TYPES: EVENT_TYPESGetter, readBatch } = await import('../../src/events/log.ts');
const EVENT_TYPES = EVENT_TYPESGetter();
const { newId, routeOf } = await import('../../src/route/route.ts');
const { bootstrapRelease, GLOBAL_CONTEXT } = await import('../../src/semantic/definitions.ts');
const { createSubject, subjectTarget } = await import('../../src/semantic/subject.ts');

const routeKey = new Uint8Array(32).fill(37);
const root = { route: 0, id: GLOBAL_CONTEXT };
const mounted = [
  'access:grant',
  'board:create',
  'board:read',
  'context:read',
  'media:create',
  'post:create',
  'post:erase',
  'post:read',
  'post:revise',
  'reaction:set',
  'realm:create',
  'realm:join',
  'realm:manage',
  'realm:publish',
  'realm:read',
  'subject:read',
  'thread:create',
  'thread:read',
];
const seenCommunity = [
  'com.rezics.community.publication.adopted.v1',
  'com.rezics.community.publication.rejected.v1',
  'com.rezics.community.publication.withdrawn.v1',
  'com.rezics.community.realm.created.v1',
  'com.rezics.community.realm.membership.terminalized.v1',
  'com.rezics.community.realm.membership.v1',
  'com.rezics.community.realm.updated.v1',
  'com.rezics.community.realm.address-activated.v1',
  'com.rezics.community.realm.address-changed.v1',
  'com.rezics.community.realm.address-claim-accepted.v1',
  'com.rezics.community.realm.address-claim-pending.v1',
  'com.rezics.community.realm.address-reserved.v1',
];
const schemaOnly = ['com.rezics.community.realm.address-reservation-skipped.v1'];
const contentCreated = [
  'com.rezics.content.post.created.v1',
  'com.rezics.content.revision.created.v1',
  'com.rezics.content.thread.created.v1',
];

const key = () => randomUUID();
const context = () => ({ idempotencyKey: key(), deadline: Date.now() + 90_000 });
const request = () => ({ ...context(), requestId: key() });

function describe(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const extra = error as Error & { code?: string; detail?: string };
  return [extra.name, extra.code, extra.message, extra.detail].filter(Boolean).join(': ');
}

async function step<T>(name: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw new Error(`${name} failed: ${describe(error)}`, { cause: error });
  }
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('event data is not an object');
  return value as Record<string, unknown>;
}

function schemaOf(type: string) {
  if (!Object.hasOwn(EVENT_TYPES, type)) return undefined;
  return EVENT_TYPES[type as keyof typeof EVENT_TYPES];
}

function rejectsExtra(type: string, data: Record<string, unknown>) {
  const schema = schemaOf(type);
  if (!schema) throw new Error(`missing schema ${type}`);
  expect(Value.Check(schema, data)).toBe(true);
  expect(Value.Check(schema, { ...data, unexpected: true })).toBe(false);
}

let pool: ReturnType<typeof createPool>;
let admin: Pool;
let f: Awaited<ReturnType<typeof realmActors>>;

beforeAll(async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  pool = createPool(url);
  configureTestReceiptKeys(pool);
  admin = new Pool({ connectionString: url });
  f = await realmActors(pool, admin, mounted, { events: true });
}, 60_000);

afterAll(async () => {
  await f?.close();
  await pool?.end();
  await admin?.end();
});

test('community and content commands leave a log readBatch decodes, each emitted type closed', async () => {
  const actor = f.actor;
  const deps = () => ({
    clock: () => new Date(),
    pool,
    access: f.access,
    routeKey,
    deadlineNow: () => Date.now(),
  });
  await step('release', () => bootstrapRelease(pool, bundledRelease));
  await step('grant realm', () => f.grant(actor.accountId, root, 'realm:create'));

  const realm = await step('create realm', () =>
    createRealm(
      deps(),
      actor,
      {
        title: 'First Realm',
        summary: 'A community',
        visibility: 'public',
        contextId: GLOBAL_CONTEXT,
      },
      context(),
    ),
  );
  const realmUpdated = await step('update realm', () =>
    updateRealm(
      deps(),
      actor,
      { realmId: realm.value.realmId, expectedHead: realm.value.revisionId, title: 'First Realm revised' },
      context(),
    ),
  );
  const claimed = await step('claim address', () =>
    claimRealmAddress(
      deps(),
      actor,
      { realmId: realm.value.realmId, expectedHead: realmUpdated.value.revisionId, address: 'cataloguealpha' },
      context(),
    ),
  );
  const moved = await step('claim replacement address', () =>
    claimRealmAddress(
      deps(),
      actor,
      { realmId: realm.value.realmId, expectedHead: claimed.value.revisionId, address: 'cataloguebeta' },
      context(),
    ),
  );
  await step('accept current address', () =>
    claimRealmAddress(
      deps(),
      actor,
      { realmId: realm.value.realmId, expectedHead: moved.value.revisionId, address: 'cataloguebeta' },
      context(),
    ),
  );

  await step('grant join', () =>
    f.grant(actor.accountId, { route: routeOf(realm.value.realmId)!, id: realm.value.realmId }, 'realm:join'),
  );
  const account = await readAccount(pool, routeOf(actor.accountId)!, actor.accountId);
  if (!account) throw new Error('missing account');
  const membership = createRealmMembership({
    clock: () => new Date(),
    deadlineNow: () => Date.now(),
    pool,
    access: f.access,
  });
  const reservation = {
    accountId: actor.accountId,
    principal: { kind: 'realm' as const, id: realm.value.realmId },
    reservationId: newId(routeOf(actor.accountId)!),
  };
  await step('publish membership', () =>
    membership.publish(
      { actor, account, deadline: Date.now() + 90_000 },
      {
        kind: 'membership',
        principal: reservation.principal,
        memberAccountId: actor.accountId,
        role: 'member',
        authorization: key(),
      },
      reservation,
      key(),
    ),
  );
  await step('terminalize membership', () =>
    membership.terminalize({ ...reservation, reservationId: newId(routeOf(actor.accountId)!) }, key()),
  );

  async function subject(type: string, inScheme?: string) {
    const idempotencyKey = key();
    const item = {
      type,
      labels: { en: type },
      ...(inScheme === undefined
        ? {}
        : {
            statements: {
              'skos:inScheme': [{ property: { id: 'skos:inScheme' }, value: { type: 'value', content: inScheme } }],
            },
          }),
    };
    const created = await createSubject(pool, {
      actor,
      target: subjectTarget(routeKey, actor.accountId, idempotencyKey),
      idempotencyKey,
      digest: createHash('sha256').update(JSON.stringify(item)).digest(),
      item,
      release: { digest: bundledDigest, release: bundledRelease },
      authorize: async () => true,
      deadline: Date.now() + 90_000,
    });
    return created.subject.id;
  }

  const schemeId = await step('scheme', () => subject('skos:ConceptScheme'));
  const conceptId = await step('concept', () => subject('skos:Concept', schemeId));
  const adopted = await step('publish', () =>
    publish(deps(), actor, { realmId: realm.value.realmId, subjectId: conceptId }, context()),
  );
  const withdrawn = await step('withdraw', () =>
    withdraw(
      deps(),
      actor,
      { realmId: realm.value.realmId, subjectId: conceptId, expectedHead: adopted.value.publicationId },
      context(),
    ),
  );
  await step('reject', () =>
    reject(
      deps(),
      actor,
      { realmId: realm.value.realmId, subjectId: conceptId, expectedHead: withdrawn.value.publicationId },
      context(),
    ),
  );
  const thread = await step('thread', () =>
    createThread(
      deps(),
      actor,
      {
        title: 'Catalogue thread',
        body: fromPlainText('First exact authored body'),
        licence: 'MIT',
        subjectIds: [],
        placeId: realm.value.realmId,
        visibility: 'published',
      },
      request(),
    ),
  );
  const post = await step('post', () =>
    createPost(
      deps(),
      actor,
      {
        threadId: thread.value.threadId,
        body: fromPlainText('A reply'),
        licence: 'MIT',
        subjectIds: [],
      },
      request(),
    ),
  );
  await step('revision', () =>
    revisePost(
      deps(),
      actor,
      {
        threadId: thread.value.threadId,
        itemId: post.value.itemId,
        body: fromPlainText('A revised reply'),
        licence: 'MIT',
        expectedRevisionId: post.value.revisionId,
      },
      request(),
    ),
  );

  const seen = new Set<string>();
  const payloads = new Map<string, Record<string, unknown>[]>();
  const partitions = await pool.query<{ partition_no: number }>(
    'SELECT partition_no FROM core.partition WHERE position > 0 ORDER BY partition_no',
  );
  expect(partitions.rows.length).toBeGreaterThan(0);
  for (const row of partitions.rows) {
    for (;;) {
      const result = await readBatch(pool, {
        consumer: 'community_event_schemas',
        partition: row.partition_no,
        apply: async (envelopes) => {
          for (const envelope of envelopes) {
            for (const event of envelope.events) {
              seen.add(event.type);
              const list = payloads.get(event.type) ?? [];
              list.push(record(event.data));
              payloads.set(event.type, list);
            }
          }
        },
      });
      if (result.status === 'busy') continue;
      if (result.status === 'stopped') {
        const failed = await pool.query(
          `SELECT position::text, event_seq, type, data FROM core.outbox
           WHERE partition_no = $1 AND position > $2 ORDER BY position, event_seq LIMIT 3`,
          [row.partition_no, result.position.toString()],
        );
        throw new Error(
          `${result.reason} on partition ${row.partition_no} after ${result.position}: ${JSON.stringify(failed.rows)}`,
        );
      }
      if (result.envelopes === 0) break;
    }
  }

  expect([...seen].filter((type) => type.startsWith('com.rezics.community.')).sort()).toEqual(seenCommunity);
  expect([...seen].filter((type) => type.startsWith('com.rezics.content.')).sort()).toEqual(contentCreated);
  for (const type of [...seenCommunity, ...schemaOnly, ...contentCreated]) {
    for (const data of payloads.get(type) ?? []) rejectsExtra(type, data);
  }
  const accepted = payloads.get('com.rezics.community.realm.address-claim-accepted.v1') ?? [];
  expect(accepted.some((data) => !Object.hasOwn(data, 'revisionId'))).toBe(true);
  expect(accepted.some((data) => Object.hasOwn(data, 'revisionId'))).toBe(true);
  const reserved = payloads.get('com.rezics.community.realm.address-reserved.v1')?.[0];
  if (!reserved) throw new Error('missing reserved address payload');
  rejectsExtra('com.rezics.community.realm.address-reservation-skipped.v1', reserved);
  const joined = payloads.get('com.rezics.community.realm.membership.v1')?.[0];
  if (!joined) throw new Error('missing membership payload');
  rejectsExtra('com.rezics.community.realm.membership.v1', { ...joined, role: null });
  const threadSchema = schemaOf('com.rezics.content.thread.created.v1');
  const postSchema = schemaOf('com.rezics.content.post.created.v1');
  const revisionSchema = schemaOf('com.rezics.content.revision.created.v1');
  expect(threadSchema).toBeDefined();
  expect(postSchema).toBeDefined();
  expect(revisionSchema).toBeDefined();
  expect(threadSchema).not.toBe(postSchema);
  expect(postSchema).not.toBe(revisionSchema);
  expect(threadSchema).not.toBe(revisionSchema);
}, 60_000);
