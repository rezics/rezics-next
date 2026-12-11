import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { Pool } from 'pg';
import { createAccess } from '../../src/access/index.ts';
import { deriveAccess } from '../../src/access/derived-access.ts';
import { createPool } from '../../src/database/pool.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { openApiDocument } from '../../src/http/openapi.ts';
import { listSitemapRealms, type SitemapRealmItem } from '../../src/community/sitemap.ts';
import type { Access } from '../../src/request/access.ts';
import { newId } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { decodeListCursor } from '../../src/tokens/list-cursor.ts';

const route = 0x4321;
const creator = newId(0x1234);
const at = '2026-10-01T00:00:00.000Z';
const now = Date.parse('2026-10-30T00:00:00.000Z');
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(93)]]) };
let admin: Pool;
let pool: Pool;
let kernel: ReturnType<typeof createKernel>;
let access: Access;
const denied = new Set<string>();
const observations = new Map<string, number>();
let afterAuthorize: ((id: string, action: string, count: number) => Promise<void>) | undefined;

beforeAll(() => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  admin = new Pool({ connectionString: url, max: 1 });
  pool = createPool(url);
  pool.options.max = 1;
  kernel = createKernel({
    pool,
    routeKey: new Uint8Array(32).fill(92),
    tokens,
    clock: () => new Date(now),
    access(config) {
      const native = createAccess(config);
      access = deriveAccess(native, {
        async authorize(client, actor, action, resource, evidence, time) {
          expect(actor.kind).toBe('anonymous');
          const count = (observations.get(resource.id) ?? 0) + 1;
          observations.set(resource.id, count);
          const allowed = await native.authorize(client, actor, action, resource, evidence, time);
          await afterAuthorize?.(resource.id, action, count);
          return allowed && !denied.has(resource.id);
        },
      });
      return access;
    },
  });
});

beforeEach(async () => {
  denied.clear();
  observations.clear();
  afterAuthorize = undefined;
  await admin.query('TRUNCATE community.realm, community.realm_revision, community.realm_address_claim CASCADE');
});

afterAll(async () => {
  await pool?.end();
  await admin?.end();
});

async function claim(realmId: string, address: string, state: 'active' | 'pending' | 'reserved' = 'active') {
  const addressRoute = createHash('sha256').update(address).digest().readUInt16BE(0);
  await admin.query(
    `INSERT INTO community.realm_address_claim
    (route,normalized_address,realm_id,state,expires_at,reserved_until,transaction_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT (route,normalized_address) DO UPDATE SET
      realm_id=EXCLUDED.realm_id,state=EXCLUDED.state,expires_at=EXCLUDED.expires_at,reserved_until=EXCLUDED.reserved_until`,
    [
      addressRoute,
      address,
      realmId,
      state,
      state === 'pending' ? '2026-11-01' : null,
      state === 'reserved' ? '2026-11-01' : null,
      newId(addressRoute),
    ],
  );
}

async function realm(address: string | null = null, visibility: 'public' | 'protected' = 'public') {
  const id = newId(route);
  const revision = newId(route);
  await admin.query('BEGIN');
  try {
    await admin.query(
      `INSERT INTO community.realm
      (route,realm_id,state,visibility,context_id,head_revision_id,created_at,creator)
      VALUES ($1,$2,'active',$3,$4,$5,$6,$7)`,
      [route, id, visibility, GLOBAL_CONTEXT, revision, at, creator],
    );
    await admin.query(
      `INSERT INTO community.realm_revision
      (route,realm_id,revision_id,predecessor,title,summary,visibility,context_id,created_at,author,address)
      VALUES ($1,$2,$3,NULL,'Sitemap Realm','',$4,$5,$6,$7,$8)`,
      [route, id, revision, visibility, GLOBAL_CONTEXT, at, creator, address],
    );
    await admin.query('COMMIT');
  } catch (error) {
    await admin.query('ROLLBACK');
    throw error;
  }
  if (address !== null) await claim(id, address);
  return { id, revision, address };
}

async function page(feed: 'realms' | 'spaces', limit = 1000, cursor?: string, bearer?: string) {
  const query = new URLSearchParams({ limit: String(limit), ...(cursor ? { cursor } : {}) });
  const response = await kernel.handle(
    new Request(`http://kernel.test/v1/sitemap/${feed}?${query}`, {
      headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
    }),
  );
  return {
    status: response.status,
    body: response.headers.get('content-type')?.includes('json') ? await response.json() : {},
  };
}

async function moveRealmHead(target: Awaited<ReturnType<typeof realm>>, address: string | null, time: string) {
  const revision = newId(route);
  await admin.query('BEGIN');
  try {
    await admin.query(
      `INSERT INTO community.realm_revision
      (route,realm_id,revision_id,predecessor,address,title,summary,created_at,author,visibility,context_id)
      VALUES ($1,$2,$3,$4,$5,'Changed home','',$6,$7,'public',$8)`,
      [route, target.id, revision, target.revision, address, time, creator, GLOBAL_CONTEXT],
    );
    await admin.query('UPDATE community.realm SET head_revision_id=$3 WHERE route=$1 AND realm_id=$2', [
      route,
      target.id,
      revision,
    ]);
    await admin.query('COMMIT');
  } catch (error) {
    await admin.query('ROLLBACK');
    throw error;
  }
}

