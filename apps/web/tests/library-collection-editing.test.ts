import { libraryBrowserSuite } from './support/library-browser.ts';
import { afterAll, expect, test as bunTest } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { sessionCookieName as session, websiteIssuer } from './support/website-issuer.ts';
import { idempotencyKeyOf } from '../../../services/kernel/src/http/idempotency-key.ts';

import type { Page } from 'playwright';

const timeout = 300_000;
const scopes = ['openid'];

const website = await websiteIssuer(scopes);

const json = (body: unknown, status = 200, problem = false) => {
  const headers = {
    'cache-control': 'no-store',
    ...(problem ? { 'content-type': 'application/problem+json' } : {}),
  };
  // A 204 carries no body, so a delete answers like the kernel does.
  return status === 204 ? new Response(null, { status, headers }) : Response.json(body, { status, headers });
};

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const stamp = '2026-04-02T15:04:05.000Z';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Visibility = 'private' | 'unlisted' | 'public';
type Subject = { id: string; label: string; type: string } | null;
type Member = {
  id: string;
  target: { family: 'subject'; id: string };
  subjectId: string;
  note: string | null;
  addedAt: string;
  subject: Subject;
};
type Shelf = {
  id: string;
  curatorAccountId: string;
  title: string;
  description: string | null;
  visibility: Visibility;
  revision: number;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
  curator: {
    id: string;
    handle: string | null;
    displayName: string | null;
  } | null;
  members: Member[];
};
type Follow = {
  targetId: string;
  targetType: 'collection';
  state: 'following' | 'unfollowed';
  reason: 'explicit';
  updatedAt: string;
};

function member(n: number, label: string): Member {
  const subjectId = id(1000 + n);
  return {
    id: id(2000 + n),
    target: { family: 'subject', id: subjectId },
    subjectId,
    note: null,
    addedAt: stamp,
    subject: { id: subjectId, label, type: 'book' },
  };
}

const aliceCurator = {
  id: 'alice',
  handle: 'ada',
  displayName: 'Ada Lovelace',
};
const alpha = member(1, 'Alpha story');
const beta = member(2, 'Beta story');
const gamma = member(3, 'Gamma story');
function freshMembers(): Member[] {
  return [alpha, beta, gamma].map((item) => ({
    ...item,
    subject: item.subject ? { ...item.subject } : null,
    note: null,
  }));
}
const shelf: Shelf = {
  id: id(7),
  curatorAccountId: 'alice',
  title: 'Night reading',
  description: 'Stories after dark',
  visibility: 'public',
  revision: 1,
  memberCount: 3,
  createdAt: stamp,
  updatedAt: stamp,
  curator: aliceCurator,
  members: freshMembers(),
};
const packed: Shelf = {
  id: id(8),
  curatorAccountId: 'alice',
  title: 'Packed shelf',
  description: 'Nothing more fits',
  visibility: 'public',
  revision: 1,
  memberCount: 5000,
  createdAt: stamp,
  updatedAt: stamp,
  curator: aliceCurator,
  members: [member(4, 'Last story')],
};
const shelves = new Map<string, Shelf>([
  [shelf.id, shelf],
  [packed.id, packed],
]);
const follows = new Map<string, Follow>();
const replay = new Map<string, Response>();
let uncertainNoteMember: string | null = null;

type Call = {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
  key: string | null;
  authorization: string | null;
  view: string | null;
  status?: number;
  response?: unknown;
};
const calls: Call[] = [];

function problem(status: number, code: string) {
  return {
    type: `https://rezics.com/problems/${code}`,
    title: code,
    status,
    code,
    retryable: false,
    effect_status: status === 409 ? 'not_applied' : 'not_applicable',
    request_id: randomUUID(),
  };
}
function resetShelf() {
  shelf.title = 'Night reading';
  shelf.description = 'Stories after dark';
  shelf.visibility = 'public';
  shelf.revision = 1;
  shelf.memberCount = 3;
  shelf.updatedAt = stamp;
  shelf.members = freshMembers();
  shelves.set(shelf.id, shelf);
  follows.clear();
  uncertainNoteMember = null;
  calls.length = 0;
}

function collectionView(item: Shelf, full: boolean) {
  const { members: _members, ...value } = item;
  return full ? value : { ...value, curator: undefined };
}
function remember(key: string | null, status: number, body: unknown, revision?: number) {
  const response = json(body, status, status >= 400);
  if (revision !== undefined) response.headers.set('Library-Collection-Revision', String(revision));
  if (key) replay.set(key, response.clone());
  for (let index = calls.length - 1; index >= 0; index -= 1) {
    const call = calls[index]!;
    if (call.key === key && call.status === undefined) {
      call.status = status;
      call.response = body;
      break;
    }
  }
  return response;
}

