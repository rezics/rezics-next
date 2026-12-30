import { startDevServer } from './support/dev-server.ts';
import { afterAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { chromium, type Browser, type Page } from 'playwright';
import { sessionCookieName as sessionCookie, websiteIssuer } from './support/website-issuer.ts';
import { createStoryRecordedKernelFetch, storyViewerId } from '../src/kernel/fake';
import { recordedStripeUnit } from '../src/kernel/fake/creator-offers';
import { fixedEditionTerms } from '../src/kernel/fake/entitlements';
import { interfaceRealmId, interfaceRealmDiscussionThreads } from '../src/kernel/fake/realm-home-interface';
import { m } from '../src/paraglide/messages.js';
import { threadHref } from '../src/threads/thread-href';

const timeout = 300_000;
const scopes = [
  'thread:create',
  'post:create',
  'media:create',
  'media:read_reservation',
  'media:read',
  'media:complete',
  'media:delete',
  'order:create',
  'order:read',
];
const website = await websiteIssuer(scopes);
type KernelCall = { method: string; path: string; body: unknown; authorization: string | null };
const calls: KernelCall[] = [];
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const recorded = createStoryRecordedKernelFetch();
const thread = interfaceRealmDiscussionThreads[0]!;
const threadId = thread.id;
const subjectId = id(3);
const offerId = id(4);
const threadPath = `/en${threadHref(thread)}`;
let closedReads = false;
let writeRefusal: 'platform_closed' | 'forbidden' | null = null;
let mediaClosed = false;
let checkoutClosed = false;

function reset() {
  calls.length = 0;
  closedReads = false;
  writeRefusal = null;
  mediaClosed = false;
  checkoutClosed = false;
}

function json(body: unknown, status = 200, problem = false) {
  return Response.json(body, {
    status,
    headers: { 'cache-control': 'no-store', ...(problem ? { 'content-type': 'application/problem+json' } : {}) },
  });
}

function platformProblem(status = 403, code = 'platform_closed') {
  return {
    type: `https://rezics.com/problems/${code}`,
    title: code,
    status,
    code,
    retryable: false,
    effect_status: 'not_applied',
    request_id: randomUUID(),
  };
}

const problemResponse = (code: string) => json(platformProblem(403, code), 403, true);

const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/v1/platform/exposure') return json({ admitted: ['purchases'] });
    if (url.pathname.startsWith('/auth/')) return website.handle(request, url);
    if (!url.pathname.startsWith('/v1/')) return new Response(null, { status: 404 });
    const body = request.method === 'POST' ? await request.clone().json() : null;
    calls.push({
      method: request.method,
      path: url.pathname,
      body,
      authorization: request.headers.get('authorization'),
    });

    const closedReadPath =
      url.pathname === `/v1/subjects/${subjectId}` ||
      url.pathname === `/v1/realms/${interfaceRealmId}` ||
      url.pathname === `/v1/threads/${threadId}/reading-page` ||
      url.pathname === `/v1/offers/${offerId}`;
    if (
      request.method === 'POST' &&
      url.pathname === '/v1/pages:read' &&
      closedReads &&
      body?.target?.subject === subjectId
    )
      return problemResponse('platform_closed');
    if (request.method === 'GET' && closedReadPath && closedReads) return problemResponse('platform_closed');

    if (request.method === 'GET' && url.pathname === `/v1/offers/${offerId}`)
      return json({
        offer: {
          id: offerId,
          revision: 1,
          moneyUnit: recordedStripeUnit,
          taxBehavior: 'exclusive',
          contentEdition: { ...fixedEditionTerms, targetSubjectId: subjectId },
          contentPost: null,
          subject: null,
          targetSubjectId: subjectId,
          title: 'A field guide to stars',
          currency: 'usd',
          unitAmountMinor: 123456,
          state: 'active',
        },
      });
    if (
      closedReads &&
      request.method === 'POST' &&
      (url.pathname === '/v1/subjects:search' || url.pathname === '/v1/subjects:facets')
    )
      return problemResponse('platform_closed');
    if (
      request.method === 'POST' &&
      (url.pathname === '/v1/threads' || url.pathname === `/v1/threads/${threadId}/posts`)
    ) {
      if (writeRefusal) return problemResponse(writeRefusal);
      return json({ error: 'Unexpected open write' }, 500);
    }
    if (request.method === 'POST' && url.pathname === '/v1/media')
      return mediaClosed ? problemResponse('platform_closed') : json({ media: {} }, 201);
    if (request.method === 'POST' && url.pathname === '/v1/orders')
      return checkoutClosed ? problemResponse('platform_closed') : json({ order: {} }, 201);
    return recorded(request);
  },
});

