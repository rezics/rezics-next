import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import {
  requestRealmMembership,
  COVER_ROW_LIMIT,
  loadMyRealms,
  loadRealmPage,
  locateRealm,
} from '../src/community/realm-page-model';
import type { SessionEnv } from '../src/session/client';
import type { SessionStore } from '../src/session/store';

const scales = [1, 10, 100];
const sessionId = 'a'.repeat(43);
const csrfToken = 'A'.repeat(22);
const stamp = '2026-10-26T12:00:00.000Z';
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const realm = id(2);

type Counts = { D: number; K: number };

/** A kernel whose Realm has `size` boards, publications and memberships; every page honours its `limit`. */
function setup(size: number, signedIn: boolean, address: string | null = 'atlas') {
  const counts: Counts = { D: 0, K: 0 };
  const paths: string[] = [];
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (input, init) => {
      counts.K += 1;
      const request = new Request(input, init);
      const url = new URL(request.url);
      paths.push(`${request.method} ${url.pathname}`);
      // A session cookie does not authorize public HTML; only personal reads and commands use its bearer.
      const personal =
        url.pathname === '/v1/me/realms' || /\/(?:members\/me|participation|membership)$/.test(url.pathname);
      expect(request.headers.get('authorization')).toBe(personal && signedIn ? 'Bearer page-token' : null);
      const limit = Number(url.searchParams.get('limit') ?? 20);
      const page = (length: number, item: (index: number) => unknown) =>
        Response.json({
          items: Array.from({ length: Math.min(length, limit) }, (_, index) => item(index)),
          next: null,
        });
      const source = {
        realmId: realm,
        address,
        state: 'active',
        visibility: 'public',
        contextId: id(5),
        headRevisionId: id(6),
        createdAt: stamp,
        creator: id(4),
        predecessor: null,
        title: 'Atlas',
        summary: 'Maps',
        revisionCreatedAt: stamp,
        author: id(4),
        ownershipState: 'owned',
        orphanedAt: null,
        claimEligibleAt: null,
        governanceReadOnly: false,
        votes: {},
        presentation: { avatarMediaId: null, bannerMediaId: null, rules: null },
      };
      if (url.pathname.startsWith('/v1/realmAddresses/')) return Response.json({ realmId: realm });
      if (url.pathname === `/v1/realms/${realm}`) return Response.json({ realm: source });
      if (url.pathname === `/v1/realms/${realm}/home`)
        return Response.json({
          realm: source,
          presentation: {
            realmId: realm,
            contextId: source.contextId,
            name: source.title,
            description: source.summary,
            avatar: { state: 'none', value: null },
            banner: { state: 'none', value: null },
            rules: { state: 'none', value: null },
            members: { state: 'unknown', count: null, version: null },
          },
          discussions: { state: 'unavailable' },
          publications: {
            items: Array.from({ length: Math.min(size, COVER_ROW_LIMIT) }, (_, index) => {
              const subjectId = id(2000 + index);
              return {
                publication: {
                  realmId: realm,
                  subjectId,
                  publicationId: id(3000 + index),
                  verdict: 'adopt',
                  subjectRevisionId: null,
                },
                summary: { id: subjectId, type: 'schema:Book', types: ['schema:Book'], label: null, cover: null },
              };
            }),
            next: null,
          },
          viewer: { state: 'anonymous' },
          actions: { state: 'sign-in' },
        });
      if (url.pathname === `/v1/realms/${realm}/members/me`) return Response.json({ state: 'member', since: stamp });
      if (url.pathname === `/v1/realms/${realm}/participation`) return new Response(null, { status: 204 });
      if (url.pathname === '/v1/me/realms')
        return page(size, (index) => {
          const realmId = id(4000 + index);
          const unavailable = { state: 'unavailable' };
          return {
            realmId,
            name: `Realm ${index}`,
            role: 'member',
            current: {
              destination: { kind: 'realm', realmId },
              viewer: { readability: 'allowed', membership: { state: 'member' } },
              actions: { state: 'current', enter: unavailable, manage: unavailable, leave: unavailable },
            },
          };
        });
      if (url.pathname === `/v1/realms/${realm}/membership`) return Response.json({ workflowId: 'w' }, { status: 202 });
      throw new Error(`unexpected kernel request ${request.method} ${url.pathname}`);
    }) as typeof fetch,
  });
  const session = {
    async credential() {
      counts.D += 1;
      return { status: 'active', subject: 'alice', accessToken: 'page-token', csrfToken };
    },
    async signedIn() {
      counts.D += 1;
      return { signedIn: true, subject: 'alice', csrfToken };
    },
  };
  const env = {
    SITE_ORIGINS: 'https://site.example.test',
    AUTH_ISSUER: 'https://auth.example.test',
    API_RESOURCE: 'https://api.rezics.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'rezics-web-cost',
    WEBSITE_CLIENT_KEY: 'unused-by-this-read',
    SESSIONS: {
      idFromName: (name: string) => name,
      get: () => session,
    } as unknown as DurableObjectNamespace<SessionStore>,
  } as Partial<SessionEnv>;
  const request = (path: string, method = 'GET') =>
    new Request(`https://site.example.test/en/${path}`, {
      method,
      headers: {
        ...(signedIn ? { cookie: `__Host-rezics_session=${sessionId}` } : {}),
        ...(method === 'GET' ? {} : { origin: 'https://site.example.test', 'x-csrf-token': csrfToken }),
      },
    });
  return { client, env, request, counts, paths };
}

