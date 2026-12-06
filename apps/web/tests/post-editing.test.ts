import { afterAll, expect, test } from 'bun:test';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { exportJWK, generateKeyPair, jwtVerify, SignJWT } from 'jose';

import { chromium, type Browser, type Locator, type Page } from 'playwright';
import type { KernelClient } from '@rezics/client';
import { authoredReadingPage } from '../src/kernel/fake/thread-reading-page';
import type { ReadingPage } from '../src/threads/thread-page';
import { startDevServer } from './support/dev-server.ts';

const timeout = 300_000;
const clientId = 'rezics-website';
const session = '__Host-rezics_session';
const login = '__Host-rezics_login';
// The API's RFC 8707 resource identifier in tests; production uses https://api.rezics.com.
const resource = 'https://api.rezics.test';
const scopes = [
  'thread:create',
  'post:create',
  'post:revise',
  'post:erase',
  'media:create',
  'media:read_reservation',
  'media:read',
  'media:complete',
  'media:erase',
];

// A 1×1 PNG. The reply records this file's natural width and height.
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

// The website client's key, which only the Worker holds, and the issuer's signing key.
const clientKeys = await generateKeyPair('ES256', { extractable: true });
const clientJwk = { ...(await exportJWK(clientKeys.privateKey)), alg: 'ES256', kid: 'website-1' };
const issuerKeys = await generateKeyPair('ES256', { extractable: true });
const issuerJwk = { ...(await exportJWK(issuerKeys.publicKey)), alg: 'ES256', kid: 'issuer-1', use: 'sig' };

type Grant = {
  challenge: string;
  nonce: string;
  redirectUri: string;
  scope: string;
  sub: string;
  expiresIn: number;
  idNonce?: string;
};
type Family = { sub: string; current: string; expiresIn: number; revoked: boolean };
const codes = new Map<string, Grant>();
const families = new Map<string, Family>();
const assertions = new Set<string>();
const tokenRequests: string[] = [];
const grantResources: string[] = [];
const accessTokens: string[] = [];
const idTokens: string[] = [];
const revoked: string[] = [];
const subjects = new Map<string, string>();
let counter = 0;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

type BoardResource = ReturnType<KernelClient['audiences']>;
type ThreadResource = ReturnType<KernelClient['threads']>;
type Data<F extends (...args: never[]) => unknown> = NonNullable<
  Awaited<ReturnType<F>> extends { data: infer D } ? D : never
