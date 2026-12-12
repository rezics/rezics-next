import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createAccess } from '../../src/access/index.ts';
import { deriveAccess } from '../../src/access/derived-access.ts';
import { applyBoardCandidate } from '../../src/content/board-projection.ts';
import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { actionCatalogue, SESSION_HEADER } from '../../src/http/request.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/contract/global-context.ts';
import { decodeListCursor } from '../../src/tokens/list-cursor.ts';
import { standingFixture } from '../access/standing-fixture.ts';
import { committedOpenApi } from '../support/committed-openapi.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import { recordDiscussionPost, replayDiscussionEvents, seedDiscussionPlace } from './support/discussion-place-seed.ts';
import type { NativeDiscussionPlace } from './support/native-board-host.ts';

const routeKey = new Uint8Array(32).fill(7);
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(8)]]) };
const placeRoute = 0x4321;
const threadRoute = 0x1234;
const now = Date.now();
const path = '/v1/sitemap/threads';
const binding = { route: `GET ${path}`, viewer: null, query: {} };
let clock = Date.parse('2026-10-20T00:00:00.000Z');
let db: Awaited<ReturnType<typeof openGrowthDatabase>>;
let fixture: Awaited<ReturnType<typeof standingFixture>>;
let app: ReturnType<typeof createKernel>;
let memberApp: ReturnType<typeof createKernel>;
let bearer: string;
let empty: Awaited<ReturnType<typeof get>>;
let populated: Awaited<ReturnType<typeof populate>>;

beforeAll(async () => {
  db = await openGrowthDatabase();
  fixture = await standingFixture(['realm:read'], db.pool);
  await fixture.reset();
  bearer = (await fixture.context()).bearer;
  const config = { pool: db.pool, routeKey, tokens, content: { cursorNow: () => now } };
  app = createKernel(config);
  memberApp = createKernel({
    ...config,
    access: (accessConfig) =>
      deriveAccess(createAccess(accessConfig), {
        authenticate: (token, boundary) => fixture.access.authenticate(token, boundary),
      }),
  });
  empty = await get();
  populated = await populate();
});
afterAll(async () => {
  await fixture?.close();
  await db?.close();
});

function instant(): string {
  clock += 60_000;
  return new Date(clock).toISOString();
}

async function removeRealm(place: NativeDiscussionPlace) {
  await db.admin.query(
    `UPDATE community.realm SET state='removed',removed_at=transaction_timestamp(),removed_by=$3,
       remover_role='owner',removal_reason='Sitemap fixture',lifecycle_version=lifecycle_version+1
     WHERE route=$1 AND realm_id=$2`,
    [placeRoute, place.realmId, fixture.actor],
  );
}

async function candidate(
  place: NativeDiscussionPlace,
  state: 'published' | 'draft' | 'protected' | 'taken_down' | 'hidden-opening' | 'erased-opening' = 'published',
) {
  const at = instant();
  const { id, post } = await recordDiscussionPost(db.pool, place, {
    route: threadRoute,
    author: fixture.actor,
    text: 'Sitemap body',
    at,
  });
  await applyBoardCandidate(db.pool, { id, boardId: place.policyId, createdAt: at, epoch: 1, position: 1n });
  // Keep the candidate after the source changes. The feed must check disclosure again.
  if (state === 'erased-opening') {
    await db.admin.query(
      "UPDATE content.post SET availability='erased',security_revision=security_revision+1 WHERE route=$1 AND post_id=$2",
      [threadRoute, post],
    );
    await db.admin.query(
      "UPDATE content.revision SET body=NULL,body_sha256=NULL,search_text=NULL,availability='erased' WHERE route=$1 AND thread_id=$2",
      [threadRoute, id],
    );
  } else if (state === 'hidden-opening') {
    await db.admin.query(
      "UPDATE content.post SET visibility='taken_down',security_revision=security_revision+1 WHERE route=$1 AND post_id=$2",
      [threadRoute, post],
    );
  } else if (state !== 'published') {
    await db.admin.query(
      'UPDATE content.thread SET visibility=$3,security_revision=security_revision+1 WHERE route=$1 AND thread_id=$2',
      [threadRoute, id, state],
    );
  }
  return { id, post };
}

