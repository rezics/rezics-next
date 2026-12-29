import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { SitemapRealmItem } from '../../src/community/sitemap.ts';
import { createAccess } from '../../src/access/index.ts';
import { deriveAccess } from '../../src/access/derived-access.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { openApiDocument } from '../../src/http/openapi.ts';
import { actionCatalogue } from '../../src/http/request.ts';
import { newId } from '../../src/route/route.ts';
import { decodeListCursor } from '../../src/tokens/list-cursor.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import { standingFixture } from '../access/standing-fixture.ts';

const routeKey = new Uint8Array(32).fill(71);
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(72)]]) };
const route = 0x4321;
const creator = newId(0x1234);
const initialAt = '2026-10-01T00:00:00.000Z';
const fixedNow = Date.parse('2026-10-27T00:00:00.000Z');

type RealmFixture = { id: string; revision: string; address: string | null; visibility: 'public' | 'protected' };

let db: Awaited<ReturnType<typeof openGrowthDatabase>>;
let fixture: Awaited<ReturnType<typeof standingFixture>>;
let kernel: ReturnType<typeof createKernel>;
let bearer: string;
let realms: RealmFixture[];
const anonymouslyUnreadable = new Set<string>();

beforeAll(async () => {
  db = await openGrowthDatabase();
  fixture = await standingFixture(['realm:read']);
  await fixture.reset();

  const authenticate = fixture.access.authenticate;
  const issued: string[] = [];
  fixture.access.authenticate = (token, context) => {
    issued.push(token);
    return authenticate(token, { ...context, pool: db.pool });
  };
  try {
    await fixture.context();
    bearer = issued[0]!;
  } finally {
    fixture.access.authenticate = authenticate;
  }

  kernel = createKernel({
    pool: db.pool,
    routeKey: routeKey,
    tokens,
    clock: () => new Date(fixedNow),
    access: (config) => {
      const access = createAccess(config);
      return deriveAccess(access, {
        authenticate: (token, context) => fixture.access.authenticate(token, { ...context, pool: db.pool }),
        async authorize(client, actor, action, resource, evidence, time) {
          if (actor.kind === 'anonymous' && action === 'realm:read' && anonymouslyUnreadable.has(resource.id))
            return false;
          return access.authorize(client, actor, action, resource, evidence, time);
        },
      });
    },
  });
  const inaccessible = await addRealm('hidden-realm-address', 'public');
  anonymouslyUnreadable.add(inaccessible.id);
  await addRealm('unlisted-home', 'public', 'unlisted');
  realms = [
    await addRealm('public-home', 'public'),
    await addRealm('protected-home', 'protected', 'listed'),
    await addRealm(null, 'public'),
  ];
});

afterAll(async () => {
  await fixture?.close();
  await db?.close();
});

async function activateAddress(realmId: string, address: string): Promise<void> {
  await db.admin.query(
    `INSERT INTO community.realm_address_claim
     (route,normalized_address,realm_id,state,expires_at,reserved_until,transaction_id)
     VALUES ($1,$2,$3,'active',NULL,NULL,$4)`,
    [createHash('sha256').update(address).digest().readUInt16BE(0), address, realmId, newId(route)],
  );
}

async function addRealm(
  address: string | null,
  visibility: 'public' | 'protected',
  discoverability: 'listed' | 'unlisted' | 'hidden' = visibility === 'public' ? 'listed' : 'hidden',
): Promise<RealmFixture> {
  const id = newId(route);
  const revision = newId(route);
  await inTransaction(async (client) => {
    await client.query(
      `INSERT INTO community.realm(route,realm_id,state,visibility,context_id,head_revision_id,created_at,creator,discoverability)
     VALUES ($1,$2,'active',$3,$4,$5,$6,$7,$8)`,
      [route, id, visibility, GLOBAL_CONTEXT, revision, initialAt, creator, discoverability],
    );
    await client.query(
      `INSERT INTO community.realm_revision(route,realm_id,revision_id,predecessor,title,summary,visibility,context_id,created_at,author,address,discoverability)
     VALUES ($1,$2,$3,NULL,'Sitemap Realm','',$4,$5,$6,$7,$8,$9)`,
      [route, id, revision, visibility, GLOBAL_CONTEXT, initialAt, creator, address, discoverability],
    );
  });
  if (address !== null) await activateAddress(id, address);
  return { id, revision, address, visibility };
}