>;
type BoardRead = Data<BoardResource['get']>;
type ThreadRead = Data<ThreadResource['get']>;
type Threads = Data<BoardResource['threads']['get']>;
type Posts = Data<ThreadResource['posts']['get']>;
type ThreadCreated = Data<KernelClient['threads']['post']>;
type PostCreated = Data<ThreadResource['posts']['post']>;
type Problem = NonNullable<Awaited<ReturnType<ThreadResource['posts']['post']>>['error']>['value'];
type Snapshot = NonNullable<Posts['posts'][number]['body']>;
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const boardPath = (locale = 'en') => `/${locale}/audiences/${id(1)}`;
const threadPath = (locale = 'en') => `/${locale}/threads/${id(2)}`;
const licence = 'LicenseRef-rezics-terms';
let initialRevisedAt: string | null = null;
const metadata = {
  route: 0,
  visibility: 'published',
  securityRevision: '1',
  createdAt: '2026-01-01T00:00:00.000Z',
} as const;
const snapshot = (text: string): Snapshot => ({
  version: 'rezics-document-v1',
  profile: 'blocks',
  doc: {
    type: 'doc',
    content: [{ type: 'paragraph', attrs: { id: 'paragraph' }, content: text ? [{ type: 'text', text }] : [] }],
  },
});
function post(n: number, body = snapshot('Existing contribution'), threadId = id(2)): Posts['posts'][number] {
  return {
    ...metadata,
    id: id(n),
    threadId,
    boardId: id(1),
    authorId: id(90),
    parentId: null,
    revisionId: id(n + 100),
    revisedAt: initialRevisedAt,
    sha256: 'a'.repeat(64),
    licence,
    subjectIds: [],
    mediaIds: [],
    voteCitation: null,
    availability: 'available',
    body,
  };
}
function thread(n: number, title: string, body = snapshot('Opening contribution')): ThreadRead {
  return {
    thread: {
      ...metadata,
      id: id(n),
      boardId: id(1),
      authorId: id(90),
      kind: 'discussion',
      licence,
      subjectIds: [],
      title,
      availability: 'available',
      firstPost: post(n + 10, body, id(n)),
    },
  };
}
const board: BoardRead = { board: { ...metadata, id: id(1), title: 'Reading room', availability: 'available' } };
let current = thread(2, 'A shared reading');
let posts: Posts = { posts: [post(12)], next: null };
type Call = {
  method: string;
  path: string;
  body: unknown;
  key: string | null;
  authorization: string | null;
  ifMatch: string | null;
};
const calls: Call[] = [];
let revisionFailures: { status: number; code: string }[] = [];
type MediaRefusal = 'type' | 'size' | 'rate' | 'reject';
let refusal: MediaRefusal | undefined;
type Reservation = {
  id: string;
  state: 'reserved' | 'uploaded' | 'available' | 'rejected';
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

function contentId(): string {
  const bytes = randomBytes(16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Buffer.from(bytes).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function problem(status: 403 | 422 | 429 | 503 | 404): Problem {
  const code = (
    {
      403: 'forbidden',
      422: 'validation',
      429: 'rate_limited',
      503: 'dependency_unavailable',
      404: 'not_found',
    } as const
  )[status];
  return {
    type: `https://rezics.com/problems/${code}`,
    title: code,
    status,
    code,
    retryable: status === 429 || status === 503,
    effect_status: 'not_applied',
    request_id: randomUUID(),
  };
}
function mediaProblem(status: number, code: string, headers: Record<string, string> = {}) {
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
    { status, headers: { 'content-type': 'application/problem+json', ...headers } },
  );
}
function reset() {
  calls.length = 0;
  refusal = undefined;
  reservations.clear();
  revisionFailures = [];
  initialRevisedAt = null;
  current = thread(2, 'A shared reading', snapshot('Existing contribution'));
  posts = { posts: [post(12, snapshot('Existing contribution'))], next: null };
}

function actor(request: Request): string | undefined {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return undefined;
  return subjects.get(authorization.slice('Bearer '.length));
}

function readingPage(request: Request): ReadingPage {
  const opening = current.thread.firstPost;
  const replies = posts.posts.filter((entry) => entry.id !== opening.id) as ReadingPage['replies']['items'];
  const authors = [
    ...new Set(
      [opening, ...replies].flatMap((entry) =>
        entry.availability === 'available' && 'authorId' in entry ? [entry.authorId] : [],
      ),
    ),
  ].map((authorId) => ({ id: authorId, displayName: null, handle: null, avatar: null }));
  const page = authoredReadingPage(current.thread as ReadingPage['thread'], replies, authors);
  const viewerId = actor(request);
  if (viewerId) {
    page.viewer = { kind: 'account', id: viewerId };
    page.watch = { state: 'unavailable', retryable: true };
    page.currentness.watch = 'unavailable';
  }
  page.query.cursor = new URL(request.url).searchParams.get('cursor');
  return page;
}

// OpenID provider copied from posting.test.ts; tokens grant posting and media scopes.
// The media routes follow the content media API exercised by media.test.ts and media-reserve.test.ts.
const fake = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    const issuer = `${url.origin}/auth`;
    const tokenEndpoint = `${issuer}/token`;
    const client = async (form: URLSearchParams) => {
      if (form.get('client_assertion_type') !== 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer') return false;
      try {
        // Auth's contract: the registered kid, iss = sub = the client, aud exactly the issuer, at most 120 seconds.
        const { payload, protectedHeader } = await jwtVerify(form.get('client_assertion') ?? '', clientKeys.publicKey, {
          issuer: clientId,
          subject: clientId,
          audience: issuer,
          algorithms: ['ES256'],
          maxTokenAge: '120s',
        });
        if (
          protectedHeader.kid !== clientJwk.kid ||
          payload.aud !== issuer ||
          !payload.jti ||
          assertions.has(payload.jti) ||
          !payload.exp ||
          !payload.iat ||
          payload.exp - payload.iat > 120
        )
          return false;
        assertions.add(payload.jti);
        return true;
      } catch {
        return false;
      }
    };
    const issue = async (family: Family, nonce?: string) => {
      counter += 1;
      const access = `access-${counter}`,
        refresh = `refresh-${counter}`;
      family.current = refresh;
      families.set(refresh, family);
      accessTokens.push(access);
      subjects.set(access, family.sub);
      const body: Record<string, unknown> = {
        access_token: access,
        token_type: 'Bearer',
        expires_in: family.expiresIn,
        refresh_token: refresh,
        scope: ['openid', 'offline_access', ...scopes].join(' '),
      };
      if (nonce !== undefined) {
        body.id_token = await new SignJWT({ nonce })
          .setProtectedHeader({ alg: 'ES256', kid: 'issuer-1' })
          .setIssuer(issuer)
          .setSubject(family.sub)
          .setAudience(clientId)
          .setIssuedAt()
          .setExpirationTime('5m')
          .sign(issuerKeys.privateKey);
        idTokens.push(body.id_token as string);
      }
      return json(body);
    };

    if (url.pathname === '/auth/.well-known/openid-configuration')
      return json({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: tokenEndpoint,
        jwks_uri: `${issuer}/jwks`,
        revocation_endpoint: `${issuer}/revoke`,
        end_session_endpoint: `${issuer}/end-session`,
        response_types_supported: ['code'],
        code_challenge_methods_supported: ['S256'],
        id_token_signing_alg_values_supported: ['ES256'],
        token_endpoint_auth_methods_supported: ['private_key_jwt'],
        token_endpoint_auth_signing_alg_values_supported: ['ES256'],
      });
    if (url.pathname === '/auth/jwks') return json({ keys: [issuerJwk] });
    if (url.pathname === '/auth/token' && request.method === 'POST') {
      const form = new URLSearchParams(await request.text());
      tokenRequests.push(form.get('grant_type') ?? '');
      grantResources.push(`${form.get('grant_type')} ${form.getAll('resource').join(' ')}`);
      if (!(await client(form))) return json({ error: 'invalid_client' }, 401);
      if (form.get('grant_type') === 'authorization_code') {
        const grant = codes.get(form.get('code') ?? '');
        codes.delete(form.get('code') ?? '');
        const verifier = form.get('code_verifier') ?? '';
        if (
          !grant ||
          form.get('redirect_uri') !== grant.redirectUri ||
          createHash('sha256').update(verifier).digest('base64url') !== grant.challenge
        )
          return json({ error: 'invalid_grant' }, 400);
        return issue(
          { sub: grant.sub, current: '', expiresIn: grant.expiresIn, revoked: false },
          grant.idNonce ?? grant.nonce,
        );
      }
      if (form.get('grant_type') === 'refresh_token') {
        const family = families.get(form.get('refresh_token') ?? '');
        // Reusing a rotated refresh token revokes its whole family.
        if (!family || family.revoked || family.current !== form.get('refresh_token')) {
          if (family) family.revoked = true;
          return json({ error: 'invalid_grant' }, 400);
        }
        return issue(family);
      }
      return json({ error: 'unsupported_grant_type' }, 400);
    }
    if (url.pathname === '/auth/revoke' && request.method === 'POST') {
      const form = new URLSearchParams(await request.text());
      if (!(await client(form))) return json({ error: 'invalid_client' }, 401);
      revoked.push(form.get('token') ?? '');
      const family = families.get(form.get('token') ?? '');
      if (family) family.revoked = true;
      return new Response(null, { status: 200 });
    }
    if (!url.pathname.startsWith('/v1/')) return new Response(null, { status: 404 });
    const body = request.method === 'POST' ? await request.json() : null;
    calls.push({
      method: request.method,
      path: url.pathname,
      body,
      key: request.headers.get('idempotency-key'),
      authorization: request.headers.get('authorization'),
      ifMatch: request.headers.get('if-match'),
    });
    const postPath = `/v1/posts/${id(12)}`;
    if (url.pathname === postPath && request.method === 'GET') {
      const selected = posts.posts.find((entry) => entry.id === id(12)) ?? current.thread.firstPost;
      return Response.json({ post: selected }, { headers: { etag: `"${selected.revisionId}"` } });
    }
    if (url.pathname === `${postPath}/revisions` && request.method === 'POST') {
      const failure = revisionFailures.shift();
      if (failure) {
        if (failure.status === 412) {
          const stale = posts.posts.find((entry) => entry.id === id(12)) ?? current.thread.firstPost;
          const changed = { ...stale, body: snapshot('Current version on the server'), revisionId: id(333) };
          posts = { ...posts, posts: posts.posts.map((entry) => (entry.id === id(12) ? changed : entry)) };
          current = { thread: { ...current.thread, title: 'Current title on the server', firstPost: changed } };
        }
        const responseBody = {
          type: `https://rezics.com/problems/${failure.code}`,
          title: failure.code,
          status: failure.status,
          code: failure.code,
          retryable: false,
          effect_status: 'not_applied',
          request_id: randomUUID(),
        };
        return Response.json(responseBody, {
          status: failure.status,
          headers: { 'content-type': 'application/problem+json' },
        });
      }
      const draft = body as { body: Snapshot; title?: string; mediaIds?: string[]; licence?: string };
      const updated = {
        ...(posts.posts.find((entry) => entry.id === id(12)) ?? current.thread.firstPost),
        body: draft.body,
        mediaIds: draft.mediaIds ?? [],
        licence: draft.licence ?? licence,
        revisionId: draft.title === undefined ? id(900) : id(901),
        revisedAt: '2026-05-06T12:34:56.000Z',
      };
      posts = { ...posts, posts: posts.posts.map((entry) => (entry.id === id(12) ? updated : entry)) };
      current = {
        thread: { ...current.thread, title: draft.title ?? current.thread.title, firstPost: updated },
      };
      return Response.json({ post: updated });
    }
    if (url.pathname === postPath && request.method === 'DELETE') {
      const selected = posts.posts.find((entry) => entry.id === id(12)) ?? current.thread.firstPost;
      const erased = { ...selected, body: null, sha256: null, availability: 'erased' as const, removed: true as const };
      posts = { ...posts, posts: posts.posts.map((entry) => (entry.id === id(12) ? erased : entry)) };
      current = { thread: { ...current.thread, firstPost: erased } };
      return new Response(null, { status: 204 });
    }
    const mediaMatch = /^\/v1\/media(?:\/([^/:]+)(?::(complete))?)?$/.exec(url.pathname);
    if (mediaMatch) {
      const sub = subjects.get(request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '');
      if (!sub) return mediaProblem(401, 'authentication_required');
      if (!mediaMatch[1] && request.method === 'POST') {
        if (!request.headers.get('idempotency-key')) return mediaProblem(400, 'invalid_request');
        if (refusal === 'type') return mediaProblem(415, 'invalid_request');
        if (refusal === 'size') return mediaProblem(413, 'invalid_request');
        if (refusal === 'rate') return mediaProblem(429, 'rate_limited', { 'retry-after': '7' });
        const input = body as { containerId?: string; mediaType?: string; byteCount?: number; sha256?: string };
        const mediaId = contentId();
        const media: Reservation = {
          id: mediaId,
          state: 'reserved',
          byteCount: input.byteCount ?? 0,
          mediaType: input.mediaType ?? 'application/octet-stream',
          sha256: input.sha256 ?? null,
          containerId: input.containerId ?? '',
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
          if (refusal === 'reject') entry.state = 'rejected';
          else if (entry.polls >= 2) entry.state = 'available';
        }
        return Response.json({ media: entry });
      }
      return mediaProblem(404, 'not_found');
    }
    if (request.method === 'GET') {
      if (url.pathname === `/v1/audiences/${id(1)}`) return json(board);
      if (url.pathname === `/v1/audiences/${id(1)}/threads`) {
        const page: Threads = { threads: [current.thread], next: null };
        return json(page);
      }
      if (url.pathname === `/v1/threads/${current.thread.id}`) return json(current);
      if (url.pathname === `/v1/threads/${current.thread.id}/reading-page`) return json(readingPage(request));
      if (url.pathname === `/v1/threads/${current.thread.id}/posts`) return json(posts);
      if (/\/v1\/(?:posts|threads)\/[^/]+\/reaction$/.test(url.pathname)) return json({ kind: null });
    }
    if (
      request.method === 'POST' &&
      (url.pathname === '/v1/threads' || url.pathname === `/v1/threads/${id(2)}/posts`)
    ) {
      if (url.pathname === '/v1/threads') {
        const draft = body as Parameters<KernelClient['threads']['post']>[0];
        current = thread(3, draft.title, draft.body);
        posts = { posts: [current.thread.firstPost], next: null };
        const result: ThreadCreated = { thread: current.thread };
        return Response.json(result, { status: 201, headers: { Location: `/v1/threads/${id(3)}` } });
      }
      const draft = body as Parameters<ThreadResource['posts']['post']>[0];
      const result: PostCreated = { post: post(20 + posts.posts.length, draft.body) };
      posts.posts.push(result.post);
      return json(result, 201);
    }
    return Response.json(problem(404), { status: 404, headers: { 'content-type': 'application/problem+json' } });
  },
});