let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let started: Promise<string> | undefined;

function site(): Promise<string> {
  started ??= startDevServer({
    env: {
      KERNEL_ORIGIN: fake.url.origin,
      AUTH_ISSUER: `${fake.url.origin}/auth`,
      ...website.clientEnv,
    },
    warmUpPaths: [],
  }).then((running) => {
    server = running;
    return running.origin;
  });
  return started;
}

async function signIn(path: string) {
  return (await website.signIn(await site(), path, storyViewerId)).session;
}

let browser: Browser | undefined;
async function open(path: string, signedIn = true): Promise<Page> {
  const value = signedIn ? await signIn(path) : undefined;
  const origin = await site();
  browser ??= await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' });
  if (value)
    await context.addCookies([
      { name: sessionCookie, value, domain: '127.0.0.1', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' },
    ]);
  const page = await context.newPage();
  await page.goto(`${origin}${path}`, { waitUntil: 'networkidle' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
  return page;
}

afterAll(async () => {
  await browser?.close();
  fake.stop(true);
  await server?.stop();
});

const editor = (page: Page) => page.locator('main').getByRole('textbox', { name: /^(thread body|reply)$/i });
const title = (page: Page) => page.getByRole('textbox', { name: 'Title', exact: true });
const send = (page: Page, startThread = false) =>
  page.locator('main').getByRole('button', { name: startThread ? 'Publish' : 'Send', exact: true });
const closedText = {
  en: { heading: 'Not open yet', message: 'This part of REZICS is not open yet.' },
  ja: { heading: 'まだ公開されていません', message: 'REZICSのこの部分は、まだ公開されていません。' },
};

async function expectClosedPage(path: string, locale: keyof typeof closedText = 'en') {
  const response = await fetch(`${await site()}${path}`);
  const responseHtml = await response.text();
  expect(response.status, path).toBe(403);
  expect(responseHtml).toContain(closedText[locale].heading);
  expect(responseHtml).toContain(closedText[locale].message);
}

test(
  'a closed Realm returns a localized 403 in English and Japanese',
  async () => {
    reset();
    closedReads = true;
    await expectClosedPage(`/en/realms/${interfaceRealmId}`);
    await expectClosedPage(`/ja/realms/${interfaceRealmId}`, 'ja');
  },
  timeout,
);

test(
  'subject, discussion and offer pages share the closed read page',
  async () => {
    reset();
    closedReads = true;
    for (const path of [`/en/subjects/${subjectId}`, threadPath, `/en/offers/${offerId}`]) await expectClosedPage(path);
  },
  timeout,
);

test(
  'a closed search reports the refusal on the results page',
  async () => {
    reset();
    closedReads = true;
    const page = await open('/en/search?q=stars', false);
    try {
      await page
        .locator('[data-search-page]')
        .getByRole('alert')
        .getByRole('heading', { name: m.discovery_closed({}, { locale: 'en' }), exact: true })
        .waitFor();
      expect(new URL(page.url()).pathname).toBe('/en/search');
      expect(new URL(page.url()).searchParams.get('q')).toBe('stars');
      expect(calls.filter((call) => call.path === '/v1/subjects:search')).toEqual([
        expect.objectContaining({
          method: 'POST',
          authorization: null,
          body: expect.objectContaining({ representation: 'discovery-v1', text: 'stars' }),
        }),
      ]);
      expect(calls.some((call) => call.path === '/v1/subjects:facets')).toBe(false);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

// Both write composers keep the browser draft and idempotency key after a platform refusal.
test(
  'a closed thread start or reply keeps its draft and says it is not open yet',
  async () => {
    for (const startThread of [true, false]) {
      reset();
      writeRefusal = 'platform_closed';
      const path = startThread ? `/en/discussions/new/${interfaceRealmId}` : threadPath;
      const page = await open(path);
      try {
        await editor(page).waitFor({ state: 'visible' });
        if (startThread) await title(page).fill('Keep this title');
        await editor(page).fill('Keep this argument');
        const key = await page.locator('input[name="idempotency_key"]').inputValue();
        await send(page, startThread).click();
        const alert = page
          .locator('main')
          .getByRole('alert')
          .filter({ hasText: /not open yet/i });
        await alert.waitFor();
        expect(await alert.innerText()).toMatch(/not open yet/i);
        expect(await editor(page).innerText()).toBe('Keep this argument');
        if (startThread) expect(await title(page).inputValue()).toBe('Keep this title');
        expect(await page.locator('input[name="idempotency_key"]').inputValue()).toBe(key);
        const writePath = startThread ? '/v1/threads' : `/v1/threads/${threadId}/posts`;
        const writes = calls.filter((call) => call.method === 'POST' && call.path === writePath);
        expect(writes).toHaveLength(1);
        expect(writes[0]!.authorization).toMatch(/^Bearer /);
        if (startThread) expect(writes[0]!.body).toMatchObject({ placeId: interfaceRealmId, title: 'Keep this title' });
      } finally {
        await page.context().close();
      }
    }
  },
  timeout,
);

// Reserve an image from the real editor flow and start checkout from the real offer page.
test(
  'a closed media reservation or checkout start says it is not open yet',
  async () => {
    reset();
    mediaClosed = true;
    const mediaPage = await open(threadPath);
    try {
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lS8AAAAASUVORK5CYII=',
        'base64',
      );
      await editor(mediaPage).fill('Keep this sentence');
      await mediaPage.locator('main').getByRole('button', { name: 'Image', exact: true }).click();
      const dialog = mediaPage.getByRole('dialog', { name: 'Insert image' });
      await dialog
        .getByLabel('Choose image file')
        .setInputFiles({ name: 'chart.png', mimeType: 'image/png', buffer: png });
      await dialog.getByLabel('Alt text').fill('A chart');
      await dialog.getByRole('button', { name: 'Insert image' }).click();
      const mediaAlert = mediaPage
        .locator('main')
        .getByRole('alert')
        .filter({ hasText: /not open yet/i });
      await mediaAlert.waitFor();
      expect(await mediaAlert.innerText()).toMatch(/not open yet/i);
      expect(calls.some((call) => call.path === '/v1/media')).toBe(true);
      expect(await editor(mediaPage).innerText()).toContain('Keep this sentence');
    } finally {
      await mediaPage.context().close();
    }

    reset();
    checkoutClosed = true;
    const checkoutPage = await open(`/en/offers/${offerId}`);
    try {
      await checkoutPage.getByRole('button', { name: /^buy$/i }).click();
      const alert = checkoutPage
        .locator('main')
        .getByRole('status')
        .filter({ hasText: /not open yet/i });
      await alert.waitFor();
      expect(await alert.innerText()).toMatch(/not open yet/i);
      expect(calls.some((call) => call.path === '/v1/orders')).toBe(true);
    } finally {
      await checkoutPage.context().close();
    }
  },
  timeout,
);

// A normal permission denial remains the existing, distinct message.
test(
  'an ordinary forbidden reply keeps its existing message',
  async () => {
    reset();
    writeRefusal = 'forbidden';
    const page = await open(threadPath);
    try {
      await editor(page).fill('Keep this argument');
      await send(page).click();
      const alert = page.locator('main').getByRole('alert');
      await alert.waitFor();
      expect(await alert.innerText()).toContain('You do not have permission to publish this contribution.');
      expect(await alert.innerText()).not.toMatch(/not open yet/i);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);