test('the Realm page reads its fixed set once, however many boards, publications and memberships there are', async () => {
  for (const signedIn of [false, true])
    for (const size of scales) {
      const { client, env, request, counts, paths } = setup(size, signedIn);
      const page = await loadRealmPage(
        client,
        request('realms/by-address/atlas'),
        env,
        { address: 'atlas' },
        'anonymous',
      );
      expect(page.realm.published).toHaveLength(Math.min(size, COVER_ROW_LIMIT));
      expect(counts).toEqual({ D: 0, K: 2 });
      expect(paths).toEqual(['GET /v1/realmAddresses/atlas', `GET /v1/realms/${realm}/home`]);
    }
});

test('the Realm page without an address is read from the same fixed set', async () => {
  for (const size of scales) {
    const { client, env, request, counts } = setup(size, true, null);
    const located = await locateRealm(client, request(`realms/${realm}`), env, { realmId: realm }, 'anonymous');
    expect(located.kind).toBe('page');
    expect(counts).toEqual({ D: 0, K: 2 });
  }
});

test('a Realm link with an address costs two reads', async () => {
  for (const size of scales) {
    const { client, env, request, counts } = setup(size, true);
    expect(await locateRealm(client, request(`realms/${realm}`), env, { realmId: realm }, 'anonymous')).toEqual({
      kind: 'redirect',
      address: 'atlas',
    });
    expect(counts).toEqual({ D: 0, K: 2 });
  }
});

test('my Realms is one page read, however many Realms the person has joined', async () => {
  for (const size of scales) {
    const { client, env, request, counts, paths } = setup(size, true);
    const page = await loadMyRealms(client, request('realms'), env, {});
    expect(page.realms).toHaveLength(Math.min(size, 20));
    expect(paths).toEqual(['GET /v1/me/realms']);
    expect(counts).toEqual({ D: 1, K: 1 });
  }
});

test('joining or leaving is one write', async () => {
  for (const action of ['join', 'leave'] as const) {
    const { client, env, request, counts, paths } = setup(10, true);
    const { outcome } = await requestRealmMembership(client, request('realms/by-address/atlas', 'POST'), env, {
      realmId: realm,
      action,
      idempotencyKey: '123e4567-e89b-42d3-a456-426614174000',
    });
    expect(outcome).toBe('accepted');
    expect(paths).toEqual([`${action === 'join' ? 'POST' : 'DELETE'} /v1/realms/${realm}/membership`]);
    expect(counts).toEqual({ D: 1, K: 1 });
  }
});
