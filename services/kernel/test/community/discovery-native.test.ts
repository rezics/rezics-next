import { afterAll, beforeAll, expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createContentSystemWithOrdinaryScopes, type ContentSystem } from '../content/support/system.ts';
import { productionActions } from '../support/production-actions.ts';
import { listRealmDiscovery, type DiscoveryPage } from '../../src/community/discovery.ts';
import { projectRealmDiscovery } from '../../src/community/discovery-projection.ts';
import { expireRealmDiscovery } from '../../src/community/discovery-expiry.ts';
import { projectBatch } from '../../src/events/log.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { createDiscoveryMutationEffect } from '../../src/content/discovery-mutation.ts';

let system: ContentSystem;
let current: Date;
const clock = () => current;
const DAY = 86_400_000;
let first: number;

beforeAll(async () => {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
  system = await createContentSystemWithOrdinaryScopes(
    { databaseUrl },
    [...productionActions().keys()].filter((action) =>
      /^(account|access|realm|board|thread|post|subject|context|definitions|statement|document|copy|moderation|exposure|report|rating|follow|reaction|openapi):/.test(
        action,
      ),
    ),
  );
  await bootstrapRelease(system.database.pool, bundledRelease);
  first = Math.floor(Date.now() / DAY) * DAY + DAY;
  await time(first);
}, 120_000);
afterAll(async () => {
  await system?.close();
});

