import { startDevServer } from './support/dev-server.ts';
import { afterAll, expect, test } from 'bun:test';
import { join } from 'node:path';
import { exportJWK, generateKeyPair } from 'jose';
import { authRequest } from '../src/session/routes.ts';
import { prepareSession } from '../src/session/request.ts';
import { mediaRequest } from '../src/media/index.ts';
import { createKernelClient } from '@rezics/client';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createSearchApplication } from '../src/search/search-application';
import { discoveryExample } from '../src/kernel/fake/search-discovery';
import { requestLanguages } from '../src/kernel/languages';
import { createFakeKernelFetch } from '../src/kernel/fake.ts';
import { homeFeedStoryPage } from '../src/kernel/fake/home-feed-stories';
import { authoredReadingPage } from '../src/kernel/fake/thread-reading-page';
import type { FeedPage } from '../src/features/pages/home-feed-read';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import { interfaceRealmDiscussionThreads, interfaceRealmHome } from '../src/kernel/fake/realm-home-interface';
import type { ReadingPage } from '../src/threads/thread-page';
import { slug } from '@rezics/definitions/slug';
import fixtures from '../src/kernel/fixtures.json';
import { threadHref } from '../src/threads/thread-href';

const app = join(import.meta.dir, '..');
const cookieId = 'a'.repeat(43);
const keyPair = await generateKeyPair('ES256', { extractable: true });
const clientJwk = { ...(await exportJWK(keyPair.privateKey)), alg: 'ES256', kid: 'request-cost' };
const subjectId = (fixtures.subjects[0] as { id: string }).id;
const subjectSlug = slug((fixtures.subjects[0] as { labels: Record<string, string> }).labels.en!);
const fakeKernel = createFakeKernelFetch(fixtures);
const kernelCalls: string[] = [];
const kernelAuthorizations: (string | null)[] = [];
const authCalls: string[] = [];
let subjectSize = 1;
let suggestionSize = 1;
const contentId = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
let threadId = contentId(801);
let homeSize = 1;
let discussionSize = 1;
let postSize = 1;
const { realm } = interfaceRealmHome(false);
const globalDiscussions = `/v1/publication-places/${PAGE_GLOBAL_CONTEXT}/threads`;
const template = interfaceRealmDiscussionThreads[0]!;
const post = (n: number, parent = threadId) => ({
  ...template.firstPost,
  id: contentId(1000 + n),
  threadId: parent,
  authorId: contentId(2000 + n),
  revisionId: contentId(3000 + n),
  body: fromPlainText(`Opening contribution ${n}`, 'blocks'),
});
const threadTitle = 'Cost thread';
const thread = (): ReadingPage['thread'] => ({
  ...template,
  id: threadId,
  title: threadTitle,
  authorId: contentId(2000),
  firstPost: post(0),
});
const asOf = new Date(0).toISOString();

function homeFeed(size: number, limit: number): FeedPage {
  return {
    ...homeFeedStoryPage('en', false, 'empty'),
    next: size > limit ? 'next-feed-page' : null,
    feedItems: Array.from({ length: Math.min(size, limit) }, (_, i) => {
      const id = contentId(500 + i);
      const type = 'schema:Book';
      const label = { value: `Feed result ${i}`, language: 'en' };
      return {
        id: `semantic:${id}`,
        source: 'discovery',
        key: { owner: 'semantic', kind: type, route: 0, id },
        occurredAt: null,
        summary: {
          id,
          type,
          types: [type],
          label,
          creativeWork: true,
          cover: null,
          about: {
            language: 'en',
            text: 'The opening.',
            revision: { postId: contentId(600 + i), revisionId: contentId(700 + i) },
          },
        },
        destination: { kind: 'subject', id, title: label.value },
      };
    }),
  };
}

