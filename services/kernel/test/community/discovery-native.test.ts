import { afterAll, beforeAll, expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createContentSystemWithOrdinaryScopes, type ContentSystem } from '../content/support/system.ts';
import { productionActions } from '../support/production-actions.ts';
import { listRealmDiscovery, type DiscoveryPage } from '../../src/community/discovery.ts';
import { projectRealmDiscovery } from '../../src/community/discovery-projection.ts';
import { expireRealmDiscovery } from '../../src/community/discovery-expiry.ts';
import { observeSql } from '../content/support/sql-observer.ts';
import { deliverDiscoveryDeltas } from './discovery-delivery.ts';
import { routeOf } from '../../src/route/route.ts';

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
      /^(account|access|space|realm|board|thread|post|subject|context|definitions|statement|document|copy|moderation|exposure|report|rating|follow|reaction|openapi):/.test(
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
      body: JSON.stringify(body),
    }),
  );
  expect(response.status).toBe(method === 'POST' ? 201 : 200);
  return response.json();
}
async function realmInSpace(visibility: 'public' | 'protected', title = 'Discovery Realm') {
  const { space } = await call('/v1/spaces', { title: 'Discovery host' });
  const { realm } = await call('/v1/realms', {
    spaceId: space.spaceId,
    title,
    summary: '  Current\n summary  ',
    contextId: GLOBAL_CONTEXT,
    visibility,
  });
  return { realm, space };
}
async function community(visibility: 'public' | 'protected' = 'public') {
  let { realm, space } = await realmInSpace(visibility);
  const { subject: scheme } = await call('/v1/subjects', { type: 'skos:ConceptScheme', labels: { en: 'Boards' } });
  ({ realm } = await call(
    `/v1/realms/${realm.realmId}/boardScheme`,
    { schemeId: scheme.id },
    undefined,
    'PUT',
    realm.headRevisionId,
  ));
  const { subject: concept } = await call('/v1/subjects', {
    type: 'skos:Concept',
    labels: { en: 'Discussion' },
    statements: {
      'skos:inScheme': [{ property: { id: 'skos:inScheme' }, value: { type: 'value', content: scheme.id } }],
    },
  });
  const { board } = await call(`/v1/realms/${realm.realmId}/boards`, {
    conceptId: concept.id,
    title: 'Discussion',
    visibility: 'published',
  });
  return { realm, board, space };
}
async function start(boardId: string) {
  return call('/v1/threads', {
    boardId,
    title: 'A real start',
    body: fromPlainText('Discussion'),
    licence: 'MIT',
    subjectIds: [],
    visibility: 'published',
  });
}
async function catchUp(realmId: string) {
  await deliverDiscoveryDeltas(system.database.pool, realmId);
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

function readDirectory(sort: 'all' | 'popular', limit: number, cursor?: string) {
  const url = new URL('https://content.test/v1/realms/discovery');
  url.searchParams.set('sort', sort);
  url.searchParams.set('limit', String(limit));
  if (cursor !== undefined) url.searchParams.set('cursor', cursor);
  return system.kernel.handle(new Request(url));
}

test('native public Popular and Trending Realm discovery ranks real bounded windows, honors original source and current lifecycle privacy, signed cursor and due expiry', async () => {
  const control = await community();
  const publicRealm = await community();
  const privateRealm = await community('protected');
  const quiet = await realmInSpace('public', 'Quiet Realm without a board');
  await start(publicRealm.board.id); // first day, inclusive Popular boundary at cutoff +30
  await start(privateRealm.board.id); // never becomes evidence after publication
  await time(first + 29 * DAY);
  await start(control.board.id);
  await start(publicRealm.board.id);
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
    spaceId: publicRealm.space.spaceId,
    name: 'Discovery Realm',
    description: 'Current summary',
    avatar: null,
  });
  const directQuiet = await system.kernel.handle(new Request(`https://content.test/v1/realms/${quiet.realm.realmId}`));
  expect(directQuiet.status).toBe(200);
  const observer = observeSql(system.database.pool);
  try {
    const trending = await page('trending');
    expect(trending.realms.map((r) => r.realmId)).toEqual([control.realm.realmId, publicRealm.realm.realmId].sort());
    const hostReads = observer.records.filter(({ statement }) =>
      /(?:FROM|JOIN) community\.space_revision\b/i.test(statement),
    );
    expect(hostReads.length).toBeGreaterThan(0);
    expect(hostReads.length).toBeLessThanOrEqual(4);
  } finally {
    await observer.close();
  }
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

  // The now-protected ranked Realm occupies a raw key but supplies no directory card.
  const byIdentity = [
    { id: control.realm.realmId, visible: true },
    { id: quiet.realm.realmId, visible: true },
    { id: privateRealm.realm.realmId, visible: true },
    { id: publicRealm.realm.realmId, visible: false },
  ].sort((left, right) => routeOf(left.id)! - routeOf(right.id)! || left.id.localeCompare(right.id));
  let cursor: string | undefined;
  for (const candidate of byIdentity) {
    const response = await readDirectory('all', 1, cursor);
    expect(response.status).toBe(200);
    const directory = (await response.json()) as DiscoveryPage;
    expect(directory.realms.map((realm) => realm.realmId)).toEqual(candidate.visible ? [candidate.id] : []);
    expect(directory.next).toBeString();
    if (!candidate.visible) expect(Buffer.from(directory.next!, 'base64url').includes(candidate.id)).toBe(false);
    if (cursor === undefined) {
      expect((await readDirectory('popular', 1, directory.next!)).status).toBe(400);
      expect((await readDirectory('all', 2, directory.next!)).status).toBe(400);
      expect((await readDirectory('all', 1, popular.next!)).status).toBe(400);
    }
    cursor = directory.next!;
  }
  const terminal = await readDirectory('all', 1, cursor);
  expect(terminal.status).toBe(200);
  expect(await terminal.json()).toEqual({ realms: [], next: null });
  await catchUp(publicRealm.realm.realmId);
  await start(privateRealm.board.id); // genuinely public new epoch start, today is still excluded
  await catchUp(privateRealm.realm.realmId);
  expect((await page('popular')).realms.map((r) => r.realmId)).toEqual([control.realm.realmId]);
  await time(first + 31 * DAY - 1000);
  const beforeMidnight = await page('popular', undefined, 1);
  expect(beforeMidnight.next).not.toBeNull();
  await time(first + 31 * DAY);
  expect((await readDirectory('all', 1, cursor)).status).toBe(409);
  await expireRealmDiscovery(system.database.pool, { clock, deadlineNow: () => Date.now() });
  expect((await page('trending')).realms.map((r) => r.realmId)).toEqual([privateRealm.realm.realmId]);
  await expect(page('popular', beforeMidnight.next!, 1)).rejects.toMatchObject({ code: 'stale_cursor' });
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