async function populate() {
  const place = await seedDiscussionPlace(db.admin, placeRoute, fixture.actor);
  const protectedPlace = await seedDiscussionPlace(db.admin, placeRoute, fixture.actor, 'protected');
  const removed = await seedDiscussionPlace(db.admin, placeRoute, fixture.actor);
  const policyId = await readPublicationPolicy(
    db.pool,
    { placeId: GLOBAL_CONTEXT, kind: 'discussion' },
    Date.now() + 10_000,
  );
  if (!policyId) throw new Error('Missing Global discussion policy');
  const global = { realmId: GLOBAL_CONTEXT, policyId };
  const visible = [await candidate(global), await candidate(global), await candidate(place)];
  const protectedThread = await candidate(protectedPlace);
  await fixture.grant(fixture.actor, 'realm:read', { route: placeRoute, id: protectedPlace.realmId });
  await fixture.grant(fixture.actor, 'board:read', { route: placeRoute, id: protectedPlace.policyId });
  await fixture.grant(fixture.actor, 'thread:read', { route: threadRoute, id: protectedThread.id });
  await fixture.grant(fixture.actor, 'post:read', { route: threadRoute, id: protectedThread.post });
  const hidden = [protectedThread, await candidate(removed)];
  await removeRealm(removed);
  for (const state of ['draft', 'protected', 'taken_down', 'hidden-opening', 'erased-opening'] as const)
    hidden.push(await candidate(place, state));
  // Place listed items on both sides of more hidden rows than a one-item page can inspect.
  for (let i = 0; i < 12; i++) hidden.push(await candidate(place, i % 2 ? 'draft' : 'taken_down'));
  visible.push(await candidate(place), await candidate(place));
  return {
    visible: visible.map(({ id }) => id),
    hidden: hidden.map(({ id }) => id),
    protectedThread: protectedThread.id,
    hiddenPolicies: [protectedPlace.policyId, removed.policyId],
  };
}

async function get(values: Record<string, string> = {}, token?: string, resource = path) {
  const response = await (token ? memberApp : app).handle(
    new Request(`http://kernel.test${resource}?${new URLSearchParams(values)}`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    }),
  );
  return { response, body: await response.json() };
}

type Item = { id: string; title: string | null; lastModified: string };
async function walk(limit: number): Promise<Item[]> {
  const items: Item[] = [];
  let cursor: string | null = null;
  let pages = 0;
  do {
    const page = await get({ limit: String(limit), ...(cursor ? { cursor } : {}) });
    expect(page.response.status).toBe(200);
    expect(page.body.items.length).toBeLessThanOrEqual(limit);
    items.push(...page.body.items);
    cursor = page.body.next;
    expect(++pages).toBeLessThan(500);
  } while (cursor);
  return items;
}

test('the public thread feed mounts once and handles an empty publication list', () => {
  const operation = committedOpenApi().paths[path]?.get;
  expect(operation?.operationId).toBe('sitemap_threads.list');
  expect(operation?.['x-exposure']).toBe('public');
  expect(operation?.['x-action']).toBe('thread:read');
  expect(actionCatalogue(app).has('thread:read')).toBe(true);
  expect(app.routes.filter((route) => route.path === path && route.method === 'GET')).toHaveLength(1);
  expect(empty.response.status).toBe(200);
  expect(empty.body).toEqual({ items: [], next: null });
});

test('Thread and Realm sitemap cursors cannot be exchanged', async () => {
  const realms = '/v1/sitemap/realms';
  for (const [source, target] of [
    [path, realms],
    [realms, path],
  ] as const) {
    const issued = await get({ limit: '1' }, undefined, source);
    expect(issued.response.status).toBe(200);
    expect(issued.body.next).toEqual(expect.any(String));
    const crossed = await get({ cursor: issued.body.next }, undefined, target);
    expect(crossed.response.status).toBe(400);
    expect(crossed.body).toMatchObject({ code: 'invalid_cursor' });
  }
});

test('a cursor resumes after rotation until its key retires', async () => {
  const issued = await get({ limit: '1' });
  expect(issued.body.next).toEqual(expect.any(String));
  const originalCurrent = tokens.current;
  const originalKeys = new Map(tokens.keys);
  try {
    tokens.current = 2;
    tokens.keys.set(2, new Uint8Array(32).fill(9));
    expect((await get({ limit: '1', cursor: issued.body.next })).response.status).toBe(200);
    tokens.keys.delete(1);
    expect((await get({ limit: '1', cursor: issued.body.next })).body).toMatchObject({ code: 'invalid_cursor' });
  } finally {
    tokens.current = originalCurrent;
    tokens.keys.clear();
    for (const [id, key] of originalKeys) tokens.keys.set(id, key);
  }
});

test('every public Realm and Global Thread appears once, including across long hidden ranges', async () => {
  for (const limit of [1, 2, 3, 1000]) {
    const items = await walk(limit);
    const ids = items.map((item) => item.id);
    expect(ids.sort()).toEqual([...populated.visible].sort());
    for (const id of populated.hidden) expect(ids).not.toContain(id);
    for (const item of items) {
      expect(item.title).toBe('Current title');
      expect(Object.keys(item).sort()).toEqual(['id', 'lastModified', 'title']);
      expect(new Date(item.lastModified).toISOString()).toBe(item.lastModified);
    }
  }
  const first = await get({ limit: '2' });
  expect(first.body.items).toHaveLength(2);
  expect(first.body.next).toEqual(expect.any(String));
});

