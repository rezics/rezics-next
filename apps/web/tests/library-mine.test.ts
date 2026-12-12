import { Window } from 'happy-dom';
import { libraryBrowserSuite } from './support/library-browser.ts';
import { afterAll, expect, test as bunTest } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { sessionCookieName as session, websiteIssuer } from './support/website-issuer.ts';

import type { Page } from 'playwright';

const timeout = 300_000;
const scopes = ['openid'];

const website = await websiteIssuer(scopes);
type Collection = {
  id: string;
  curatorAccountId: string;
  title: string;
  description: string | null;
  visibility: 'private' | 'public' | 'unlisted';
  revision: number;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
  curator: { id: string; handle: string | null; displayName: string | null } | null;
};
type Follow = {
  targetId: string;
  targetType: 'subject' | 'collection' | 'space';
  state: 'following' | 'unfollowed';
  reason: 'explicit' | 'library' | 'membership';
  updatedAt: string;
  target: { id: string; type: string; label: string } | null;
};
type Call = {
  method: string;
  path: string;
  view: string | null;
  limit: string | null;
  cursor: string | null;
  authorization: string | null;
  key: string | null;
};

const calls: Call[] = [];
let followRows: Follow[] = [];
const owner = { id: 'alice', handle: 'ada', displayName: 'Ada Lovelace' };
const stamp = '2026-10-26T12:00:00.000Z';
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const collections: Collection[] = Array.from({ length: 101 }, (_, index) => {
  const number = index + 1;
  return {
    id: id(1000 + number),
    curatorAccountId: 'alice',
    title: `Collection ${String(number).padStart(3, '0')}`,
    description: null,
    visibility: (['private', 'public', 'unlisted'] as const)[index % 3]!,
    revision: 1,
    memberCount: number,
    createdAt: new Date(Date.UTC(2026, 0, number)).toISOString(),
    updatedAt: new Date(Date.UTC(2026, 0, number)).toISOString(),
    curator: owner,
  };
}).reverse();

function reset() {
  calls.length = 0;
  followRows = [
    {
      targetId: id(2001),
      targetType: 'subject',
      state: 'following',
      reason: 'library',
      updatedAt: stamp,
      target: { id: id(2001), type: 'book', label: 'Followed subject' },
    },
    {
      targetId: id(2002),
      targetType: 'collection',
      state: 'following',
      reason: 'explicit',
      updatedAt: stamp,
      target: { id: id(2002), type: 'collection', label: 'Followed collection' },
    },
    {
      targetId: id(2003),
      targetType: 'space',
      state: 'following',
      reason: 'membership',
      updatedAt: stamp,
      target: { id: id(2003), type: 'space', label: 'Followed space' },
    },
    {
      targetId: 'hidden-follow-target-id',
      targetType: 'subject',
      state: 'following',
      reason: 'explicit',
      updatedAt: stamp,
      target: null,
    },
    {
      targetId: id(2004),
      targetType: 'subject',
      state: 'unfollowed',
      reason: 'explicit',
      updatedAt: stamp,
      target: { id: id(2004), type: 'book', label: 'No longer followed' },
    },
  ];
}

const json = (body: unknown, status = 200, problem = false) =>
  Response.json(body, {
    status,
    headers: { 'cache-control': 'no-store', ...(problem ? { 'content-type': 'application/problem+json' } : {}) },
  });
