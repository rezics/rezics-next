import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { startDevServer } from './support/dev-server.ts';
import { readSessionToken } from './session-token';
import { afterAll, expect, test } from 'bun:test';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { sessionCookieName as session, websiteIssuer } from './support/website-issuer.ts';

import { chromium, type Browser, type Page } from 'playwright';
import type { KernelClient, ReadingPageResponse } from '@rezics/client';
import { documentText, fromPlainText } from '@rezics/document';
import { interfaceRealmDiscussionThreads } from '../src/kernel/fake/realm-home-interface';
import { authoredReadingPage } from '../src/kernel/fake/thread-reading-page';

const timeout = 300_000;
const scopes = [
  'thread:create',
  'post:create',
  'media:create',
  'media:read_reservation',
  'media:read',
  'media:complete',
  'media:delete',
];

// A 1×1 PNG. The reply records this file's natural width and height.
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const website = await websiteIssuer(scopes);

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

type CreateDraft = Extract<Parameters<KernelClient['threads']['post']>[0], { title: string }>;
type Thread = ReadingPageResponse['thread'];

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const discussionSubjectId = id(20);
const publicationScope = { placeId: PAGE_GLOBAL_CONTEXT, subjectId: discussionSubjectId };
const publicationPath = `/en/subjects/${discussionSubjectId}/publish/${PAGE_GLOBAL_CONTEXT}/discussion`;
const discussionPath = `/en/discussions/new/${PAGE_GLOBAL_CONTEXT}`;
const licence = 'LicenseRef-rezics-terms';
const existing = interfaceRealmDiscussionThreads[0]!;
const globalPolicyId = id(21);
const threads = new Map<string, Thread>();
const createdThreadKeys = new Map<string, string>();

function recordThread(
  threadId: string,
  draft: Pick<CreateDraft, 'title' | 'body' | 'mediaIds' | 'placeId' | 'subjectId' | 'subjectIds'>,
): Thread {
  const references = draft.subjectIds ?? [];
  const subjectIds = draft.subjectId
    ? [draft.subjectId, ...references.filter((id) => id !== draft.subjectId)]
    : references;
  const thread: Thread = {
    ...existing,
    id: threadId,
    title: draft.title,
    placeId: draft.placeId,
    boardId: globalPolicyId,
    subjectIds,
    licence,
    firstPost: {
      ...existing.firstPost,
      boardId: globalPolicyId,
      subjectIds,
      id: id(13),
      threadId,
      licence,
      mediaIds: draft.mediaIds ?? [],
      body: draft.body,
    },
  };
  threads.set(threadId, thread);
  return thread;
}

function readingPage(thread: Thread, member: string | undefined): ReadingPageResponse {
  const page = authoredReadingPage(thread);
  if (member) page.viewer = { kind: 'account', id: member };
  return page;
}

function readKey(request: Request): string | null {
  const header = request.headers.get('idempotency-key');
  if (!header) return null;
  const key: unknown = JSON.parse(header);
  return typeof key === 'string' ? key : null;
}

type Call = { method: string; path: string; body: unknown; key: string | null; authorization: string | null };
const calls: Call[] = [];
type Reservation = {
  id: string;
  state: 'reserved' | 'uploaded' | 'available';
  byteCount: number;
  mediaType: string;
  sha256: string | null;
  containerId: string;
  uploaderId: string;
  key: string;
  reservationRequestId: string;
  polls: number;
};
const reservations = new Map<string, Reservation>();
const futureThreads = new Map<string, string>();