const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/v1/platform/exposure') return json({ admitted: ['collections', 'personal_library'] });
    if (url.pathname.startsWith('/auth/')) return website.handle(request, url);
    if (!url.pathname.startsWith('/v1/')) return new Response(null, { status: 404 });

    const raw = request.method === 'GET' || request.method === 'DELETE' ? '' : await request.text();
    let body: unknown = null;
    if (raw) {
      try {
        body = JSON.parse(raw);
      } catch {
        body = raw;
      }
    }
    if (url.pathname === '/v1/viewerActions' && request.method === 'POST') {
      const who = website.actor(request);
      const { resources } = body as { resources: { id: string; type: string }[] };
      return json({
        resources: resources.map((resource) => ({
          ...resource,
          viewerActions:
            who && shelves.get(resource.id)?.curatorAccountId === who
              ? [
                  {
                    action: 'collection:update',
                    operations: [
                      'collection.update',
                      'collection_member.update',
                      'collection_member.move',
                      'collection_member.delete',
                    ],
                  },
                  { action: 'collection:delete', operations: ['collection.delete'] },
                ]
              : [],
        })),
      });
    }
    const header = request.headers.get('idempotency-key');
    let key: string | null = null;
    if (header !== null) {
      try {
        key = idempotencyKeyOf(header);
      } catch {
        return json(problem(400, 'invalid_request'), 400, true);
      }
    }
    calls.push({
      method: request.method,
      path: url.pathname,
      query: url.searchParams,
      body,
      key,
      authorization: request.headers.get('authorization'),
      view: url.searchParams.get('view'),
    });
    if (key && replay.has(key) && request.method !== 'GET') {
      return replay.get(key)!.clone();
    }
    const who = website.actor(request) ?? null;
    const full = url.searchParams.get('view') === 'FULL';
    const followId = /^\/v1\/follows\/([^/]+)$/.exec(url.pathname)?.[1];
    if (followId) {
      if (!who) return remember(key, 401, problem(401, 'unauthorized'));
      const target = shelves.get(followId);
      const followKey = `${who}:${followId}`;
      if (request.method === 'GET') {
        const current = follows.get(followKey);
        if (!current) return json(problem(404, 'not_found'), 404, true);
        return json({
          follow: {
            ...current,
            ...(full && target
              ? {
                  target: {
                    id: target.id,
                    type: 'collection',
                    label: target.title,
                  },
                }
              : full
                ? { target: null }
                : {}),
          },
        });
      }
      if (!target || target.visibility !== 'public') return remember(key, 404, problem(404, 'not_found'));
      if (request.method === 'PUT') {
        const follow = {
          targetId: followId,
          targetType: 'collection' as const,
          state: 'following' as const,
          reason: 'explicit' as const,
          updatedAt: stamp,
        };
        follows.set(followKey, follow);
        return remember(key, 200, { follow });
      }
      if (request.method === 'DELETE') {
        const follow = {
          targetId: followId,
          targetType: 'collection' as const,
          state: 'unfollowed' as const,
          reason: 'explicit' as const,
          updatedAt: stamp,
        };
        follows.set(followKey, follow);
        return remember(key, 200, { follow });
      }
    }

    if (url.pathname === '/v1/collections' && request.method === 'POST') {
      if (!who) return remember(key, 401, problem(401, 'unauthorized'));
      const draft = body as {
        title?: unknown;
        description?: unknown;
        visibility?: unknown;
      };
      if (
        typeof draft?.title !== 'string' ||
        !draft.title.trim() ||
        (draft.description !== undefined && draft.description !== null && typeof draft.description !== 'string') ||
        (draft.visibility !== 'private' && draft.visibility !== 'unlisted' && draft.visibility !== 'public')
      )
        return remember(key, 422, problem(422, 'validation'));
      const created: Shelf = {
        id: randomUUID(),
        curatorAccountId: who,
        title: draft.title,
        description: typeof draft.description === 'string' ? draft.description : null,
        visibility: draft.visibility,
        revision: 1,
        memberCount: 0,
        createdAt: stamp,
        updatedAt: stamp,
        curator: who === 'alice' ? aliceCurator : { id: who, handle: who, displayName: who },
        members: [],
      };
      shelves.set(created.id, created);
      const { members: _members, ...value } = created;
      return remember(key, 201, { collection: value });
    }

    if (url.pathname === '/v1/collections' && request.method === 'GET') {
      const owner = url.searchParams.get('curatorAccountId');
      return json({
        collections: [...shelves.values()]
          .filter((item) => item.curatorAccountId === owner && (item.visibility !== 'private' || who === owner))
          .map((item) => collectionView(item, full)),
        next: null,
      });
    }
    const collectionId = /^\/v1\/collections\/([^/]+)$/.exec(url.pathname)?.[1];
    const memberMatch = /^\/v1\/collections\/([^/]+)\/members\/([^/:]+)(?::move)?$/.exec(url.pathname);
    const membersId = /^\/v1\/collections\/([^/]+)\/members$/.exec(url.pathname)?.[1];
    const item = shelves.get(collectionId ?? memberMatch?.[1] ?? membersId ?? '');
    if (request.method === 'GET' && collectionId) {
      if (!item || (item.visibility === 'private' && who !== item.curatorAccountId))
        return json(problem(404, 'not_found'), 404, true);
      return json({ collection: collectionView(item, full) });
    }
    if (request.method === 'GET' && membersId) {
      if (!item || (item.visibility === 'private' && who !== item.curatorAccountId))
        return json(problem(404, 'not_found'), 404, true);
      return json({
        members: item.members.map((entry) => (full ? entry : { ...entry, subject: undefined })),
        next: null,
      });
    }
    if (!item || who !== item.curatorAccountId) return remember(key, 404, problem(404, 'not_found'));
    if (request.method === 'PATCH' && collectionId) {
      const draft = body as {
        revision?: unknown;
        title?: unknown;
        description?: unknown;
        visibility?: unknown;
      };
      if (draft.revision !== item.revision) return remember(key, 409, problem(409, 'conflict'));
      if (typeof draft.title === 'string') item.title = draft.title;
      if (draft.description === null || typeof draft.description === 'string') item.description = draft.description;
      if (draft.visibility === 'private' || draft.visibility === 'unlisted' || draft.visibility === 'public')
        item.visibility = draft.visibility;
      item.revision += 1;
      item.updatedAt = stamp;
      const { members: _members, ...value } = item;
      return remember(key, 200, { collection: value });
    }
    if (request.method === 'DELETE' && collectionId) {
      const revision = Number(url.searchParams.get('revision'));
      if (revision !== item.revision) return remember(key, 409, problem(409, 'conflict'));
      shelves.delete(item.id);
      return remember(key, 204, null);
    }
    if (memberMatch && url.pathname.endsWith(':move') && request.method === 'POST') {
      if (request.headers.get('if-match') !== `"${item.revision}"`) return remember(key, 409, problem(409, 'conflict'));
      const memberId = memberMatch[2]!;
      const after = (body as { after?: unknown })?.after;
      const index = item.members.findIndex((entry) => entry.id === memberId);
      if (index < 0 || (after !== null && typeof after !== 'string'))
        return remember(key, 404, problem(404, 'not_found'));
      const [moved] = item.members.splice(index, 1);
      if (after === null) item.members.unshift(moved!);
      else {
        const afterIndex = item.members.findIndex((entry) => entry.id === after);
        if (afterIndex < 0) return remember(key, 404, problem(404, 'not_found'));
        item.members.splice(afterIndex + 1, 0, moved!);
      }
      item.revision++;
      return remember(
        key,
        200,
        {
          member: {
            id: moved!.id,
            target: moved!.target,
            subjectId: moved!.subjectId,
            note: moved!.note,
            addedAt: moved!.addedAt,
          },
        },
        item.revision,
      );
    }
    if (memberMatch && request.method === 'PATCH') {
      if (request.headers.get('if-match') !== `"${item.revision}"`) return remember(key, 409, problem(409, 'conflict'));
      const current = item.members.find((entry) => entry.id === memberMatch[2]);
      if (!current) return remember(key, 404, problem(404, 'not_found'));
      const note = (body as { note?: unknown })?.note;
      if (note !== null && typeof note !== 'string') return remember(key, 422, problem(422, 'validation'));
      current.note = note;
      const saved = remember(key, 200, {
        member: {
          id: current.id,
          target: current.target,
          subjectId: current.subjectId,
          note: current.note,
          addedAt: current.addedAt,
        },
      });
      if (uncertainNoteMember === current.id) {
        uncertainNoteMember = null;
        return json(problem(503, 'unavailable'), 503, true);
      }
      return saved;
    }
    if (memberMatch && request.method === 'DELETE') {
      if (Number(url.searchParams.get('revision')) !== item.revision)
        return remember(key, 409, problem(409, 'conflict'));
      const index = item.members.findIndex((entry) => entry.id === memberMatch[2]);
      if (index < 0) return remember(key, 404, problem(404, 'not_found'));
      item.members.splice(index, 1);
      item.memberCount = Math.max(0, item.memberCount - 1);
      const response = remember(key, 204, null);
      response.headers.set('Library-Collection-Member-Deletion-Id', randomUUID());
      response.headers.set('Library-Collection-Member-Deletion-Revision', String(++item.revision));
      if (key) replay.set(key, response.clone());
      return response;
    }
    if (item.memberCount >= 5000 && membersId && request.method === 'POST')
      return remember(key, 409, problem(409, 'collection_full'));
    return remember(key, 404, problem(404, 'not_found'));
  },
});