function recordKernelCall(request: Request, url: URL, includeQuery = true) {
  kernelCalls.push(`${request.method} ${url.pathname}${includeQuery ? url.search : ''}`);
  kernelAuthorizations.push(request.headers.get('authorization'));
}
/** Inflate the page read's embedded subject and its reads. The page still makes one kernel call. */
function growPageRead(body: Record<string, any>, size: number) {
  const each = Math.max(1, Math.floor(size / 4));
  const reads = body.reads as Record<string, { status?: number; body?: { subject?: Record<string, any> } }>;
  for (const read of Object.values(reads)) {
    const subject = read?.body?.subject;
    if (!subject || typeof subject !== 'object' || Array.isArray(subject)) continue;
    subject.labels = Object.fromEntries(Array.from({ length: each }, (_, i) => [`x${i}`, `Label ${i}`]));
    subject.aliases = { en: Array.from({ length: size === 1 ? 0 : each }, (_, i) => `Alias ${i}`) };
    subject.statements = Object.fromEntries(
      Array.from({ length: size === 1 ? 0 : each }, (_, i) => [
        `property-${i}`,
        [
          {
            id: `statement-${i}`,
            rank: 'normal',
            property: { id: `property-${i}`, data_type: 'string' },
            value: { type: 'value', content: `value-${i}` },
            qualifiers: [],
            references: [],
          },
        ],
      ]),
    );
    subject.related_subjects = Array.from({ length: size === 1 ? 0 : size - each * 3 }, (_, i) => ({
      id: `related-${i}`,
      labels: { en: `Related ${i}` },
    }));
  }
  for (let i = 0; i < (size === 1 ? 0 : size); i++) {
    reads[`grown-${i}`] = {
      status: 200,
      body: {
        subject: {
          id: contentId(500 + i),
          type: 'schema:Thing',
          labels: { en: `Grown ${i}` },
          descriptions: {},
          aliases: {},
          statements: {},
        },
      },
    };
  }
}

const kernel = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/auth/.well-known/openid-configuration') {
      authCalls.push(url.pathname);
      return Response.json({
        issuer: `${url.origin}/auth`,
        authorization_endpoint: `${url.origin}/auth/authorize`,
        token_endpoint: `${url.origin}/auth/token`,
        jwks_uri: `${url.origin}/auth/jwks`,
        revocation_endpoint: `${url.origin}/auth/revoke`,
        end_session_endpoint: `${url.origin}/auth/logout`,
        response_types_supported: ['code'],
        code_challenge_methods_supported: ['S256'],
        id_token_signing_alg_values_supported: ['ES256'],
        token_endpoint_auth_methods_supported: ['private_key_jwt'],
        token_endpoint_auth_signing_alg_values_supported: ['ES256'],
      });
    }
    if (url.pathname === '/auth/jwks') {
      authCalls.push(url.pathname);
      return Response.json({ keys: [] });
    }
    if (url.pathname.startsWith('/auth/')) {
      authCalls.push(url.pathname);
      return new Response(null, { status: 200 });
    }
    if (request.method === 'GET' && url.pathname === '/v1/feedItems') {
      recordKernelCall(request, url);
      return Response.json(homeFeed(homeSize, Number(url.searchParams.get('limit'))));
    }
    if (request.method === 'GET' && url.pathname === `/v1/realms/${realm.realmId}`) {
      recordKernelCall(request, url);
      return Response.json({ realm });
    }
    if (request.method === 'GET' && url.pathname === globalDiscussions) {
      recordKernelCall(request, url);
      const limit = Number(url.searchParams.get('limit'));
      return Response.json({
        placeId: PAGE_GLOBAL_CONTEXT,
        pinnedThreads: [],
        threads: Array.from({ length: Math.min(discussionSize, limit) }, (_, n) => {
          const id = contentId(4000 + n);
          const firstPost = post(n, id);
          return {
            ...template,
            id,
            firstPost,
            authorId: firstPost.authorId,
            placeId: PAGE_GLOBAL_CONTEXT,
            title: `Discussion ${n}`,
            activity: { replyStatus: 'no-replies' },
          };
        }),
        next: discussionSize > limit ? 'next-discussions' : null,
      });
    }
    if (request.method === 'GET' && url.pathname === `/v1/threads/${threadId}`) {
      recordKernelCall(request, url);
      return Response.json({ thread: thread() });
    }
    if (request.method === 'GET' && url.pathname === `/v1/threads/${threadId}/reading-page`) {
      recordKernelCall(request, url);
      const current = thread();
      const replies = Array.from({ length: Math.min(postSize - 1, 20) }, (_, n) => post(n + 1));
      const authors = [...new Set([current.firstPost, ...replies].map((item) => item.authorId))].map((id) => ({
        id,
        handle: `reader-${id.slice(-3)}`,
        displayName: null,
        avatar: null,
      }));
      const page = authoredReadingPage(current, replies, authors);
      page.replies.next = postSize - 1 > page.query.limit ? 'next-replies-page' : null;
      return Response.json(page);
    }
    if (url.pathname === '/v1/subjects:suggest' && request.method === 'GET') {
      recordKernelCall(request, url, false);
      return Response.json({
        subjects: Array.from({ length: Math.min(suggestionSize, Number(url.searchParams.get('limit'))) }, (_, i) => ({
          id: contentId(600 + i),
          type: 'schema:Book',
          labels: { en: `Result ${i}` },
          summary: null,
        })),
        as_of: asOf,
      });
    }
    if (url.pathname === `/v1/subjects/${subjectId}/collections` && request.method === 'GET') {
      recordKernelCall(request, url);
      return Response.json({ collections: [], next: null });
    }
    if (request.method === 'POST' && url.pathname === '/v1/pages:read') {
      recordKernelCall(request, url, false);
      const response = await fakeKernel(request);
      const body = (await response.json()) as Record<string, any>;
      if (response.status === 200 && body.subject === subjectId && body.reads && typeof body.reads === 'object')
        growPageRead(body, subjectSize);
      return Response.json(body, { status: response.status });
    }
    recordKernelCall(request, url);
    return fakeKernel(request);
  },
});