function apiProblem(status: number, code: string) {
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

const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/v1/platform/exposure') return json({ admitted: ['personal_library', 'collections'] });
    if (url.pathname.startsWith('/auth/')) return website.handle(request, url);
    if (!url.pathname.startsWith('/v1/')) return new Response(null, { status: 404 });
    calls.push({
      method: request.method,
      path: url.pathname,
      view: url.searchParams.get('view'),
      limit: url.searchParams.get('limit'),
      cursor: url.searchParams.get('cursor'),
      authorization: request.headers.get('authorization'),
      key: request.headers.get('idempotency-key'),
    });
    if (['/v1/collections', '/v1/follows'].includes(url.pathname) || url.pathname.startsWith('/v1/follows/')) {
      if (website.actor(request) !== 'alice') return json(apiProblem(401, 'authentication_required'), 401, true);
    }
    if (request.method === 'GET' && url.pathname === '/v1/collections') {
      if (url.searchParams.get('curatorAccountId') !== 'alice') return json(apiProblem(404, 'not_found'), 404, true);
      const limit = Number(url.searchParams.get('limit') ?? 20);
      const offset = url.searchParams.get('cursor') === 'collections-next' ? 100 : 0;
      const page = collections.slice(offset, offset + limit);
      return json({ collections: page, next: offset + page.length < collections.length ? 'collections-next' : null });
    }
    if (request.method === 'GET' && url.pathname === '/v1/follows') return json({ follows: followRows, next: null });
    const followId = /^\/v1\/follows\/([^/]+)$/.exec(url.pathname)?.[1];
    if (request.method === 'DELETE' && followId) {
      followRows = followRows.map((follow) =>
        follow.targetId === followId ? { ...follow, state: 'unfollowed' } : follow,
      );
      return json({ follow: followRows.find((follow) => follow.targetId === followId) });
    }
    return json(apiProblem(404, 'not_found'), 404, true);
  },
});

const { test, site, withBrowserContext, closeContext, cleanupSuite } = libraryBrowserSuite(
  bunTest,
  fake,
  website.clientEnv,
);

async function readPage(path: string, signedIn = true) {
  const cookie = signedIn ? (await website.signIn(await site(), path)).session : undefined;
  const response = await fetch(`${await site()}${path}`, {
    redirect: 'manual',
    headers: cookie ? { cookie: `${session}=${cookie}` } : {},
  });
  return { status: response.status, html: await response.text(), cookie, location: response.headers.get('location') };
}
async function readWithCookie(path: string, cookie: string) {
  const response = await fetch(`${await site()}${path}`, {
    redirect: 'manual',
    headers: { cookie: `${session}=${cookie}` },
  });
  return { status: response.status, html: await response.text(), location: response.headers.get('location') };
}
async function open(path: string, cookie: string): Promise<Page> {
  const { value: page } = await withBrowserContext(
    { viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' },
    async (context) => {
      await context.addCookies([
        { name: session, value: cookie, domain: '127.0.0.1', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' },
      ]);
      const page = await context.newPage();
      const url = `${await site()}${path}`;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await page.goto(url, { waitUntil: 'networkidle' });
        try {
          await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 15_000 });
          return page;
        } catch (error) {
          if (attempt === 2) throw error;
        }
      }
      return page;
    },
  );
  return page;
}
const htmlWindow = new Window();
const parser = new htmlWindow.DOMParser();
function documentOf(html: string) {
  return parser.parseFromString(html, 'text/html');
}
afterAll(cleanupSuite);

test(
  'a signed-in person sees their own collections of every visibility, newest first, paged',
  async () => {
    reset();
    const canonical = '/en/library/collections?layout=rows';
    const redirect = await readPage('/en/library/collections');
    expect(redirect.status).toBe(307);
    expect(new URL(redirect.location!, await site()).href).toBe(new URL(canonical, await site()).href);
    const first = await readWithCookie(canonical, redirect.cookie!);
    expect(first.status).toBe(200);
    const directory = documentOf(first.html);
    const body = directory.querySelector('[data-collections-list-region]')!.textContent;
    expect(body).toContain('Collection 101');
    expect(body).toContain('Collection 002');
    expect(body).not.toContain('Collection 001');
    expect(body.indexOf('Collection 101')).toBeLessThan(body.indexOf('Collection 002'));
    expect(body).toContain('Private');
    expect(body).toContain('Public');
    expect(body).toContain('Unlisted');
    expect(calls).toContainEqual(
      expect.objectContaining({
        method: 'GET',
        path: '/v1/collections',
        view: 'FULL',
        limit: '100',
        cursor: null,
        authorization: 'Bearer access-1',
      }),
    );
    const page = await open(canonical, redirect.cookie!);
    const create = page.locator('a[href="/en/collections/new"]').first();
    await create.waitFor();
    const next = page.locator('[data-current-directory]').getByRole('link', { name: 'More', exact: true });
    expect(await next.getAttribute('href')).toContain('cursor=collections-next');
    await next.click();
    await page.waitForURL((url) => url.searchParams.get('cursor') === 'collections-next');
    const secondList = page.locator('[data-collections-list-region]');
    await secondList.getByRole('heading', { name: 'Collection 001', exact: true }).waitFor();
    expect(await secondList.innerText()).not.toContain('Collection 002');
  },
  timeout,
);