let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let started: Promise<string> | undefined;

function site(): Promise<string> {
  started ??= (async () => {
    server = await startDevServer({
      env: {
        KERNEL_ORIGIN: fake.url.origin,
        AUTH_ISSUER: `${fake.url.origin}/auth`,
        WEBSITE_CLIENT_ID: clientId,
        WEBSITE_CLIENT_KEY: JSON.stringify(clientJwk),
        API_RESOURCE: resource,
        WEBSITE_SCOPES: scopes.join(' '),
        NODE_OPTIONS: '--max-old-space-size=4096',
      },
      // Fetch the thread route only to learn Vite is up. Playwright-hydrating Home compiles its
      // client graph until the default 2 GiB heap dies, so the authoring journey never starts.
      firstPath: threadPath(),
      warmUpPaths: [],
    });
    return server.origin;
  })();
  return started;
}

const cookieValue = (response: Response, name: string) =>
  response.headers
    .getSetCookie()
    .find((line) => line.startsWith(`${name}=`))
    ?.split(';')[0]!
    .slice(name.length + 1);
// Starts a sign-in, answers it as Auth would after the person signs in there, and returns the callback.
async function signIn(returnTo = '/ja', subject = id(90)) {
  const origin = await site();
  const start = await fetch(`${origin}/auth/sign-in?return_to=${encodeURIComponent(returnTo)}`, { redirect: 'manual' });
  const location = new URL(start.headers.get('location')!);
  const params = location.searchParams;
  const code = `code-${randomUUID()}`;
  codes.set(code, {
    challenge: params.get('code_challenge')!,
    nonce: params.get('nonce')!,
    redirectUri: params.get('redirect_uri')!,
    scope: params.get('scope')!,
    sub: subject,
    expiresIn: 3600,
  });
  const loginCookie = cookieValue(start, login);
  const answer = await fetch(`${params.get('redirect_uri')}?code=${code}&state=${params.get('state')}`, {
    redirect: 'manual',
    headers: loginCookie ? { cookie: `${login}=${loginCookie}` } : {},
  });
  return { origin, answer, session: cookieValue(answer, session) };
}