function contentId(): string {
  const bytes = randomBytes(16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Buffer.from(bytes).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function mediaProblem(status: number, code: string) {
  return Response.json(
    {
      type: `https://rezics.com/problems/${code}`,
      title: code,
      status,
      code,
      retryable: status === 429,
      effect_status: 'not_applied',
      request_id: randomUUID(),
    },
    { status, headers: { 'content-type': 'application/problem+json' } },
  );
}
function reset() {
  calls.length = 0;
  reservations.clear();
  futureThreads.clear();
  createdThreadKeys.clear();
  threads.clear();
}

function reservedContainer(input: { containerId?: string; newThread?: { idempotencyKey?: string } }): string {
  if (typeof input.containerId === 'string') return input.containerId;
  const key = input.newThread?.idempotencyKey;
  if (typeof key !== 'string') return '';
  const known = futureThreads.get(key);
  if (known) return known;
  const created = contentId();
  futureThreads.set(key, created);
  return created;
}

// The media routes follow the content media API exercised by media.test.ts and media-reserve.test.ts.
const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/auth/')) return website.handle(request, url);
    if (!url.pathname.startsWith('/v1/')) return new Response(null, { status: 404 });
    const body = request.method === 'POST' ? await request.json() : null;
    calls.push({
      method: request.method,
      path: url.pathname,
      body,
      key: request.headers.get('idempotency-key'),
      authorization: request.headers.get('authorization'),
    });
    const sub = website.actor(request);
    const mediaMatch = /^\/v1\/media(?:\/([^/:]+)(?::(complete))?)?$/.exec(url.pathname);
    if (mediaMatch) {
      if (!sub) return mediaProblem(401, 'authentication_required');
      if (!mediaMatch[1] && request.method === 'POST') {
        if (!request.headers.get('idempotency-key')) return mediaProblem(400, 'invalid_request');
        const input = body as {
          containerId?: string;
          mediaType?: string;
          byteCount?: number;
          sha256?: string;
          newThread?: { idempotencyKey?: string };
        };
        if (input.newThread && threads.has(futureThreads.get(input.newThread.idempotencyKey ?? '') ?? ''))
          return mediaProblem(409, 'conflict');
        if (input.containerId && !threads.has(input.containerId)) return mediaProblem(403, 'forbidden');
        const mediaId = contentId();
        const media: Reservation = {
          id: mediaId,
          state: 'reserved',
          byteCount: input.byteCount ?? 0,
          mediaType: input.mediaType ?? 'application/octet-stream',
          sha256: input.sha256 ?? null,
          containerId: reservedContainer(input),
          uploaderId: sub,
          key: `m/${mediaId}/original`,
          reservationRequestId: randomUUID(),
          polls: 0,
        };
        reservations.set(mediaId, media);
        return Response.json({ media }, { status: 201, headers: { location: `/v1/media/${mediaId}` } });
      }
      const entry = reservations.get(mediaMatch[1] ?? '');
      if (!entry || entry.uploaderId !== sub) return mediaProblem(404, 'not_found');
      if (mediaMatch[2] === 'complete' && request.method === 'POST') {
        if (!request.headers.get('idempotency-key')) return mediaProblem(400, 'invalid_request');
        const sent = body as { byteCount?: number; sha256?: string; containerId?: string };
        if (sent.byteCount !== entry.byteCount || sent.containerId !== entry.containerId)
          return mediaProblem(400, 'invalid_request');
        if (entry.sha256 !== null && sent.sha256 !== entry.sha256) return mediaProblem(400, 'invalid_request');
        entry.state = 'uploaded';
        if (typeof sent.sha256 === 'string') entry.sha256 = sent.sha256;
        return Response.json({ media: { id: entry.id, state: 'uploaded' } });
      }
      if (request.method === 'GET') {
        if (entry.state === 'uploaded') {
          entry.polls += 1;
          if (entry.polls >= 2) entry.state = 'available';
        }
        return Response.json({ media: entry });
      }
      return mediaProblem(404, 'not_found');
    }
    if (request.method === 'GET') {
      if (url.pathname === `/v1/subjects/${discussionSubjectId}/threads`) {
        if (url.searchParams.get('place') !== publicationScope.placeId || url.searchParams.get('kind') !== 'discussion')
          return mediaProblem(404, 'not_found');
        return json({
          threads: [],
          next: null,
          reactionsAsOf: null,
          context: {
            subject: {
              id: discussionSubjectId,
              label: { value: 'A shared reading', language: 'en' },
              source: { partition: 0, epoch: 1, position: '1' },
            },
            place: { kind: 'global', id: publicationScope.placeId },
            kind: 'discussion',
          },
          entry: {
            state: 'current',
            request: { ...publicationScope, kind: 'discussion' },
            policy: { title: 'Global discussions', community: null, revision: '1' },
            actions: { createThread: sub ? 'allowed' : 'sign-in' },
          },
        });
      }
      const reading = /^\/v1\/threads\/([^/]+)(\/reading-page)?$/.exec(url.pathname);
      const thread = reading && threads.get(reading[1]!);
      if (thread) return json(reading[2] ? readingPage(thread, sub) : { thread });
    }
    if (request.method === 'POST' && url.pathname === '/v1/threads') {
      if (!sub) return mediaProblem(401, 'authentication_required');
      const key = readKey(request);
      if (!key) return mediaProblem(400, 'invalid_request');
      const draft = body as CreateDraft;
      const threadId = reservedContainer({ newThread: { idempotencyKey: key } });
      if (
        draft.mediaIds?.some((id) => {
          const media = reservations.get(id);
          return media?.state !== 'available' || media.containerId !== threadId || media.uploaderId !== sub;
        })
      )
        return mediaProblem(409, 'media_unavailable');
      const previous = createdThreadKeys.get(key);
      const thread = previous ? threads.get(previous)! : recordThread(threadId, draft);
      createdThreadKeys.set(key, thread.id);
      return Response.json({ thread }, { status: 201, headers: { Location: `/v1/threads/${thread.id}` } });
    }
    return mediaProblem(404, 'not_found');
  },
});