test(
  'a signed-in person sees what they follow (subjects, collections and spaces), and can unfollow',
  async () => {
    reset();
    const first = await readPage('/en/library/following');
    expect(first.status).toBe(200);
    const list = documentOf(first.html).querySelector('ul[aria-label="Following"]')!;
    const body = list.textContent;
    expect(body).toContain('Followed subject');
    expect(body).toContain('Followed collection');
    expect(body).toContain('Followed space');
    expect(body).toContain('Unavailable');
    const unavailable = [...list.querySelectorAll('li')].find((row) => row.textContent.includes('Unavailable'))!;
    expect(unavailable.querySelector('a')).toBeNull();
    expect(unavailable.hasAttribute('data-follow-target')).toBe(false);
    expect(first.html).not.toContain('hidden-follow-target-id');
    expect(body).not.toContain('No longer followed');

    const cookie = first.cookie!;
    const page = await open('/en/library/following', cookie);
    try {
      const collection = page.getByRole('link', { name: 'Followed collection', exact: true });
      await collection.waitFor();
      expect(await collection.getAttribute('href')).toBe(`/en/collections/${id(2002)}`);
      for (const [title, reason] of [
        ['Followed subject', 'Added from your library'],
        ['Followed space', 'Required by membership'],
      ]) {
        await page.getByRole('button', { name: `Inspect ${title}`, exact: true }).click();
        const inspection = page.getByRole('dialog');
        const name = 'References and follow details';
        await inspection.locator('button[data-slot="content-action-trigger"]').click();
        await page.getByText(name, { exact: true }).click();
        const details = page.getByRole('dialog', { name });
        expect(await details.innerText()).toContain(reason);
        await page.keyboard.press('Escape');
        await details.waitFor({ state: 'hidden' });
        await inspection.getByRole('button', { name: 'Close inspection' }).click();
      }
      await page.getByRole('button', { name: 'More actions for Followed subject' }).click();
      await page.getByRole('menuitem', { name: 'Unfollow' }).click();
      await page.getByRole('link', { name: 'Followed subject', exact: true }).waitFor({ state: 'detached' });
      expect(calls.some((call) => call.method === 'DELETE' && call.path === `/v1/follows/${id(2001)}`)).toBe(true);
      const deletion = calls.find((call) => call.method === 'DELETE')!;
      expect(deletion.key).toMatch(/^[0-9a-f-]{36}$/i);
      const hiddenRow = page
        .getByRole('listitem')
        .filter({ has: page.getByRole('button', { name: 'Inspect Unavailable', exact: true }) });
      expect(await hiddenRow.getByRole('link').count()).toBe(0);
      expect(await hiddenRow.getAttribute('data-follow-target')).toBe('hidden-follow-target-id');
      await hiddenRow.getByRole('button', { name: 'More actions for Unavailable' }).click();
      await page.getByRole('menuitem', { name: 'Unfollow' }).click();
      await hiddenRow.waitFor({ state: 'detached' });
      expect(calls.filter((call) => call.method === 'DELETE').map((call) => call.path)).toEqual([
        `/v1/follows/${id(2001)}`,
        '/v1/follows/hidden-follow-target-id',
      ]);
    } finally {
      await closeContext(page.context());
    }
  },
  timeout,
);

test(
  'signed out, both pages redirect to sign-in',
  async () => {
    reset();
    for (const path of ['/en/library/collections?layout=rows', '/en/library/following']) {
      const page = await readPage(path, false);
      expect(page.status).toBe(302);
      expect(page.location).toBe(`/auth/sign-in?return_to=${encodeURIComponent(path)}`);
    }
    expect(calls.filter(({ path }) => path === '/v1/collections' || path === '/v1/follows')).toHaveLength(0);
  },
  timeout,
);