async function time(value: number) {
  current = new Date(value);
  await system.clock.setCommandTime(current.toISOString());
}
async function call(
  path: string,
  body: unknown,
  credential = system.actors.author,
  method = 'POST',
  etag?: string,
): Promise<any> {
  const response = await system.kernel.handle(
    new Request(`https://content.test${path}`, {
      method,
      headers: {
        authorization: `Bearer ${credential.bearer}`,
        'content-type': 'application/json',
        'Idempotency-Key': JSON.stringify(crypto.randomUUID()),
        ...(etag ? { 'If-Match': JSON.stringify(etag) } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  expect(response.status).toBe(method === 'POST' && !path.endsWith('/removal') ? 201 : 200);
  return response.json();
}
async function createRealm(visibility: 'public' | 'protected', title = 'Discovery Realm') {
  const { realm } = await call('/v1/realms', {
    title,
    summary: '  Current\n summary  ',
    contextId: GLOBAL_CONTEXT,
    visibility,
  });
  return { realm };
}

function readDirectory(sort: 'all' | 'popular', limit: number, cursor?: string) {
  const url = new URL('https://content.test/v1/realms/discovery');
  url.searchParams.set('sort', sort);
  url.searchParams.set('limit', String(limit));
  if (cursor !== undefined) url.searchParams.set('cursor', cursor);
  return system.kernel.handle(new Request(url));
}
async function start(placeId: string) {
  const { thread } = await call('/v1/threads', {
    placeId,
    title: 'A real start',
    body: fromPlainText('Discussion'),
    licence: 'MIT',
    subjectIds: [],
    visibility: 'published',
  });
  const pool = system.database.pool;
  const source = createDiscoveryMutationEffect(pool);
  for (;;) {
    const result = await projectBatch(pool, {
      partition: partitionOf(routeOf(thread.id)!),
      consumer: 'realm_directory_native_contributions',
      async apply(envelopes) {
        for (const envelope of envelopes)
          for (const event of envelope.events) if (source.types.includes(event.type)) await source.run(event);
      },
    });
    if (result.status !== 'read') throw new Error('Native discovery contribution log unavailable');
    if (!result.envelopes) return;
  }
}
async function catchUp(realmId: string) {
  // Every step is the production pool reader; no manufactured source record is accepted.
  while (await projectRealmDiscovery(system.database.pool, realmId, { clock, deadlineNow: () => Date.now() })) {
    /* bounded committed pages */
  }
}
function page(sort: 'popular' | 'trending', cursor?: string, limit = 20): Promise<DiscoveryPage> {
  return listRealmDiscovery(
    {
      pool: system.database.pool,
      access: system.access,
      tokens: system.tokenKeys,
      clock,
      deadlineNow: () => Date.now(),
    },
    Date.now() + 30_000,
    { sort, limit, ...(cursor ? { cursor } : {}) },
  );
}

test('native public Popular and Trending Realm discovery ranks real bounded windows, honors original source and current lifecycle privacy, signed cursor and due expiry', async () => {
  const control = await createRealm('public');
  const publicRealm = await createRealm('public');
  const privateRealm = await createRealm('protected');
  await start(publicRealm.realm.realmId); // first day, inclusive Popular boundary at cutoff +30
  await start(privateRealm.realm.realmId); // never becomes evidence after publication
  await time(first + 29 * DAY);
  await start(control.realm.realmId);
  await start(publicRealm.realm.realmId);
  await time(first + 30 * DAY);
  const publicNow = await call(
    `/v1/realms/${privateRealm.realm.realmId}`,
    { visibility: 'public' },
    undefined,
    'PATCH',
    privateRealm.realm.headRevisionId,
  );
  await catchUp(control.realm.realmId);
  await catchUp(publicRealm.realm.realmId);
  await catchUp(privateRealm.realm.realmId);
  await expireRealmDiscovery(system.database.pool, { clock, deadlineNow: () => Date.now() });
  const popular = await page('popular', undefined, 1);
  expect(popular.realms.map((r) => r.realmId)).toEqual([publicRealm.realm.realmId]);
  expect(popular.realms[0]).toEqual({
    realmId: publicRealm.realm.realmId,
    address: null,
    name: 'Discovery Realm',
    visibility: 'public',
    joinPolicy: 'open',
    description: 'Current summary',
    avatar: null,
  });
  expect((await page('trending')).realms.map((r) => r.realmId)).toEqual(
    [control.realm.realmId, publicRealm.realm.realmId].sort(),
  );
  await catchUp(publicRealm.realm.realmId); // genuine no-effect replay cannot count twice
  expect((await page('popular', popular.next!, 1)).realms.map((r) => r.realmId)).toEqual([control.realm.realmId]);
  await expect(page('trending', popular.next!, 1)).rejects.toMatchObject({ code: 'invalid_cursor' });

  // Current native gate wins even before the derived consumer catches up.
  await call(
    `/v1/realms/${publicRealm.realm.realmId}`,
    { visibility: 'protected' },
    undefined,
    'PATCH',
    publicRealm.realm.headRevisionId,
  );
  const sparse = await page('popular', undefined, 1);
  expect(sparse.realms).toEqual([]);
  expect(sparse.next).not.toBeNull();
  expect(Buffer.from(sparse.next!, 'base64url').includes(publicRealm.realm.realmId)).toBe(false);
  await catchUp(publicRealm.realm.realmId);
  await expect(page('popular', popular.next!, 1)).rejects.toMatchObject({ code: 'stale_cursor' });
  await start(privateRealm.realm.realmId); // genuinely public new epoch start, today is still excluded
  await catchUp(privateRealm.realm.realmId);
  expect((await page('popular')).realms.map((r) => r.realmId)).toEqual([control.realm.realmId]);
  const { realm: unlisted } = await call(
    `/v1/realms/${control.realm.realmId}`,
    { discoverability: 'unlisted' },
    undefined,
    'PATCH',
    control.realm.headRevisionId,
  );
  expect((await page('popular')).realms).toEqual([]);
  await start(control.realm.realmId);
  await call(
    `/v1/realms/${control.realm.realmId}`,
    { discoverability: 'listed' },
    undefined,
    'PATCH',
    unlisted.headRevisionId,
  );
  await catchUp(control.realm.realmId);
  await time(first + 31 * DAY);
  await expireRealmDiscovery(system.database.pool, { clock, deadlineNow: () => Date.now() });
  expect((await page('trending')).realms.map((r) => r.realmId)).toEqual([privateRealm.realm.realmId]);
  expect((await page('popular')).realms.map((r) => r.realmId)).toEqual([privateRealm.realm.realmId]);
  await expect(page('popular', popular.next!, 1)).rejects.toMatchObject({ code: 'invalid_cursor' });
  await time(first + 32 * DAY);
  await expireRealmDiscovery(system.database.pool, { clock, deadlineNow: () => Date.now() });
  expect((await page('trending')).realms).toEqual([]);
  await time(first + 62 * DAY);
  await expireRealmDiscovery(system.database.pool, { clock, deadlineNow: () => Date.now() });
  expect((await page('popular')).realms).toEqual([]);
  // Retaining Context is an identity invariant, never permission to fall back to Global.
  expect(publicNow.realm.contextId).toBe(GLOBAL_CONTEXT);
}, 120_000);

async function allDirectoryPages() {
  const pages: { ids: string[]; hasNext: boolean }[] = [];
  let cursor: string | undefined;
  let firstCursor: string | undefined;
  // Includes up to three ranking-test fixtures, two public witnesses, and the terminal read.
  for (let step = 0; step < 6; step++) {
    const response = await readDirectory('all', 1, cursor);
    expect(response.status).toBe(200);
    const { realms, next } = (await response.json()) as DiscoveryPage;
    pages.push({ ids: realms.map(({ realmId }) => realmId), hasNext: next !== null });
    if (next === null) return { pages, firstCursor };
    firstCursor ??= next;
    cursor = next;
  }
  throw new Error('Expected the fixture directory to terminate within six pages');
}

test('native All shows only listed introductions and preserves pagination across hidden, unlisted and removed Realms', async () => {
  const { realm: quiet } = await createRealm('public', 'Quiet Realm');
  const { realm: other } = await createRealm('public', 'Second public Realm');
  const direct = await system.kernel.handle(new Request(`https://content.test/v1/realms/${quiet.realmId}`));
  expect(direct.status).toBe(200);
  const ranked = await readDirectory('popular', 20);
  expect(ranked.status).toBe(200);
  expect(((await ranked.json()) as DiscoveryPage).realms.some(({ realmId }) => realmId === quiet.realmId)).toBe(false);

  const baseline = await allDirectoryPages();
  expect(baseline.pages.flatMap(({ ids }) => ids)).toEqual(expect.arrayContaining([quiet.realmId, other.realmId]));
  expect(baseline.pages.at(-1)).toEqual({ ids: [], hasNext: false });

  const invitation = await createRealm('protected', 'Concealed Realm');
  expect((await allDirectoryPages()).pages).toEqual(baseline.pages);

  const invitationPath = `/v1/realms/${invitation.realm.realmId}`;
  const { realm: listed } = await call(
    invitationPath,
    { discoverability: 'listed', joinPolicy: 'approval_required' },
    undefined,
    'PATCH',
    invitation.realm.headRevisionId,
  );
  const card = async () => {
    const response = await readDirectory('all', 20);
    expect(response.status).toBe(200);
    return ((await response.json()) as DiscoveryPage).realms.find(({ realmId }) => realmId === listed.realmId);
  };
  expect(await card()).toEqual({
    realmId: listed.realmId,
    address: null,
    name: 'Concealed Realm',
    visibility: 'protected',
    joinPolicy: 'approval_required',
    description: '',
    avatar: null,
  });
  await call(
    invitationPath,
    { visibility: 'public', discoverability: 'unlisted' },
    undefined,
    'PATCH',
    listed.headRevisionId,
  );
  expect((await system.kernel.handle(new Request(`https://content.test${invitationPath}`))).status).toBe(200);
  expect((await allDirectoryPages()).pages).toEqual(baseline.pages);

  const { realm: removed } = await createRealm('public', 'Removed Realm');
  const path = `/v1/realms/${removed.realmId}`;
  const { container } = await call(`${path}/lifecycle`, undefined, system.actors.author, 'GET');
  const result = await call(
    `${path}/removal`,
    { expectedVersion: container.version, reason: 'Remove the directory witness' },
    system.actors.author,
    'POST',
    container.headRevisionId,
  );
  expect(result.container.state).toBe('removed');
  expect((await allDirectoryPages()).pages).toEqual(baseline.pages);

  expect(baseline.firstCursor).toBeDefined();
  expect((await readDirectory('popular', 1, baseline.firstCursor)).status).toBe(400);
  expect((await readDirectory('all', 2, baseline.firstCursor)).status).toBe(400);
  await time(clock().getTime() + 16 * 60_000);
  expect((await readDirectory('all', 1, baseline.firstCursor)).status).toBe(409);
}, 120_000);