let server: Awaited<ReturnType<typeof startDevServer>> | undefined;
let started: Promise<string> | undefined;

function site(): Promise<string> {
  started ??= startDevServer({
    env: {
      KERNEL_ORIGIN: kernel.url.origin,
      AUTH_ISSUER: `${kernel.url.origin}/auth`,
      WEBSITE_CLIENT_ID: 'rezics-website',
      WEBSITE_CLIENT_KEY: JSON.stringify(clientJwk),
      API_RESOURCE: 'https://api.rezics.test',
      WEBSITE_SCOPES: 'media:create media:read media:complete media:delete',
    },
    warmUpPaths: [],
  }).then((running) => {
    server = running;
    return running.origin;
  });
  return started;
}

afterAll(async () => {
  kernel.stop(true);
  await server?.stop();
});

test('locale redirect and Search shell perform no page, result or Auth reads', async () => {
  const origin = await site();
  for (const [path, status] of [
    ['/', 302],
    ['/en/search?q=results', 200],
  ] as const) {
    kernelCalls.length = kernelAuthorizations.length = authCalls.length = 0;
    const response = await fetch(origin + path, { redirect: 'manual', headers: { 'accept-language': 'en' } });
    expect(response.status).toBe(status);
    // The localized shell can read platform exposure before the browser mounts Search.
    if (path === '/') expect(kernelCalls).toEqual([]);
    else {
      expect(response.headers.get('location')).toBeNull();
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(kernelCalls.length).toBeLessThanOrEqual(1);
      if (kernelCalls.length) {
        expect(kernelCalls).toEqual(['GET /v1/platform/exposure']);
        expect(kernelAuthorizations).toEqual([null]);
      }
    }
    expect(authCalls).toEqual([]);
  }
}, 300_000);
test('home page stays within its bound as s grows', async () => {
  const origin = await site();
  for (const s of [1, 8, 64]) {
    homeSize = s;
    kernelCalls.length = 0;
    authCalls.length = 0;
    for (const cookie of ['', `__Host-rezics_session=${cookieId}`]) {
      kernelCalls.length = 0;
      const response = await fetch(`${origin}/en/`, { headers: { cookie } });
      expect(response.status).toBe(200);
      expect(await response.text()).toContain(`Feed result ${Math.min(s, 20) - 1}`);
      expect(kernelCalls).toEqual(['GET /v1/feedItems?stream=home&limit=20']);
      expect(authCalls).toEqual([]);
    }
  }
}, 300_000);
test('subject page stays within its bound as s grows', async () => {
  const origin = await site();
  // No public kernel request carries the session cookie's identity.
  for (const s of [1, 8, 64]) {
    subjectSize = s;
    kernelCalls.length = 0;
    kernelAuthorizations.length = 0;
    const response = await fetch(`${origin}/en/subjects/${subjectId}/${subjectSlug}`, {
      headers: { cookie: `__Host-rezics_session=${cookieId}` },
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('Label 0');
    const definitions = kernelCalls.filter((call) => call.includes('/v1/definitions/'));
    expect(definitions.length).toBeLessThanOrEqual(3);
    const page = kernelCalls.filter((call) => !call.includes('/v1/definitions/'));
    expect(page.map(decodeURIComponent).sort()).toEqual([
      'GET /v1/definitionTypes/schema:Book/frame?locale=en',
      `GET /v1/subjects/${subjectId}`,
      'POST /v1/pages:read',
    ]);
    expect(kernelAuthorizations).toEqual(kernelCalls.map(() => null));
  }
}, 300_000);
test('Global discussions use one bounded publication window and one author batch', async () => {
  const origin = await site();
  for (const size of [1, 8, 64]) {
    discussionSize = size;
    kernelCalls.length = kernelAuthorizations.length = authCalls.length = 0;
    const response = await fetch(`${origin}/en/discussions`);
    expect(response.status).toBe(200);
    const count = Math.min(size, 20);
    expect(await response.text()).toContain(`Discussion ${count - 1}`);
    expect(kernelCalls.map((call) => call.split('?')[0])).toEqual([`GET ${globalDiscussions}`, 'GET /v1/accounts']);
    const params = (index: number) => new URLSearchParams(kernelCalls[index]!.split('?')[1]);
    expect(Object.fromEntries(params(0))).toEqual({ kind: 'discussion', sort: 'newest', limit: '20' });
    expect(params(1).get('ids')?.split(',')).toEqual(Array.from({ length: count }, (_, n) => contentId(2000 + n)));
    expect(kernelAuthorizations).toEqual([null, null]);
    expect(authCalls).toEqual([]);
  }
}, 300_000);
test('thread page stays within its bound as s grows', async () => {
  const origin = await site();
  for (const s of [1, 8, 64]) {
    postSize = s;
    threadId = contentId(801 + s);
    const path = `${origin}/en${threadHref({ id: threadId, title: threadTitle })}`;
    kernelCalls.length = kernelAuthorizations.length = authCalls.length = 0;
    const response = await fetch(path);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(`Opening contribution ${Math.min(s - 1, 20)}`);
    expect(kernelCalls).toEqual([`GET /v1/threads/${threadId}/reading-page`, `GET /v1/realms/${realm.realmId}`]);
    expect(kernelAuthorizations).toEqual([null, null]);
    expect(authCalls).toEqual([]);
  }
}, 300_000);
test('a public Search visit requests one bounded discovery window without per-hit reads', async () => {
  const book = discoveryExample.hits.find(({ key }) => key.kind === 'schema:Book')!;
  if (book.summary.kind !== 'subject') throw new Error('Missing Book in discovery recording');
  const summary = book.summary.value;
  for (const size of [1, 8, 64]) {
    const requests: Request[] = [];
    let releases = 0;
    const application = createSearchApplication({
      requestLanguages,
      readRelease: async () => {
        releases++;
        return bundledRelease;
      },
      createClient: () =>
        createKernelClient('https://kernel.test', {
          fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
            const request = new Request(input, init);
            requests.push(request.clone());
            const { limit } = (await request.json()) as { limit: number };
            return Response.json({
              ...discoveryExample,
              hits: Array.from({ length: Math.min(size, limit) }, (_, index) => {
                const id = contentId(600 + index);
                return {
                  ...book,
                  key: { ...book.key, id },
                  summary: { kind: 'subject', value: { ...summary, id } },
                };
              }),
              next: size > limit ? 'next-window' : null,
            });
          }) as typeof fetch,
        }),
    });
    const guest = { owner: '["signed-out"]' };
    const page = await application.read(
      { query: 'results', locale: 'en', facetValues: {}, deferBookFacets: true, reader: guest.owner },
      { signal: new AbortController().signal, reader: guest },
    );
    expect(requests).toHaveLength(1);
    const request = requests[0]!;
    expect(request.url).toBe('https://kernel.test/v1/subjects:search');
    expect(request.method).toBe('POST');
    expect(request.headers.get('authorization')).toBeNull();
    expect(await request.json()).toMatchObject({ representation: 'discovery-v1', limit: 10, kindPage: { limit: 8 } });
    expect(releases).toBe(1);
    if (page.discovery?.status !== 'ready') throw new Error('Expected a ready public result window');
    expect(page.discovery.page.hits).toHaveLength(Math.min(size, 10));
    expect(page.discovery.page.next).toBe(size > 10 ? 'next-window' : null);
  }
});