async function inTransaction(operation: (client: PoolClient) => Promise<void>): Promise<void> {
  const client = await db.admin.connect();
  try {
    await client.query('BEGIN');
    await operation(client);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function get(values: Record<string, string> = {}, token?: string) {
  const response = await kernel.handle(
    new Request(`http://kernel.test/v1/sitemap/realms?${new URLSearchParams(values)}`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    }),
  );
  return { response, text: await response.clone().text(), body: await response.json() };
}

async function walk(limit: number, token?: string): Promise<SitemapRealmItem[]> {
  const items: SitemapRealmItem[] = [];
  let cursor: string | null = null;
  let pages = 0;
  do {
    const page = await get({ limit: String(limit), ...(cursor ? { cursor } : {}) }, token);
    expect(page.response.status).toBe(200);
    expect(page.body.items.length).toBeLessThanOrEqual(limit);
    items.push(...page.body.items);
    cursor = page.body.next;
    expect(++pages).toBeLessThan(500);
  } while (cursor);
  return items;
}

test('a sitemap cursor sealed under the previous key still resumes after rotation, and one under a retired key is invalid_cursor', async () => {
  const issued = await get({ limit: '1' });
  expect(issued.body.next).toEqual(expect.any(String));
  const originalCurrent = tokens.current;
  const originalKeys = new Map(tokens.keys);
  try {
    tokens.current = 2;
    tokens.keys.set(2, new Uint8Array(32).fill(73));
    expect((await get({ limit: '1', cursor: issued.body.next! })).response.status).toBe(200);
    tokens.keys.delete(1);
    expect((await get({ limit: '1', cursor: issued.body.next! })).body).toMatchObject({
      code: 'invalid_cursor',
    });
  } finally {
    tokens.current = originalCurrent;
    tokens.keys.clear();
    for (const [id, key] of originalKeys) tokens.keys.set(id, key);
  }
});

test('mounted Realm sitemap uses anonymous disclosure even with a bearer', async () => {
  const document = openApiDocument(kernel);
  const route = '/v1/sitemap/realms';
  const operation = document.paths[route]?.get;
  expect(document.paths['/v1/sitemap/spaces']).toBeUndefined();
  expect(operation).toMatchObject({
    operationId: 'sitemap_realms.list',
    'x-exposure': 'public',
    'x-action': 'realm:read',
  });
  expect(operation?.parameters).toHaveLength(2);
  for (const name of ['cursor', 'limit'])
    expect(operation?.parameters).toContainEqual(expect.objectContaining({ name, in: 'query' }));
  expect(operation?.responses?.['200']?.content?.['application/json']?.schema).toMatchObject({
    properties: { items: { items: { required: expect.arrayContaining(['canonicalDestination']) } } },
  });
  expect(actionCatalogue(kernel).has('realm:read')).toBe(true);
  expect(kernel.routes.filter((entry) => entry.path === route)).toHaveLength(1);
  for (const limit of [1, 2, 1000]) {
    const expected = realms
      .filter((realm) => realm.visibility === 'public')
      .map((realm) => ({
        id: realm.id,
        lastModified: initialAt,
        canonicalDestination: { kind: 'realm' as const, realmId: realm.id, address: realm.address },
      }))
      .sort((a, b) => a.id.localeCompare(b.id));
    expect(await walk(limit)).toEqual(expected);
    expect(await walk(limit, bearer)).toEqual(expected);
  }
});

test('skipped protected candidates appear only in the encrypted continuation', async () => {
  const hiddenIds: string[] = [];
  for (let index = 0; index < 8; index++) hiddenIds.push((await addRealm(`protected-${index}`, 'protected')).id);
  let cursor: string | null = null;
  let pages = 0;
  do {
    const page = await get({ limit: '1', ...(cursor ? { cursor } : {}) });
    expect(page.response.status).toBe(200);
    cursor = page.body.next;
    if (page.body.items.length === 0 && cursor) {
      const decoded = await decodeListCursor(
        tokens,
        { route: 'GET /v1/sitemap/realms', viewer: null, query: {} },
        cursor,
        new Date(fixedNow),
      );
      expect(decoded.ok).toBe(true);
      if (!decoded.ok) throw new Error('Expected an admitted sitemap continuation');
      expect(decoded.after).toHaveLength(2);
      const readable = Buffer.from(cursor, 'base64url').toString('utf8');
      for (const id of hiddenIds) expect(readable).not.toContain(id);
      return;
    }
    expect(++pages).toBeLessThan(500);
  } while (cursor);
  throw new Error('Expected a page of skipped candidates');
});