let browser: Browser | undefined;
// Browser context and hydration steps copied from the existing browser tests.
async function open(
  path: string,
  coarse = false,
  subject = id(90),
): Promise<{ page: Page; access: string | undefined }> {
  const auth = await signIn(path, subject);
  expect([302, 303], 'OpenID callback setup').toContain(auth.answer.status);
  expect(auth.session, 'signed-in session setup').toBeTruthy();
  const origin = await site();
  browser ??= await chromium.launch();
  const context = await browser.newContext({
    viewport: coarse ? { width: 390, height: 844 } : { width: 1280, height: 860 },
    reducedMotion: 'reduce',
    hasTouch: coarse,
    isMobile: coarse,
    javaScriptEnabled: true,
  });
  if (coarse)
    await context.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query: string) => {
        if (query.includes('pointer: coarse')) {
          return {
            matches: true,
            media: query,
            onchange: null,
            addListener: () => undefined,
            removeListener: () => undefined,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
            dispatchEvent: () => true,
          } as MediaQueryList;
        }
        return original(query);
      };
    });
  await context.addCookies([
    {
      name: session,
      value: auth.session!,
      domain: '127.0.0.1',
      path: '/',
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
    },
  ]);
  const page = await context.newPage();
  const failures: string[] = [];
  const recordFailure = (message: string) => {
    // Preserve the first client failure even if the host subsequently reaches its memory limit.
    if (failures.length === 20) return;
    const bounded = message.slice(0, 2_000);
    failures.push(bounded);
    console.error(`[post-editing browser] ${bounded}`);
  };
  page.on('pageerror', (error) => recordFailure(error.stack ?? error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') recordFailure(message.text());
  });
  page.on('requestfailed', (request) => {
    const address = new URL(request.url());
    recordFailure(`${request.method()} ${address.origin}${address.pathname}: ${request.failure()?.errorText}`);
  });
  try {
    await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await hydrated(page);
    await replyRegion(page).waitFor({ timeout: 120_000 });
    return { page, access: accessTokens.at(-1) };
  } catch (error) {
    try {
      throw new Error(
        `Post-editing page did not hydrate.\nClient failures:\n${failures.join('\n')}\nServer:\n${server?.diagnostics()}`,
        { cause: error },
      );
    } finally {
      // The caller only receives a context after hydration, so it cannot clean up this failed open.
      await context.close();
    }
  }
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
const send = (page: Page) => page.locator('main').getByRole('button', { name: /send|publish|post|送信|投稿/i });
async function readyEditor(page: Page) {
  await editor(page).waitFor({ state: 'visible', timeout: 30_000 });
}
async function eventually(check: () => boolean) {
  const deadline = Date.now() + 20_000;
  while (!check() && Date.now() < deadline) await Bun.sleep(50);
  expect(check()).toBe(true);
}