test('suggestions stay within their bound as s grows', async () => {
  const origin = await site();
  for (const s of [1, 8, 64]) {
    suggestionSize = s;
    kernelCalls.length = 0;
    const response = await fetch(`${origin}/api/search/suggestions?q=results`);
    expect(response.status).toBe(200);
    // One suggest read, plus at most the active digest and the release that name the types, whatever s is.
    expect(kernelCalls.filter((call) => !call.includes('/v1/definitions/'))).toEqual(['GET /v1/subjects:suggest']);
    expect(kernelCalls.filter((call) => call.includes('/v1/definitions/')).length).toBeLessThanOrEqual(2);
    expect(((await response.json()) as { subjects: unknown[] }).subjects.length).toBe(Math.min(s, 8));
  }
}, 300_000);

type Counts = {
  idFromName: number;
  get: number;
  credential: number;
  signedIn: number;
  create: number;
  takeLogin: number;
  end: number;
  kernel: number;
  r2get: number;
  r2head: number;
  r2put: number;
  r2delete: number;
  r2list: number;
  auth: number;
};
function harness(
  record: any = {
    kind: 'session',
    subject: 'person',
    csrfToken: 'csrf',
    accessToken: 'access',
    accessExpiresAt: Date.now() + 600_000,
    refreshToken: 'refresh',
    idToken: 'id-token',
    expiresAt: Date.now() + 600_000,
  },
) {
  const counts: Counts = {
    idFromName: 0,
    get: 0,
    credential: 0,
    signedIn: 0,
    create: 0,
    takeLogin: 0,
    end: 0,
    kernel: 0,
    r2get: 0,
    r2head: 0,
    r2put: 0,
    r2delete: 0,
    r2list: 0,
    auth: 0,
  };
  const stub = {
    async credential() {
      counts.credential++;
      return record?.kind === 'session'
        ? { status: 'active', accessToken: record.accessToken, subject: record.subject, csrfToken: record.csrfToken }
        : { status: 'absent' };
    },
    async signedIn() {
      counts.signedIn++;
      return record?.kind === 'session'
        ? { signedIn: true, subject: record.subject, csrfToken: record.csrfToken }
        : { signedIn: false, csrfToken: null };
    },
    async create(value: any) {
      counts.create++;
      record = value;
    },
    async takeLogin(state: string, origin: string) {
      counts.takeLogin++;
      if (record?.kind !== 'login' || record.state !== state || record.origin !== origin) return undefined;
      const v = record;
      record = undefined;
      return v;
    },
    async end() {
      counts.end++;
      const v = record?.idToken;
      record = undefined;
      return v;
    },
  };
  const SESSIONS = {
    idFromName(_id: string) {
      counts.idFromName++;
      return _id;
    },
    get(_id: string) {
      counts.get++;
      return stub;
    },
  } as any;
  const env: any = {
    SESSIONS,
    AUTH_ISSUER: `${kernel.url.origin}/auth`,
    API_RESOURCE: 'https://api.rezics.test',
    WEBSITE_SCOPES: 'media:read media:complete',
    WEBSITE_CLIENT_ID: 'rezics-website',
    WEBSITE_CLIENT_KEY: JSON.stringify(clientJwk),
    KERNEL_ORIGIN: kernel.url.origin,
  };
  const media = {
    async get(_key: string) {
      counts.r2get++;
      return {
        body: new ReadableStream({
          start(c) {
            c.enqueue(new Uint8Array([1, 2, 3]));
            c.close();
          },
        }),
        size: 3,
        httpMetadata: { contentType: 'image/png' },
      };
    },
    async head(_key: string) {
      counts.r2head++;
      return { size: 3, httpMetadata: { contentType: 'image/png' } };
    },
    async put(_key: string, body: any) {
      counts.r2put++;
      if (body instanceof ReadableStream) await new Response(body).arrayBuffer();
      return {};
    },
    async delete() {
      counts.r2delete++;
    },
    async list() {
      counts.r2list++;
      return { objects: [] };
    },
  };
  env.MEDIA = media;
  return { counts, env };
}
const snapshot = (c: Counts) => ({
  D: c.credential + c.signedIn + c.create + c.takeLogin + c.end,
  K: c.kernel,
  R: c.r2get + c.r2head + c.r2put + c.r2delete + c.r2list,
  A: c.auth,
});
const expectBinding = (c: Counts, idFromName: number, get: number) => {
  expect({ idFromName: c.idFromName, get: c.get }).toEqual({ idFromName, get });
};