test('bearer and anonymous readers see the same items and can resume each other’s cursors', async () => {
  const direct = await get({}, bearer, `/v1/threads/${populated.protectedThread}`);
  expect(direct.response.status).toBe(200);
  for (const limit of ['1', '2', '1000']) {
    const anonymous = await get({ limit });
    const member = await get({ limit }, bearer);
    expect(member.response.status).toBe(200);
    expect(anonymous.response.headers.get(SESSION_HEADER)).toBeNull();
    expect(member.body.items).toEqual(anonymous.body.items);
    expect(Boolean(member.body.next)).toBe(Boolean(anonymous.body.next));
    if (!anonymous.body.next) continue;
    const decodes = await Promise.all(
      [member, anonymous].map(({ body }) => decodeListCursor(tokens, binding, body.next, new Date(now))),
    );
    for (const decoded of decodes) expect(decoded.ok).toBe(true);
    const [left, right] = decodes;
    if (left?.ok && right?.ok) {
      expect(left.epoch).toBe(right.epoch);
      expect(left.after).toEqual(right.after);
    }
    const next = await get({ limit, cursor: member.body.next });
    const nextMember = await get({ limit, cursor: anonymous.body.next }, bearer);
    expect(next.response.status).toBe(200);
    expect(nextMember.response.status).toBe(200);
    expect(nextMember.body.items).toEqual(next.body.items);
  }
});

test('invalid cursors and limits are refused', async () => {
  for (const limit of ['0', '1001', '1.5', 'x']) {
    const result = await get({ limit });
    expect(result.response.status).toBe(400);
    expect(result.body).toMatchObject({ code: 'invalid_request' });
  }
  for (const cursor of ['nonsense', 'AAAA']) {
    const result = await get({ cursor });
    expect(result.response.status).toBe(400);
    expect(result.body).toMatchObject({ code: 'invalid_cursor' });
  }
});

test('a skipped candidate yields an opaque, tamper-resistant continuation even on empty pages', async () => {
  let cursor: string | null = null;
  let emptyPages = 0;
  let pages = 0;
  do {
    expect(++pages).toBeLessThan(500);
    const result = await get({ limit: '1', ...(cursor ? { cursor } : {}) });
    expect(result.response.status).toBe(200);
    cursor = result.body.next;
    if (!cursor) continue;
    if (!result.body.items.length) emptyPages++;
    const decoded = await decodeListCursor(tokens, binding, cursor, new Date(now));
    if (!decoded.ok) throw new Error('Cursor did not decode');
    const bytes = Buffer.from(cursor, 'base64url');
    const readable = bytes.toString('utf8');
    for (const id of [...populated.hiddenPolicies, ...populated.hidden]) expect(readable).not.toContain(id);
    expect(decoded.epoch).toBe(1);
    expect(decoded.after).toHaveLength(4);
    for (const component of decoded.after) {
      if (typeof component === 'string' && component.length) expect(readable).not.toContain(component);
    }
    bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 1;
    expect((await get({ cursor: bytes.toString('base64url') })).body).toMatchObject({ code: 'invalid_cursor' });
  } while (cursor);
  expect(emptyPages).toBeGreaterThan(0);
});

test('a reply advances lastModified only for its Thread, and a new Thread has its own timestamp', async () => {
  const place = await seedDiscussionPlace(db.admin, placeRoute, fixture.actor);
  const source = { route: 0x6543, author: fixture.actor, text: 'Sitemap activity' };
  const modified = async (id: string) => (await walk(1000)).find((item) => item.id === id)?.lastModified;
  try {
    const opened = instant();
    const first = await recordDiscussionPost(db.pool, place, { ...source, at: opened });
    await replayDiscussionEvents(db.pool, source.route);
    expect(await modified(first.id)).toBe(opened);

    const replied = instant();
    await recordDiscussionPost(db.pool, place, { ...source, at: replied, replyTo: first });
    await replayDiscussionEvents(db.pool, source.route);
    expect(await modified(first.id)).toBe(replied);

    const later = instant();
    const second = await recordDiscussionPost(db.pool, place, { ...source, at: later });
    await replayDiscussionEvents(db.pool, source.route);
    const items = await walk(1000);
    expect(items.find((item) => item.id === first.id)?.lastModified).toBe(replied);
    expect(items.find((item) => item.id === second.id)?.lastModified).toBe(later);
  } finally {
    await removeRealm(place);
  }
});