const postSlot = (page: Page, index = 0) => page.locator('main ol[id^="thread-"] > li').nth(index);
const inlineEditor = (slot: ReturnType<typeof postSlot>) => slot.locator('.ProseMirror[contenteditable="true"]');
const saveEdit = (slot: ReturnType<typeof postSlot>) => slot.getByRole('button', { name: 'Save changes', exact: true });
const moreActions = (slot: ReturnType<typeof postSlot>) => slot.getByRole('button', { name: 'More actions' });
const replyRegion = (page: Page) => page.getByRole('region', { name: 'Reply', exact: true });
const readingBody = (slot: Locator, text: string) =>
  slot.locator('[data-slot="post-reading-body"]').getByText(text, { exact: true });

async function readAcknowledgedEdit(slot: Locator, rendered: Locator) {
  const complete = slot.getByRole('button', { name: 'Complete and return', exact: true });
  await rendered.or(complete).first().waitFor();
  if (!(await rendered.isVisible())) {
    await complete.click();
    const discard = slot.page().getByRole('alertdialog').getByRole('button', { name: 'Discard edit', exact: true });
    await rendered.or(discard).first().waitFor();
    if (await discard.isVisible()) await discard.click();
  }
  await rendered.waitFor();
}
async function openOverflow(slot: ReturnType<typeof postSlot>) {
  const trigger = moreActions(slot);
  await trigger.evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'nearest' }));
  await trigger.click({ timeout: 120_000 });
}
async function dismissOverflow(page: Page) {
  const menu = page.getByRole('menu');
  if ((await menu.count()) === 0) return;
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden', timeout: 10_000 });
}