const { test, site, withBrowserContext, closeContext, cleanupSuite } = libraryBrowserSuite(
  bunTest,
  fake,
  website.clientEnv,
);

async function open(path: string, options: { sub?: string; javaScript?: boolean } = {}) {
  const origin = await site();
  const auth = options.sub === '' ? undefined : await website.signIn(origin, path, options.sub);
  const { value } = await withBrowserContext(
    {
      viewport: { width: 1280, height: 860 },
      reducedMotion: 'reduce',
      javaScriptEnabled: options.javaScript !== false,
    },
    async (context) => {
      if (auth)
        await context.addCookies([
          {
            name: session,
            value: auth.session,
            domain: '127.0.0.1',
            path: '/',
            httpOnly: true,
            secure: true,
            sameSite: 'Lax',
          },
        ]);
      const page = await context.newPage();
      const browserErrors: string[] = [];
      page.on('pageerror', (error) => browserErrors.push(`page error: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() === 'error') browserErrors.push(`console: ${message.text()}`);
      });
      page.on('requestfailed', (request) =>
        browserErrors.push(
          `request failed: ${request.method()} ${request.url()} ${request.failure()?.errorText ?? ''}`,
        ),
      );
      page.on('response', (response) => {
        if (response.status() >= 400) browserErrors.push(`response ${response.status()}: ${response.url()}`);
      });
      const document = await page.goto(`${origin}${path}`, {
        waitUntil: 'networkidle',
      });
      if (options.javaScript !== false) {
        try {
          await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
        } catch (error) {
          const body = await page
            .locator('body')
            .innerText()
            .catch(() => '');
          throw new Error(
            `Page did not hydrate: ${JSON.stringify({ url: page.url(), status: document?.status(), body, browserErrors })}`,
            { cause: error },
          );
        }
        if (options.sub !== '') {
          const ready = path.endsWith('/collections/new')
            ? page.getByRole('button', { name: 'Create collection' })
            : options.sub === 'blake'
              ? page.getByRole('button', { name: 'Follow · Private', exact: true })
              : page.getByRole('button', { name: 'More actions' });
          try {
            await ready.waitFor({ state: 'visible', timeout: 15_000 });
          } catch (error) {
            throw new Error(
              `Signed-in page controls did not load: ${JSON.stringify({
                url: page.url(),
                main: await mainText(page).catch(() => ''),
                api: calls.slice(-15).map(({ method, path, authorization, view, status }) => ({
                  method,
                  path,
                  authorization,
                  view,
                  status,
                })),
                browserErrors,
              })}`,
              { cause: error },
            );
          }
        }
      }
      return { page, access: auth?.access, origin };
    },
  );
  return value;
}

function mainText(page: Page) {
  return page.locator('main').innerText();
}
function memberRow(page: Page, label: string) {
  return page.locator('li[data-member]').filter({ hasText: label });
}
const writes = () => calls.filter((call) => call.method !== 'GET');
// Writes leave the page asynchronously, so a check on what the kernel received waits for it.
async function until<T>(read: () => T | undefined | false, what: string): Promise<T> {
  const deadline = Date.now() + 15_000;
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await Bun.sleep(50);
  }
}
const moved = (memberId: string) =>
  until(() => writes().find((call) => call.path.endsWith(`/members/${memberId}:move`)), `a move of ${memberId}`);
const noted = (memberId: string) =>
  until(
    () => writes().find((call) => call.method === 'PATCH' && call.path.endsWith(`/members/${memberId}`)),
    `a note on ${memberId}`,
  );
const removed = (memberId: string) =>
  until(
    () => writes().find((call) => call.method === 'DELETE' && call.path.endsWith(`/members/${memberId}`)),
    `removal of ${memberId}`,
  );

afterAll(cleanupSuite);

test(
  'a signed-in person creates a collection with a title, description and visibility, and lands on it',
  async () => {
    resetShelf();
    const { page, access } = await open('/en/collections/new');
    try {
      expect(await page.getByRole('heading', { level: 1 }).innerText()).toBe('New collection');
      const body = await mainText(page);
      expect(body).toContain('Only you can see this collection.');
      expect(body).toContain('Anyone with the link can see this collection.');
      expect(body).toContain('Anyone can see this collection.');
      expect(await page.getByRole('radio').count()).toBe(3);
      const key = await page.locator('input[name="idempotencyKey"]').inputValue();
      expect(key).toMatch(uuid);
      await page.getByRole('textbox', { name: 'Title' }).fill('Night reading');
      await page.getByRole('textbox', { name: 'Description' }).fill('Stories after dark');
      await page.getByRole('radio', { name: /Anyone can see this collection/ }).check();
      await page.getByRole('button', { name: 'Create collection' }).click();
      await page.waitForURL(/\/en\/collections\/[0-9a-f-]{36}$/);
      await page.locator('[data-visibility="public"]').waitFor({ state: 'visible' });
      const createdId = new URL(page.url()).pathname.split('/').at(-1)!;
      expect(
        calls.filter((call) => call.path === `/v1/collections/${createdId}`).map((call) => call.authorization),
      ).toEqual([null, `Bearer ${access}`]);
      const create = writes().find((call) => call.path === '/v1/collections');
      expect(create).toMatchObject({
        method: 'POST',
        authorization: `Bearer ${access}`,
        key,
        body: {
          title: 'Night reading',
          description: 'Stories after dark',
          visibility: 'public',
        },
      });
      expect(await page.getByRole('heading', { level: 1 }).innerText()).toBe('Night reading');
      expect(await mainText(page)).toContain('Stories after dark');
      await page.locator('[data-visibility="public"]').waitFor();
      expect(await page.locator('[data-visibility="public"]').count()).toBe(1);
      expect(shelves.get(createdId)?.title).toBe('Night reading');
    } finally {
      await closeContext(page.context());
    }

    const before = calls.length;
    const signedOut = await fetch(`${await site()}/en/collections/new`, {
      redirect: 'manual',
    });
    expect(signedOut.status).toBe(302);
    expect(signedOut.headers.get('location')).toBe('/auth/sign-in?return_to=%2Fen%2Fcollections%2Fnew');
    await signedOut.text();
    expect(calls).toHaveLength(before);
  },
  timeout,
);

test(
  'a private collection is hidden from anonymous readers and opens for its curator after hydration',
  async () => {
    resetShelf();
    shelf.visibility = 'private';
    shelves.set(shelf.id, shelf);

    const anonymous = await open(`/en/collections/${shelf.id}`, { sub: '' });
    try {
      expect(await anonymous.page.getByRole('heading', { name: 'Page not found' }).count()).toBe(1);
    } finally {
      await closeContext(anonymous.page.context());
    }

    resetShelf();
    shelf.visibility = 'private';
    shelves.set(shelf.id, shelf);
    const { page, access } = await open(`/en/collections/${shelf.id}`);
    try {
      expect(await page.getByRole('heading', { level: 1 }).innerText()).toBe('Night reading');
      await page.locator('[data-visibility="private"]').waitFor();
      await page.getByRole('button', { name: 'More actions' }).waitFor();
      const reads = calls.filter((call) => call.path === `/v1/collections/${shelf.id}`);
      expect(reads).toHaveLength(2);
      expect(reads.map((call) => call.authorization)).toEqual([null, `Bearer ${access}`]);
      const memberReads = calls.filter((call) => call.path === `/v1/collections/${shelf.id}/members`);
      expect(memberReads).toHaveLength(2);
      expect(memberReads.map((call) => call.authorization)).toEqual([null, `Bearer ${access}`]);
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'the curator edits or deletes their collection, and a stale revision keeps their edit and offers to reload',
  async () => {
    resetShelf();
    shelf.members[2]!.note = 'A saved note remains visible.';
    const { page, access } = await open(`/en/collections/${shelf.id}`);
    try {
      expect(await page.getByRole('heading', { level: 1 }).innerText()).toBe('Night reading');
      await page.locator('[data-visibility="public"]').waitFor();
      expect(await page.getByRole('button', { name: /^Follow(?: · (?:Private|Public))?$/ }).count()).toBe(0);
      expect(await page.getByRole('button', { name: 'Move up' }).count()).toBe(0);
      expect(await page.locator('[data-member] textarea').count()).toBe(0);
      expect(await page.locator('[data-member] input[type=checkbox]').count()).toBe(0);
      expect(await mainText(page)).toContain('A saved note remains visible.');
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      expect(await page.getByRole('button', { name: 'Move up' }).count()).toBeGreaterThan(0);
      expect(await page.locator('[data-member] textarea').count()).toBe(3);
      const canceledNote = memberRow(page, 'Alpha story');
      await canceledNote.locator('[data-collection-note-editor] summary').click();
      await canceledNote.getByRole('textbox', { name: 'Note: Alpha story' }).fill('Discard this draft');
      calls.length = 0;
      await page.getByRole('button', { name: 'Cancel' }).click();
      expect(writes()).toHaveLength(0);
      expect(await page.getByRole('button', { name: 'Move up' }).count()).toBe(0);
      expect(await page.locator('[data-member] textarea').count()).toBe(0);
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      await page.locator('[data-collection-details] > summary').click();
      await page.getByRole('textbox', { name: 'Title' }).fill('Revised night');
      await page.getByRole('textbox', { name: 'Description' }).fill('Revised description');
      await page.locator('[data-collection-advanced-settings] > summary').click();
      await page
        .getByRole('radio', {
          name: /Anyone with the link can see this collection/,
        })
        .check();
      calls.length = 0;
      await page.getByRole('button', { name: 'Save collection' }).click();
      const update = await until(() => writes().find((call) => call.method === 'PATCH'), 'collection update');
      await until(() => update.status !== undefined && update, 'collection update response');
      expect(update.status).toBe(200);
      expect(shelf.title).toBe('Revised night');
      await page.getByRole('heading', { level: 1, name: 'Revised night' }).waitFor();
      expect(update).toMatchObject({
        path: `/v1/collections/${shelf.id}`,
        authorization: `Bearer ${access}`,
        body: {
          revision: 1,
          title: 'Revised night',
          description: 'Revised description',
          visibility: 'unlisted',
        },
      });
      expect(update?.key).toMatch(uuid);
      expect(shelf).toMatchObject({
        title: 'Revised night',
        description: 'Revised description',
        visibility: 'unlisted',
        revision: 2,
      });
      expect(await page.locator('[data-visibility="unlisted"]').count()).toBe(1);

      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      await page.locator('[data-collection-details] > summary').click();
      await page.getByRole('textbox', { name: 'Title' }).fill('Lost title');
      const conflictedNote = memberRow(page, 'Gamma story');
      await conflictedNote.locator('[data-collection-note-editor] summary').click();
      const conflictedNoteInput = conflictedNote.getByRole('textbox', { name: 'Note: Gamma story' });
      await conflictedNoteInput.fill('Keep this note until reload');
      shelf.revision = 3;
      shelf.title = 'Newer night';
      calls.length = 0;
      await page.getByRole('button', { name: 'Save collection' }).click();
      const alert = page.locator('main').getByRole('alert');
      await alert.waitFor();
      expect(await alert.innerText()).toContain('Your changes are still here.');
      expect(await page.getByRole('textbox', { name: 'Title' }).inputValue()).toBe('Lost title');
      expect(await page.getByRole('textbox', { name: 'Description' }).inputValue()).toBe('Revised description');
      expect(await conflictedNoteInput.inputValue()).toBe('Keep this note until reload');
      const conflict = writes().find((call) => call.method === 'PATCH');
      expect(conflict).toMatchObject({
        path: `/v1/collections/${shelf.id}`,
        body: {
          revision: 2,
          title: 'Lost title',
          description: 'Revised description',
          visibility: 'unlisted',
        },
      });
      expect(conflict?.key).toMatch(uuid);
      expect(shelf).toMatchObject({ title: 'Newer night', revision: 3 });
      await page.getByRole('link', { name: 'Load the current version' }).click();
      await page.getByRole('heading', { level: 1, name: 'Newer night' }).waitFor();
      expect(await mainText(page)).not.toContain('Lost title');
      expect(await mainText(page)).not.toContain('Keep this note until reload');

      calls.length = 0;
      await page.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: 'Delete' }).click();
      await page.getByRole('button', { name: 'Delete collection' }).click();
      await page.waitForURL(/\/en\/library\/collections$/);
      expect(await page.getByRole('heading', { level: 1 }).innerText()).toBe('My collections');
      const deletion = writes().find((call) => call.method === 'DELETE' && call.path === `/v1/collections/${shelf.id}`);
      expect(deletion?.query.get('revision')).toBe('3');
      expect(deletion?.authorization).toBe(`Bearer ${access}`);
      expect(deletion?.key).toMatch(uuid);
      expect(shelves.has(shelf.id)).toBe(false);
      expect(await mainText(page)).not.toContain('Revised night');
      expect(await mainText(page)).not.toContain('Newer night');
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'the curator reorders members by moving one before or after another, edits a note, and removes a member, and without JavaScript the controls are disabled',
  async () => {
    resetShelf();
    const plain = await open(`/en/collections/${shelf.id}`, {
      javaScript: false,
    });
    try {
      const page = plain.page;
      const order = await mainText(page);
      expect(order.indexOf('Alpha story')).toBeLessThan(order.indexOf('Beta story'));
      expect(order.indexOf('Beta story')).toBeLessThan(order.indexOf('Gamma story'));
      // Personal controls are absent until hydration when JavaScript is disabled.
      expect(await page.getByRole('button', { name: 'More actions' }).count()).toBe(0);
      expect(await page.locator('[data-member] button').count()).toBe(0);
      expect(await page.locator('[data-member] textarea').count()).toBe(0);
      expect(await page.locator('[data-member] input[type="checkbox"]').count()).toBe(0);
      expect(await page.locator('main form').count()).toBe(0);
      expect(await page.locator('main form[method="post" i]').count()).toBe(0);
      expect(writes()).toHaveLength(0);
    } finally {
      await closeContext(plain.page.context());
    }

    resetShelf();
    const scripted = await open(`/en/collections/${shelf.id}`);
    try {
      const page = scripted.page;
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      calls.length = 0;
      await memberRow(page, 'Gamma story').getByRole('button', { name: 'Move up' }).click();
      const order = await mainText(page);
      expect(order.indexOf('Alpha story')).toBeLessThan(order.indexOf('Gamma story'));
      expect(order.indexOf('Gamma story')).toBeLessThan(order.indexOf('Beta story'));
      expect(writes()).toHaveLength(0);
      await page.getByRole('button', { name: 'Save collection' }).click();
      expect(await moved(gamma.id)).toMatchObject({
        method: 'POST',
        path: `/v1/collections/${shelf.id}/members/${gamma.id}:move`,
        body: { after: alpha.id },
        authorization: `Bearer ${scripted.access}`,
      });
      expect((await moved(gamma.id)).key).toMatch(uuid);
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      expect(shelf.members.map((item) => item.id)).toEqual([alpha.id, gamma.id, beta.id]);
      const noteBasis = shelf.revision;
      calls.length = 0;
      await memberRow(page, 'Beta story').getByRole('button', { name: 'Move up' }).click();
      await memberRow(page, 'Beta story').getByRole('button', { name: 'Move up' }).click();
      const betaRow = memberRow(page, 'Beta story');
      const gammaRow = memberRow(page, 'Gamma story');
      await betaRow.locator('[data-collection-note-editor] summary').click();
      const betaNote = betaRow.getByRole('textbox', { name: 'Note: Beta story' });
      await betaNote.fill('A margin thought');
      await gammaRow.locator('[data-collection-note-editor] summary').click();
      const gammaNote = gammaRow.getByRole('textbox', { name: 'Note: Gamma story' });
      await gammaNote.fill('A second margin thought');
      expect(await betaNote.inputValue()).toBe('A margin thought');
      uncertainNoteMember = gamma.id;
      const saveCollection = page.getByRole('button', { name: 'Save collection' });
      await saveCollection.click();
      const gammaNoteCalls = () =>
        calls.filter((call) => call.method === 'PATCH' && call.path.endsWith(`/members/${gamma.id}`));
      await until(() => gammaNoteCalls().length === 1, 'the uncertain Gamma note write');
      await betaRow.locator(`[data-collection-note-saved="${beta.id}"]`).waitFor();
      await page.locator('main').getByRole('alert').waitFor();
      expect(await gammaRow.locator(`[data-collection-note-saved="${gamma.id}"]`).count()).toBe(0);
      const retry = page.getByRole('button', { name: 'Retry the original change' });
      await retry.waitFor();
      const uncertainKey = gammaNoteCalls()[0]!.key;
      expect(uncertainKey).toMatch(uuid);
      await retry.click();
      await page.locator('[data-collection-save]').waitFor({ state: 'detached' });
      expect(gammaNoteCalls()).toHaveLength(2);
      expect(gammaNoteCalls().map((call) => call.key)).toEqual([uncertainKey, uncertainKey]);
      expect(gammaNoteCalls().map((call) => call.body)).toEqual([
        { note: 'A second margin thought' },
        { note: 'A second margin thought' },
      ]);
      expect(await noted(beta.id)).toMatchObject({
        path: `/v1/collections/${shelf.id}/members/${beta.id}`,
        body: { note: 'A margin thought' },
      });
      expect(shelf.members.find((member) => member.id === gamma.id)?.note).toBe('A second margin thought');
      expect(shelf.members.find((member) => member.id === alpha.id)?.note).toBeNull();
      expect(shelf.members.map((member) => member.id)).toEqual([beta.id, alpha.id, gamma.id]);
      expect(
        calls.find((call) => call.method === 'PATCH' && call.path === `/v1/collections/${shelf.id}`)?.body,
      ).toMatchObject({
        revision: noteBasis,
      });
      await page.locator(`[data-collection-member-id="${beta.id}"]`).getByText('A margin thought').waitFor();
      await page.getByRole('button', { name: 'Edit', exact: true }).click();

      calls.length = 0;
      const row = memberRow(page, 'Alpha story');
      await row.getByRole('button', { name: 'Remove member' }).click();
      await page.getByRole('button', { name: 'Save collection' }).click();
      expect(writes()).toHaveLength(0);
      await page.getByRole('alertdialog').getByRole('button', { name: 'Save collection' }).click();
      expect((await removed(alpha.id)).key).toMatch(uuid);
      await page.locator('[data-collection-save]').waitFor({ state: 'detached' });
      expect(await mainText(page)).not.toContain('Alpha story');
      expect(shelf.members.map((item) => item.id)).toEqual([beta.id, gamma.id]);
    } finally {
      await closeContext(scripted.page.context());
    }

    resetShelf();
    const dragging = await open(`/en/collections/${shelf.id}`);
    try {
      const page = dragging.page;
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      const source = page.locator(`[data-member="${gamma.id}"] [data-drag-handle]`);
      const target = page.locator(`[data-member="${alpha.id}"]`);
      calls.length = 0;
      await source.dragTo(target);
      expect(writes()).toHaveLength(0);
      await page.getByRole('button', { name: 'Save collection' }).click();
      const dragged = await moved(gamma.id);
      expect(dragged).toMatchObject({
        method: 'POST',
        path: `/v1/collections/${shelf.id}/members/${gamma.id}:move`,
        body: { after: null },
      });
      expect(dragged.key).toMatch(uuid);
      await page.locator('[data-collection-save]').waitFor({ state: 'detached' });
      const order = await mainText(page);
      expect(order.indexOf('Gamma story')).toBeLessThan(order.indexOf('Alpha story'));
      expect(order.indexOf('Alpha story')).toBeLessThan(order.indexOf('Beta story'));
      expect(shelf.members.map((item) => item.id)).toEqual([gamma.id, alpha.id, beta.id]);
    } finally {
      await closeContext(dragging.page.context());
    }
  },
  timeout,
);

test(
  'the curator sees when their collection holds at most 5000 members',
  async () => {
    resetShelf();
    const { page } = await open(`/en/collections/${packed.id}`);
    try {
      const main = await mainText(page);
      expect(main).toContain('A collection holds at most 5000 members.');
      expect(main).toContain('Packed shelf');
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'another person sees no editing controls, and can follow or unfollow a public collection',
  async () => {
    resetShelf();
    shelves.set(shelf.id, shelf);
    const plain = await open(`/en/collections/${shelf.id}`, {
      sub: 'blake',
      javaScript: false,
    });
    try {
      expect(await plain.page.getByRole('button', { name: /^Follow(?: · (?:Private|Public))?$/ }).count()).toBe(0);
    } finally {
      await closeContext(plain.page.context());
    }
    resetShelf();
    const { page, access } = await open(`/en/collections/${shelf.id}`, {
      sub: 'blake',
    });
    try {
      expect(await page.getByRole('heading', { level: 1 }).innerText()).toBe('Night reading');
      expect(await page.locator('[data-visibility]').count()).toBe(0);
      for (const name of ['More actions', 'Move up', 'Move down', 'Move to top', 'Save note', 'Remove member']) {
        expect(await page.getByRole('button', { name, exact: true }).count(), name).toBe(0);
      }
      expect(await page.getByRole('button', { name: 'Edit', exact: true }).count()).toBe(0);
      expect(await page.getByRole('menuitem', { name: 'Delete' }).count()).toBe(0);
      const followRead = calls.find((call) => call.method === 'GET' && call.path === `/v1/follows/${shelf.id}`);
      expect(followRead).toMatchObject({
        view: 'FULL',
        authorization: `Bearer ${access}`,
      });
      calls.length = 0;
      await page.getByRole('button', { name: 'Follow · Private', exact: true }).click();
      await page.getByRole('button', { name: 'Following', exact: true }).waitFor();
      const followed = writes().find((call) => call.path === `/v1/follows/${shelf.id}`);
      expect(followed).toMatchObject({
        method: 'PUT',
        authorization: `Bearer ${access}`,
      });
      expect(followed?.key).toMatch(uuid);
      expect(await mainText(page)).toContain('Following');
      calls.length = 0;
      await page.getByRole('button', { name: 'Following', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Unfollow', exact: true }).click();
      await page.getByRole('button', { name: 'Follow · Private', exact: true }).waitFor();
      const unfollowed = writes().find((call) => call.path === `/v1/follows/${shelf.id}`);
      expect(unfollowed).toMatchObject({
        method: 'DELETE',
        authorization: `Bearer ${access}`,
      });
      expect(unfollowed?.key).toMatch(uuid);
      expect(await page.getByRole('button', { name: 'Unfollow', exact: true }).count()).toBe(0);
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);