// The documented command, pointed at the fake through the environment it reads in development.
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
    exclusive: true,
  }).then((running) => {
    server = running;
    return running.origin;
  });
  return started;
}

async function signIn(returnTo: string) {
  const origin = await site();
  const auth = await website.signIn(origin, returnTo, existing.authorId, (params) => {
    expect(params.get('scope')?.split(' ').sort()).toEqual(['openid', 'offline_access', ...scopes].sort());
  });
  return { origin, ...auth };
}

let browser: Browser | undefined;
async function open(path: string): Promise<{ page: Page; access: string | undefined }> {
  const auth = await signIn(path);
  const { origin } = auth;
  browser ??= await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    reducedMotion: 'reduce',
  });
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
  await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded' });
  await hydrated(page);
  return { page, access: auth.access };
}
async function hydrated(page: Page) {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
}
afterAll(async () => {
  await browser?.close();
  fake.stop(true);
  await server?.stop();
});

const editor = (page: Page) => page.locator('main .ProseMirror[contenteditable="true"]');
const send = (page: Page) => page.locator('main').getByRole('button', { name: 'Publish', exact: true });
async function readyEditor(page: Page) {
  await editor(page).waitFor({ state: 'visible', timeout: 30_000 });
}
async function eventually(check: () => boolean) {
  const deadline = Date.now() + 20_000;
  while (!check() && Date.now() < deadline) await Bun.sleep(50);
  expect(check()).toBe(true);
}
type MediaHop = { method: string; url: string; type: string };
function watchMedia(page: Page) {
  const hops: MediaHop[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname === '/media' || url.pathname.startsWith('/media/'))
      hops.push({ method: request.method(), url: request.url(), type: request.headers()['content-type'] ?? '' });
  });
  return hops;
}
async function chooseImage(page: Page, alt: string) {
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  await page.getByRole('button', { name: 'Image', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Insert image' });
  await dialog.getByLabel('Choose image file').setInputFiles({ name: 'chart.png', mimeType: 'image/png', buffer: png });
  await dialog.getByLabel('Alt text').fill(alt);
  await dialog.getByRole('button', { name: 'Insert image' }).click();
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const title = (page: Page) => page.getByRole('textbox', { name: 'Title' });
const draftKey = (page: Page) => page.locator('input[name="idempotency_key"]');
const mediaPosts = () => calls.filter((call) => call.method === 'POST' && call.path === '/v1/media');

async function member() {
  const auth = await signIn('/en');
  const page = await fetch(`${auth.origin}/en`, { headers: { cookie: `${session}=${auth.session}` } });
  expect(page.status).toBe(200);
  const csrf = await readSessionToken(auth.origin, `${session}=${auth.session}`);
  expect(csrf).toBeDefined();
  return {
    origin: auth.origin,
    headers: { cookie: `${session}=${auth.session}`, origin: auth.origin, 'X-CSRF-Token': csrf! },
  };
}

function futureReservation(idempotencyKey = randomUUID(), sha256?: string) {
  return {
    newThread: { placeId: PAGE_GLOBAL_CONTEXT, idempotencyKey },
    purpose: 'post-image' as const,
    mediaType: 'image/png' as const,
    byteCount: 4,
    ...(sha256 === undefined ? {} : { sha256 }),
  };
}

// Choose a PNG on the opening draft, then create the thread with that media id.
test(
  "a member adds an image to a new thread's opening post, and the thread is created with its media id",
  async () => {
    reset();
    const { page, access } = await open(publicationPath);
    const hops = watchMedia(page);
    const transfer = Promise.withResolvers<void>();
    try {
      await readyEditor(page);
      await title(page).fill('A charted reading');
      await editor(page).fill('See this chart');
      const key = await draftKey(page).inputValue();
      expect(key).toMatch(uuid);
      expect(await send(page).isEnabled()).toBe(true);
      await page.route('**/media/*', async (route) => {
        if (route.request().method() === 'PUT') await transfer.promise;
        await route.continue();
      });
      await chooseImage(page, 'A reading chart');
      await page
        .getByRole('group', { name: 'A reading chart' })
        .getByText('Uploading image…', { exact: true })
        .waitFor();
      expect(await send(page).isDisabled(), 'send waits for the upload').toBe(true);
      transfer.resolve();
      await page.getByRole('img', { name: 'A reading chart' }).waitFor();
      expect(await send(page).isEnabled()).toBe(true);
      await eventually(() => hops.filter((hop) => hop.method === 'GET').length >= 2);
      const origin = new URL(page.url()).origin;
      expect(hops.every((hop) => new URL(hop.url).origin === origin)).toBe(true);
      expect(hops.map((hop) => hop.method)).toEqual(['POST', 'PUT', 'GET', 'GET']);
      expect(hops[0]!.url).toMatch(/\/media$/);
      expect(hops[1]!.type).toContain('image/png');
      const media = [...reservations.values()].at(-1)!;
      expect(hops[1]!.url).toBe(`${origin}/media/${media.id}`);
      const reserve = mediaPosts().at(-1);
      expect(reserve).toMatchObject({ authorization: `Bearer ${access}` });
      expect(reserve!.body).toEqual({
        newThread: { ...publicationScope, idempotencyKey: key },
        purpose: 'post-image',
        mediaType: 'image/png',
        byteCount: png.byteLength,
      });
      const complete = calls.find((call) => call.path.endsWith(':complete'));
      expect(complete).toMatchObject({
        path: `/v1/media/${media.id}:complete`,
        authorization: `Bearer ${access}`,
        body: {
          containerId: media.containerId,
          byteCount: png.byteLength,
          sha256: createHash('sha256').update(png).digest('hex'),
        },
      });
      expect(
        calls.filter((call) => call.method === 'GET' && call.path.startsWith('/v1/media/')).length,
      ).toBeGreaterThanOrEqual(3);
      await send(page).click();
      await eventually(() => calls.some((call) => call.method === 'POST' && call.path === '/v1/threads'));
      const sent = calls.find((call) => call.method === 'POST' && call.path === '/v1/threads')!;
      expect(sent.key).toBe(JSON.stringify(key));
      expect(sent).toMatchObject({ authorization: `Bearer ${access}` });
      expect(Object.keys(sent.body as object).sort()).toEqual([
        'body',
        'licence',
        'mediaIds',
        'placeId',
        'subjectId',
        'title',
        'visibility',
      ]);
      expect(sent.body).toMatchObject({
        ...publicationScope,
        title: 'A charted reading',
        licence,
        visibility: 'published',
        mediaIds: [media.id],
      });
      const draft = sent.body as CreateDraft;
      expect(documentText(draft.body)).toContain('See this chart');
      expect(draft.body.doc.content?.filter((node) => node.type === 'image')).toEqual([
        expect.objectContaining({
          attrs: expect.objectContaining({ src: media.id, alt: 'A reading chart', width: 1, height: 1 }),
        }),
      ]);
      await page.waitForURL((url) => url.pathname === `/en/threads/${media.containerId}/a-charted-reading`);
      await page.getByRole('heading', { name: 'A charted reading', exact: true }).waitFor();
      await page.getByText('See this chart', { exact: true }).waitFor();
      expect(calls).toContainEqual(
        expect.objectContaining({ method: 'GET', path: `/v1/subjects/${discussionSubjectId}/threads` }),
      );
      expect(calls).toContainEqual(
        expect.objectContaining({ method: 'GET', path: `/v1/threads/${media.containerId}/reading-page` }),
      );
      expect(threads.get(media.containerId)?.firstPost).toMatchObject({
        availability: 'available',
        mediaIds: [media.id],
      });
    } finally {
      transfer.resolve();
      await page.context().close();
    }
  },
  timeout,
);

// The reserve route forwards exactly one future-thread target and rejects every other shape before the kernel.
test(
  "the site's reservation accepts a future thread in place of a container, and nothing else",
  async () => {
    reset();
    const alice = await member();
    const sha256 = 'ab'.repeat(32);
    const posted = futureReservation(randomUUID(), sha256);
    const before = mediaPosts().length;
    const accepted = await fetch(`${alice.origin}/media`, {
      method: 'POST',
      headers: { ...alice.headers, 'content-type': 'application/json' },
      body: JSON.stringify(posted),
      redirect: 'manual',
    });
    expect(accepted.status, await accepted.clone().text()).toBe(201);
    expect(accepted.headers.get('cache-control')).toBe('private, no-store');
    expect(mediaPosts().length - before).toBe(1);
    expect(mediaPosts().at(-1)).toMatchObject({ method: 'POST', path: '/v1/media', body: posted });
    const hostile = [
      { ...posted, containerId: id(2) },
      { purpose: 'post-image', mediaType: 'image/png', byteCount: 4 },
      { ...posted, note: 'no' },
      { ...posted, newThread: { ...posted.newThread, extra: true } },
      { ...posted, newThread: { ...posted.newThread, idempotencyKey: 'not-a-uuid' } },
      { ...posted, newThread: { ...posted.newThread, placeId: randomUUID() } },
      { ...posted, newThread: { ...posted.newThread, placeId: id(1).toUpperCase() } },
      { ...posted, newThread: { ...posted.newThread, subjectId: randomUUID() } },
      { ...posted, newThread: { placeId: PAGE_GLOBAL_CONTEXT } },
      { ...posted, newThread: { idempotencyKey: randomUUID() } },
      { ...posted, newThread: null },
      { ...posted, newThread: [] },
      { ...posted, newThread: 'thread' },
      { ...posted, mediaType: 'image/svg+xml' },
      { ...posted, purpose: 'avatar' },
      { ...posted, byteCount: 1.5 },
      { ...posted, byteCount: 0 },
      { ...posted, byteCount: -1 },
      { ...posted, sha256: 'AB'.repeat(32) },
      { ...posted, uploaderId: 'alice' },
      null,
      [],
    ];
    for (const body of hostile) {
      const at = calls.length;
      const response = await fetch(`${alice.origin}/media`, {
        method: 'POST',
        headers: { ...alice.headers, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        redirect: 'manual',
      });
      expect(response.status, JSON.stringify(body)).toBe(400);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(await response.json()).toMatchObject({ code: 'invalid_request', status: 400 });
      expect(calls.length).toBe(at);
    }
  },
  timeout,
);

// The key rendered when the editor opens is the reservation's future-thread key and the creation key.
test(
  'the draft keeps one idempotency key for its uploads and its creation',
  async () => {
    reset();
    const { page, access } = await open(discussionPath);
    try {
      await readyEditor(page);
      const key = await draftKey(page).inputValue();
      expect(key).toMatch(uuid);
      await title(page).fill('Opening chart');
      await editor(page).fill('Two charts belong on the opening post');
      await chooseImage(page, 'First chart');
      await page.getByRole('img', { name: 'First chart' }).waitFor();
      await chooseImage(page, 'Second chart');
      await page.getByRole('img', { name: 'Second chart' }).waitFor();
      const reserves = mediaPosts();
      expect(reserves).toHaveLength(2);
      for (const reserve of reserves) {
        expect(reserve).toMatchObject({ authorization: `Bearer ${access}` });
        expect(reserve.body).toEqual({
          newThread: { placeId: PAGE_GLOBAL_CONTEXT, idempotencyKey: key },
          purpose: 'post-image',
          mediaType: 'image/png',
          byteCount: png.byteLength,
        });
      }
      expect(await draftKey(page).inputValue()).toBe(key);
      await send(page).click();
      await eventually(() => calls.some((call) => call.method === 'POST' && call.path === '/v1/threads'));
      const sent = calls.find((call) => call.method === 'POST' && call.path === '/v1/threads')!;
      expect(sent.key).toBe(JSON.stringify(key));
      const ids = [...reservations.values()].map((media) => media.id).sort();
      expect(ids).toHaveLength(2);
      expect([...(sent.body as { mediaIds: string[] }).mediaIds].sort()).toEqual(ids);
      expect(sent.authorization).toBe(`Bearer ${access}`);
      const threadId = futureThreads.get(key);
      expect([...reservations.values()].map((media) => media.containerId)).toEqual([threadId, threadId]);
      await page.waitForURL((url) => url.pathname === `/en/threads/${threadId}/opening-chart`);
      await page.getByRole('heading', { name: 'Opening chart', exact: true }).waitFor();
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'a reservation for a thread that already exists is retried with that thread',
  async () => {
    reset();
    const { page, access } = await open(discussionPath);
    try {
      await readyEditor(page);
      await title(page).fill('Already opened');
      await editor(page).fill('The first chart stays');
      const key = await draftKey(page).inputValue();
      await chooseImage(page, 'First chart');
      await page.getByRole('img', { name: 'First chart' }).waitFor();
      const first = [...reservations.values()].at(-1)!;
      const alreadyCreated = recordThread(first.containerId, {
        placeId: PAGE_GLOBAL_CONTEXT,
        title: 'Already opened',
        body: fromPlainText('The first chart stays', 'blocks'),
      });
      const before = mediaPosts().length;
      await Promise.all([
        page.waitForResponse((response) => response.url().endsWith('/media') && response.status() === 409),
        chooseImage(page, 'Second chart'),
      ]);
      await page.getByRole('img', { name: 'Second chart' }).waitFor();
      const added = mediaPosts().slice(before);
      expect(added).toHaveLength(2);
      expect(added[0]!.key).not.toBe(added[1]!.key);
      expect(added[0]).toMatchObject({ authorization: `Bearer ${access}` });
      expect(added[0]!.body).toEqual({
        newThread: { placeId: PAGE_GLOBAL_CONTEXT, idempotencyKey: key },
        purpose: 'post-image',
        mediaType: 'image/png',
        byteCount: png.byteLength,
      });
      expect(added[1]).toMatchObject({ authorization: `Bearer ${access}` });
      expect(added[1]!.body).toEqual({
        containerId: first.containerId,
        purpose: 'post-image',
        mediaType: 'image/png',
        byteCount: png.byteLength,
      });
      expect(await draftKey(page).inputValue()).toBe(key);
      expect(reservations.size).toBe(2);
      const second = [...reservations.values()].at(-1)!;
      expect(second.id).not.toBe(first.id);
      expect(second).toMatchObject({
        containerId: alreadyCreated.id,
        uploaderId: first.uploaderId,
        state: 'available',
      });
      expect(threads.get(alreadyCreated.id)).toEqual(alreadyCreated);
      expect(calls.filter((call) => call.method === 'POST' && call.path === '/v1/threads')).toEqual([]);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);