test('credential resolution stays within its bound as s grows', async () => {
  for (const s of [1, 8, 64]) {
    const { counts, env } = harness();
    const request = new Request('https://site.test/media/id/original', {
      headers: { cookie: `__Host-rezics_session=${cookieId}` },
    });
    await prepareSession(request, env);
    expect(snapshot(counts)).toEqual({ D: 1, K: 0, R: 0, A: 0 });
    expectBinding(counts, 1, 1);
  }
});
test('sign-in stays within its bound as s grows', async () => {
  for (const s of [1, 8, 64]) {
    authCalls.length = 0;
    const { counts, env } = harness();
    env.WEBSITE_CLIENT_ID = `rezics-cost-${s}`;
    const res = await authRequest(new Request('https://site.test/auth/sign-in'), env);
    expect(res.status).toBe(302);
    counts.auth = authCalls.length;
    expect(snapshot(counts)).toEqual({ D: 1, K: 0, R: 0, A: 1 });
    expectBinding(counts, 1, 1);
  }
});
test('callback stays within its bound as s grows', async () => {
  for (const s of [1, 8, 64]) {
    const { counts, env } = harness({
      kind: 'login',
      origin: 'https://site.test',
      state: 'expected',
      nonce: 'nonce',
      verifier: 'verifier',
      returnTo: '/',
      expiresAt: Date.now() + 60_000,
    });
    const res = await authRequest(
      new Request('https://site.test/auth/callback?state=wrong&code=code', {
        headers: { cookie: `__Host-rezics_login=${cookieId}` },
      }),
      env,
    );
    expect(res.status).toBe(400);
    expect(snapshot(counts)).toEqual({ D: 1, K: 0, R: 0, A: 0 });
    expectBinding(counts, 1, 1);
  }
});
test('sign-out stays within its bound as s grows', async () => {
  for (const s of [1, 8, 64]) {
    authCalls.length = 0;
    const { counts, env } = harness();
    env.WEBSITE_CLIENT_ID = `rezics-signout-${s}`;
    const res = await authRequest(
      new Request('https://site.test/auth/sign-out', {
        method: 'POST',
        headers: { cookie: `__Host-rezics_session=${cookieId}` },
      }),
      env,
    );
    expect([302, 303]).toContain(res.status);
    counts.auth = authCalls.length;
    expect(snapshot(counts)).toEqual({ D: 1, K: 0, R: 0, A: 1 });
    expectBinding(counts, 1, 1);
  }
});
test('upload stays within its bound as s grows', async () => {
  // The request body sizes vary while the reserved-state rejection stays at one kernel request and no R2 calls.
  for (const s of [1, 8, 64])
    for (const size of [64 * 1024, 512 * 1024, 4 * 1024 * 1024]) {
      const { counts, env } = harness();
      const oldFetch = globalThis.fetch;
      globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        counts.kernel++;
        const url = String(input);
        if (url.endsWith('/v1/media/id'))
          return Response.json({
            media: {
              id: 'id',
              state: 'uploaded',
              byteCount: size,
              mediaType: 'application/octet-stream',
              sha256: null,
              containerId: 'c',
              uploaderId: 'u',
              key: 'key',
              reservationRequestId: 'req',
            },
          });
        return Response.json({ media: { id: 'id', state: 'uploaded' } });
      };
      try {
        const body = new ReadableStream<Uint8Array>({
          start(c) {
            for (let n = 0; n < size; n += 65536) c.enqueue(new Uint8Array(Math.min(65536, size - n)));
            c.close();
          },
        });
        const res = await mediaRequest(
          new Request('https://site.test/media/id', {
            method: 'PUT',
            headers: { 'content-type': 'application/octet-stream', 'content-length': String(size) },
            body,
            duplex: 'half',
          } as RequestInit),
          env,
        );
        expect(res.status).toBe(409);
        expect(snapshot(counts)).toEqual({ D: 0, K: 1, R: 0, A: 0 });
      } finally {
        globalThis.fetch = oldFetch;
      }
    }
});
test('download stays within its bound as s grows', async () => {
  for (const s of [1, 8, 64])
    for (const size of [64 * 1024, 512 * 1024, 4 * 1024 * 1024]) {
      const { counts, env } = harness();
      const oldFetch = globalThis.fetch;
      globalThis.fetch = async () => {
        counts.kernel++;
        return Response.json({
          allowed: true,
          key: 'key',
          sha256: 'abc',
          mediaType: 'image/png',
          byteCount: size,
          publicCache: false,
          cacheControl: 'private, no-store',
        });
      };
      try {
        const res = await mediaRequest(new Request('https://site.test/media/id/original'), env);
        expect(res.status).toBe(200);
        await res.arrayBuffer();
        expect(snapshot(counts)).toEqual({ D: 0, K: 1, R: 2, A: 0 });
      } finally {
        globalThis.fetch = oldFetch;
      }
    }
});