async function changeLifecycle(target: string, assignment: string) {
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('rezics.discovery_transaction_id', $1, true)", [crypto.randomUUID()]);
    await client.query(`UPDATE community.realm SET ${assignment} WHERE route=$1 AND realm_id=$2`, [route, target]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

test('public addressed and addressless Realms each have one destination', async () => {
  const addressed = await realm('community-home');
  const addressless = await realm();
  const response = await page('realms');
  expect(response.status).toBe(200);
  expect(response.body.items).toEqual(
    [addressed, addressless]
      .map((target) => ({
        id: target.id,
        lastModified: at,
        canonicalDestination: { kind: 'realm', realmId: target.id, address: target.address },
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  );
  expect(observations.get(addressed.id)).toBe(2);
});

test('native HTTP contract exposes only the Realm sitemap', async () => {
  const document = openApiDocument(kernel);
  const operation = document.paths['/v1/sitemap/realms']!.get!;
  expect(operation.operationId).toBe('sitemap_realms.list');
  expect(operation['x-exposure']).toBe('public');
  expect(operation.parameters).toMatchObject([{ name: 'cursor' }, { name: 'limit' }]);
  expect(document.paths['/v1/sitemap/spaces']).toBeUndefined();
  expect(JSON.stringify(operation.responses!['200'])).toContain('canonicalDestination');
});

test('protected, denied and removed Realms have no sitemap entry', async () => {
  await realm('protected-home', 'protected');
  const deniedRealm = await realm('denied-home');
  denied.add(deniedRealm.id);
  const removed = await realm('removed-home');
  await changeLifecycle(removed.id, "state='removed', removed_at=now(), remover_role='owner'");
  expect((await page('realms')).body.items).toEqual([]);
});

test('pending, reserved, missing and foreign claims conceal stale addresses', async () => {
  const other = await realm('other-home', 'protected');
  for (const state of ['pending', 'reserved', 'missing', 'foreign'] as const) {
    const address = `${state}-home`;
    const target = await realm(address);
    if (state === 'missing') {
      await admin.query('DELETE FROM community.realm_address_claim WHERE normalized_address=$1', [address]);
    } else {
      await claim(state === 'foreign' ? other.id : target.id, address, state === 'foreign' ? 'active' : state);
    }
  }
  expect((await page('realms')).body.items).toEqual([]);
});

test('final disclosure rejects lifecycle changes, new heads and revoked anonymous access', async () => {
  for (const change of ['removed', 'cycle', 'head', 'permission'] as const) {
    const target = await realm(`race-${change}`);
    afterAuthorize = async (id, action, count) => {
      if (id !== target.id || action !== 'realm:read' || count !== 2) return;
      if (change === 'removed') await changeLifecycle(id, "state='removed', removed_at=now(), remover_role='owner'");
      if (change === 'cycle') await changeLifecycle(id, 'lifecycle_version=lifecycle_version+2');
      if (change === 'head') await moveRealmHead(target, 'unclaimed-new-home', '2026-10-02T00:00:00.000Z');
      if (change === 'permission') denied.add(id);
    };
    expect((await page('realms')).body.items).toEqual([]);
    afterAuthorize = undefined;
    denied.add(target.id);
  }
});

test('lastModified includes actual Realm revision and publication-policy changes while native id stays fixed', async () => {
  const carried = await realm('old-home');
  const changedAt = '2026-10-03T00:00:00.000Z';
  await moveRealmHead(carried, 'new-home', changedAt);
  await claim(carried.id, 'old-home', 'reserved');
  await claim(carried.id, 'new-home');
  let item = (await page('realms')).body.items[0] as SitemapRealmItem;
  expect(item).toEqual({
    id: carried.id,
    lastModified: changedAt,
    canonicalDestination: { kind: 'realm', realmId: carried.id, address: 'new-home' },
  });
  const board = newId(route);
  await admin.query(
    `INSERT INTO content.publication_policy
    (route,board_id,realm_id,title,visibility,security_revision,recorded_transaction_id,created_at)
    VALUES ($1,$2,$3,'New policy','published',1,$2,$4)`,
    [route, board, carried.id, '2026-10-04T00:00:00.000Z'],
  );
  item = (await page('realms')).body.items[0];
  expect(item.lastModified).toBe('2026-10-04T00:00:00.000000Z');
  expect(item.id).toBe(carried.id);
});

test('bounded suppression advances the signed native cursor without refilling, tampering or crossing feed families', async () => {
  const hidden: string[] = [];
  for (let index = 0; index < 5; index++) {
    hidden.push((await realm(`protected-${index}`, 'protected')).id);
  }
  const visible = await realm('visible-after-skips');
  const first = await page('realms', 1);
  expect(first.status).toBe(200);
  expect(first.body.items).toEqual([]);
  expect(first.body.next).toEqual(expect.any(String));
  const cursor = await decodeListCursor(
    tokens,
    { route: 'GET /v1/sitemap/realms', viewer: null, query: {} },
    first.body.next,
    new Date(now),
  );
  expect(cursor.ok).toBe(true);
  if (!cursor.ok) throw new Error('Expected signed native cursor');
  expect(cursor.after).toEqual([route, hidden.sort()[3]!]);
  const second = await page('realms', 1, first.body.next);
  expect(second.body.items[0].id).toBe(visible.id);
  expect(second.body.items[0].canonicalDestination.realmId).toBe(visible.id);
  expect((await page('spaces', 1, first.body.next)).status).toBe(404);
  const opaque = Buffer.from(first.body.next, 'base64url');
  opaque[Math.floor(opaque.length / 2)]! ^= 1;
  expect((await page('realms', 1, opaque.toString('base64url'))).status).toBe(400);
  expect((await page('realms', 1001)).status).toBe(400);
});

test('an expired request deadline never discloses a family', async () => {
  await realm('deadline-home');
  const dependencies = { cursorNow: () => Date.now(), pool, access, tokens, clock: () => new Date(now) };
  await expect(listSitemapRealms(dependencies, Date.now() - 1)).rejects.toMatchObject({ reason: 'deadline' });
});