test(
  'an author edits their post and retitles their discussion from its more-actions menu',
  async () => {
    reset();
    posts = {
      posts: [post(12, snapshot('Existing contribution')), { ...post(13, snapshot('A reply')), parentId: id(12) }],
      next: null,
    };
    const boardReturn = `${boardPath()}?query=reading#board-thread-${id(2)}--ordinary-0`;
    const oldPath = `${threadPath()}/a-shared-reading?boardReturn=${encodeURIComponent(boardReturn)}`;
    const { page, access } = await open(oldPath);
    try {
      const slot = postSlot(page);
      await openOverflow(slot);
      await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
      const title = 'Reading together';
      const titleInput = slot.getByRole('textbox', { name: 'Title', exact: true });
      expect(await titleInput.inputValue()).toBe('A shared reading');
      await titleInput.fill('   ');
      expect(await saveEdit(slot).isDisabled()).toBe(true);
      await titleInput.fill(title);
      await saveEdit(slot).click();
      const renamedPath = `${threadPath()}/reading-together`;
      await readAcknowledgedEdit(slot, page.getByRole('heading', { name: title, exact: true }));
      await page.waitForURL(
        (url) => url.pathname === renamedPath && url.searchParams.get('boardReturn') === boardReturn,
      );
      await readingBody(slot, 'Existing contribution').waitFor();
      const revisions = () =>
        calls.filter((call) => call.method === 'POST' && call.path === `/v1/posts/${id(12)}/revisions`);
      expect(revisions()[0]).toMatchObject({ ifMatch: `"${id(112)}"`, body: { title } });

      await openOverflow(slot);
      await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
      await inlineEditor(slot).waitFor({ state: 'visible' });
      expect(await inlineEditor(slot).innerText()).toContain('Existing contribution');
      await inlineEditor(slot).fill('A revised contribution');
      await saveEdit(slot).click();
      await readAcknowledgedEdit(slot, readingBody(slot, 'A revised contribution'));
      const revision = revisions()[1]!;
      expect(revision).toMatchObject({
        authorization: `Bearer ${access}`,
        ifMatch: `"${id(901)}"`,
        body: { licence, mediaIds: [] },
      });
      expect(JSON.parse(revision.key!)).toMatch(/^[0-9a-f-]{36}$/i);
      expect(JSON.stringify(revision.body)).toContain('A revised contribution');
      expect(revision.body).not.toHaveProperty('title');

      await page.goto(new URL(oldPath, page.url()).href, { waitUntil: 'domcontentloaded' });
      await page.waitForURL(
        (url) => url.pathname === renamedPath && url.searchParams.get('boardReturn') === boardReturn,
      );
      await page.getByRole('heading', { name: title, exact: true }).waitFor();
      await replyRegion(page).waitFor({ timeout: 120_000 });
      const reply = postSlot(page, 1);
      await openOverflow(reply);
      await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
      await inlineEditor(reply).waitFor({ state: 'visible' });
      expect(await reply.getByRole('textbox', { name: 'Title', exact: true }).count()).toBe(0);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

// Another member may copy the link, but does not see owner operations.
test(
  'another member can copy an exact reply link without owner actions',
  async () => {
    reset();
    posts = {
      posts: [post(12, snapshot('Existing contribution')), { ...post(13, snapshot('A reply')), parentId: id(12) }],
      next: null,
    };
    const { page } = await open(threadPath(), false, id(91));
    try {
      for (const slot of [postSlot(page), postSlot(page, 1)]) {
        await openOverflow(slot);
        const menu = page.getByRole('menu');
        await menu.getByRole('menuitem', { name: 'Copy link' }).waitFor();
        expect(await menu.getByRole('menuitem', { name: 'Edit', exact: true }).count()).toBe(0);
        expect(await menu.getByRole('menuitem', { name: 'Delete', exact: true }).count()).toBe(0);
        await dismissOverflow(page);
      }
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: () => Promise.reject(new Error('Clipboard unavailable')) },
        });
      });
      const reply = postSlot(page, 1);
      await openOverflow(reply);
      await page.getByRole('menu').getByRole('menuitem', { name: 'Copy link', exact: true }).click();
      const recovery = reply.getByRole('textbox', { name: 'Content link', exact: true });
      await recovery.waitFor();
      expect(await recovery.inputValue()).toBe(
        new URL(`${threadPath()}/a-shared-reading?post=${id(13)}#post-${id(13)}`, page.url()).href,
      );
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

// Refusals preserve the draft, distinguish a closed platform, and let the author load a stale head by choice.
test(
  'a refused or stale edit keeps the draft and says why',
  async () => {
    reset();
    revisionFailures = [
      { status: 403, code: 'forbidden' },
      { status: 403, code: 'platform_closed' },
      { status: 412, code: 'precondition_failed' },
    ];
    const { page } = await open(threadPath());
    try {
      const slot = postSlot(page);
      await openOverflow(slot);
      await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
      const draft = 'A draft that must remain';
      const titleInput = slot.getByRole('textbox', { name: 'Title', exact: true });
      await titleInput.fill('A title that must remain');
      await inlineEditor(slot).fill(draft);

      await saveEdit(slot).click();
      await page.getByRole('alert').filter({ hasText: 'You do not have permission' }).waitFor();
      expect(await inlineEditor(slot).innerText()).toContain(draft);
      await saveEdit(slot).click();
      await page.getByRole('alert').filter({ hasText: 'not open yet' }).waitFor();
      expect(await inlineEditor(slot).innerText()).toContain(draft);
      await saveEdit(slot).click();
      await page.getByRole('alert').filter({ hasText: 'changed elsewhere' }).waitFor();
      expect(await inlineEditor(slot).innerText()).toContain(draft);
      expect(await titleInput.inputValue()).toBe('A title that must remain');
      await slot.getByRole('button', { name: 'Review current version', exact: true }).waitFor();
      expect(new Set(calls.filter((call) => call.path.endsWith('/revisions')).map((call) => call.key)).size).toBe(1);

      await slot.getByRole('button', { name: 'Review current version', exact: true }).click();
      const recovery = page.getByRole('alertdialog');
      await recovery
        .locator('p[data-block-id="paragraph"]')
        .filter({ hasText: 'Current version on the server' })
        .waitFor();
      expect(await inlineEditor(slot).innerText()).toContain(draft);
      await recovery.getByRole('button', { name: 'Keep editing', exact: true }).click();
      await inlineEditor(slot).waitFor({ state: 'visible' });
      expect(await inlineEditor(slot).innerText()).toContain(draft);
      await slot.getByRole('button', { name: 'Review current version', exact: true }).click();
      await recovery.getByRole('button', { name: 'Replace draft with current', exact: true }).click();
      expect(await inlineEditor(slot).innerText()).toContain('Current version on the server');
      expect(await titleInput.inputValue()).toBe('Current title on the server');
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

// Cancel and Escape both restore the rendered body and return focus to the menu trigger.
test(
  'cancelling an edit restores the post unchanged',
  async () => {
    reset();
    const { page } = await open(threadPath());
    try {
      const slot = postSlot(page);
      const trigger = moreActions(slot);
      await openOverflow(slot);
      await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
      await inlineEditor(slot).fill('Discard this edit');
      await slot.getByRole('button', { name: 'Cancel edit', exact: true }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Discard edit', exact: true }).click();
      await slot.getByText('Existing contribution', { exact: true }).waitFor();
      expect(await trigger.evaluate((element) => document.activeElement === element)).toBe(true);

      await trigger.click();
      await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
      await inlineEditor(slot).fill('Discard this too');
      await inlineEditor(slot).press('Escape');
      await page.getByRole('alertdialog').getByRole('button', { name: 'Discard edit', exact: true }).click();
      await slot.getByText('Existing contribution', { exact: true }).waitFor();
      expect(await trigger.evaluate((element) => document.activeElement === element)).toBe(true);
      expect(calls.filter((call) => call.path.endsWith('/revisions'))).toHaveLength(0);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

// Deletion confirms, keeps the removed slot, and renders the kernel's removed view after a reload.
test(
  'an author deletes their post after confirming, and its slot stays as removed',
  async () => {
    reset();
    posts = {
      posts: [post(12, snapshot('Existing contribution')), { ...post(13, snapshot('A reply')), parentId: id(12) }],
      next: null,
    };
    const { page } = await open(threadPath());
    try {
      const slot = postSlot(page);
      await openOverflow(slot);
      await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
      const confirmation = page.getByRole('alertdialog');
      await confirmation.getByRole('button', { name: 'Cancel' }).waitFor();
      await confirmation.getByRole('button', { name: 'Delete content' }).click();
      await slot.getByText('Removed by its author', { exact: true }).waitFor();
      expect(await slot.getByText('Existing contribution', { exact: true }).count()).toBe(0);
      expect(await slot.getByRole('button', { name: 'More actions' }).count()).toBe(0);
      expect(await postSlot(page, 1).getByText('A reply', { exact: true }).count()).toBe(1);
      const deletion = calls.find((call) => call.method === 'DELETE' && call.path === `/v1/posts/${id(12)}`)!;
      expect(JSON.parse(deletion.key!)).toMatch(/^[0-9a-f-]{36}$/i);

      await page.reload({ waitUntil: 'domcontentloaded', timeout: 120_000 });
      await hydrated(page);
      await postSlot(page).getByText('Removed by its author', { exact: true }).waitFor();
      expect(await postSlot(page).getByRole('button', { name: 'More actions' }).count()).toBe(0);
      expect(await postSlot(page, 1).getByText('A reply', { exact: true }).count()).toBe(1);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

// The edited marker uses a full date and time in the time element's title.
test(
  'a revised post shows when it was edited',
  async () => {
    reset();
    initialRevisedAt = '2026-04-03T14:25:00.000Z';
    current = thread(2, 'A shared reading', snapshot('Existing contribution'));
    posts = { posts: [post(12, snapshot('Existing contribution'))], next: null };
    const { page } = await open(threadPath());
    try {
      const slot = postSlot(page);
      const edited = slot.locator('time').filter({ hasText: 'Edited' });
      await edited.waitFor();
      expect(await edited.getAttribute('title')).toContain('2026');
      expect(await edited.getAttribute('title')).toMatch(/\d{1,2}:\d{2}/);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);
