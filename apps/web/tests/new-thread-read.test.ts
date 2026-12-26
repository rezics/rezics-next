import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { SessionEnv } from '../src/session/client';
import { loadDiscussionPublicationPage } from '../src/threads/new-thread-read';

const placeId = '00000000-0000-8000-8000-000000000002';
const accessToken = 'current-server-session-secret';
const home = {
  realm: { realmId: placeId, title: 'Members only', state: 'active' },
  viewer: { readability: 'allowed', participation: 'allowed', membership: { state: 'member' } },
  actions: { state: 'current' },
  presentation: {
    realmId: placeId,
    contextId: placeId,
    name: 'Members only',
    description: null,
    avatar: { state: 'none', value: null },
    banner: { state: 'none', value: null },
    rules: { state: 'none', value: null },
    members: { state: 'unknown', count: null, version: null },
  },
};

function session(state: 'active' | 'absent' | 'unavailable' | 'failed' = 'active', subject: string | null = 'member') {
  let reads = 0;
  const env = {
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://api.test',
    WEBSITE_SCOPES: 'realm:read',
    WEBSITE_CLIENT_ID: 'web',
    WEBSITE_CLIENT_KEY: 'test-only',
    SESSIONS: {
      idFromName: (id: string) => id,
      get: () => ({
        credential: async () => {
          reads += 1;
          if (state === 'failed') throw new Error('Session store unavailable');
          return state === 'active'
            ? { status: state, accessToken, subject, csrfToken: 'server-csrf-token' }
            : { status: state };
        },
      }),
    },
  } as unknown as SessionEnv;
  const request = (cookie = '__Host-rezics_session=' + 'a'.repeat(43)) =>
    new Request(`https://site.test/en/discussions/new/${placeId}`, { headers: { cookie } });
  return { env, request, reads: () => reads };
}

function transport(answer: (request: Request) => Response | Promise<Response> = () => Response.json(home)) {
  const calls: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      calls.push(request);
      return answer(request);
    }) as typeof fetch,
  });
  return { client, calls };
}

function expectRealmRead(calls: Request[]) {
  expect(calls).toHaveLength(1);
  expect(calls[0]!.method).toBe('GET');
  expect(calls[0]!.url).toBe(`https://kernel.test/v1/realms/${placeId}/home`);
  expect(calls[0]!.headers.get('authorization')).toBe(`Bearer ${accessToken}`);
  expect(calls[0]!.body).toBeNull();
}

test('the signed-in discussion composer reads the exact Realm with its prepared session', async () => {
  const viewer = session();
  const { client, calls } = transport(() => {
    expect(viewer.reads()).toBe(1);
    return Response.json(home);
  });

  const page = await loadDiscussionPublicationPage(client, viewer.request(), viewer.env, {
    placeId,
    expectedReaderSubject: 'member',
  });

  expectRealmRead(calls);
  expect(viewer.reads()).toBe(1);
  expect(page).toMatchObject({
    destination: { id: placeId, realmId: placeId, title: home.realm.title, purpose: 'discussion' },
    publication: { placeId, kind: 'discussion' },
    readerSubject: 'member',
  });
  expect(page.idempotencyKey).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(JSON.stringify(page)).not.toContain(accessToken);
  expect(JSON.stringify(page)).not.toContain('server-csrf-token');
});

test.each([
  { owner: placeId, expected: 'fox-west' },
  { owner: '00000000-0000-8000-8000-000000000081', expected: null },
])(
  'a public non-member keeps the original composer UUID when the address resolves to $owner',
  async ({ owner, expected }) => {
    const viewer = session();
    const { client, calls } = transport((request) => {
      if (new URL(request.url).pathname === '/v1/realmAddresses/fox-west') return Response.json({ realmId: owner });
      return Response.json({
        ...home,
        realm: { ...home.realm, title: 'Reading group', address: 'fox-west', visibility: 'public' },
        presentation: { ...home.presentation, name: 'Reading group' },
        viewer: { ...home.viewer, membership: { state: 'none' } },
      });
    });
    const page = await loadDiscussionPublicationPage(client, viewer.request(), viewer.env, {
      placeId,
      expectedReaderSubject: 'member',
    });
    expect(calls).toHaveLength(2);
    expectRealmRead(calls.slice(0, 1));
    expect(calls[1]!.url).toBe('https://kernel.test/v1/realmAddresses/fox-west');
    expect(calls[1]!.headers.get('authorization')).toBe(calls[0]!.headers.get('authorization'));
    expect(page.destination).toMatchObject({ realmId: placeId, realmAddress: expected });
    expect(page.publication).toEqual({ placeId, kind: 'discussion' });
  },
);

test('a signed-in Global composer uses the fixed place without a Realm read', async () => {
  const viewer = session();
  const { client, calls } = transport();
  const page = await loadDiscussionPublicationPage(client, viewer.request(), viewer.env, {
    placeId: PAGE_GLOBAL_CONTEXT,
    expectedReaderSubject: 'member',
  });

  expect(page.publication).toEqual({ placeId: PAGE_GLOBAL_CONTEXT, kind: 'discussion' });
  expect(page.destination).toMatchObject({ id: PAGE_GLOBAL_CONTEXT, realmId: null });
  expect(viewer.reads()).toBe(1);
  expect(calls).toEqual([]);
});

test.each([401, 403, 404, 503])(
  'Realm Home GET %s never retries anonymously or issues a create command',
  async (status) => {
    const viewer = session();
    const { client, calls } = transport(() =>
      Response.json({ code: status === 404 ? 'not_found' : 'unavailable', detail: accessToken }, { status }),
    );
    const failure = await loadDiscussionPublicationPage(client, viewer.request(), viewer.env, {
      placeId,
      expectedReaderSubject: 'member',
    }).catch((error: unknown) => error);

    expectRealmRead(calls);
    expect(viewer.reads()).toBe(1);
    expect(failure).toMatchObject({ isNotFound: true });
    expect(JSON.stringify(failure)).not.toContain(accessToken);
  },
);

test('a Realm Home transport failure conceals the composer without an anonymous retry', async () => {
  const viewer = session();
  const { client, calls } = transport(() => {
    throw new TypeError('Kernel connection unavailable');
  });

  await expect(
    loadDiscussionPublicationPage(client, viewer.request(), viewer.env, { placeId, expectedReaderSubject: 'member' }),
  ).rejects.toMatchObject({ isNotFound: true });
  expectRealmRead(calls);
});

test.each(['absent', 'unavailable', 'failed'] as const)(
  'a %s session stops before any Realm read or create command',
  async (state) => {
    const viewer = session(state);
    const { client, calls } = transport();
    const failure = await loadDiscussionPublicationPage(client, viewer.request(), viewer.env, {
      placeId,
      expectedReaderSubject: 'member',
    }).catch((error: unknown) => error);

    if (state === 'absent') expect(failure).toEqual(new Error('A signed-in session is required to start a thread.'));
    else if (state === 'unavailable') expect(failure).toMatchObject({ problem: { code: 'session_unavailable' } });
    else expect(failure).toEqual(new Error('Session store unavailable'));
    expect(viewer.reads()).toBe(1);
    expect(calls).toEqual([]);
  },
);

test.each(['', '__Host-rezics_session=malformed'])(
  'a missing or invalid session cookie (%s) cannot fall back to an anonymous read',
  async (cookie) => {
    const viewer = session();
    const { client, calls } = transport();

    await expect(
      loadDiscussionPublicationPage(client, viewer.request(cookie), viewer.env, {
        placeId,
        expectedReaderSubject: 'member',
      }),
    ).rejects.toThrow('A signed-in session is required to start a thread.');
    expect(viewer.reads()).toBe(0);
    expect(calls).toEqual([]);
  },
);

test('an unconfigured session cannot fall back to an anonymous read', async () => {
  const viewer = session();
  const { client, calls } = transport();

  await expect(
    loadDiscussionPublicationPage(client, viewer.request(), {}, { placeId, expectedReaderSubject: 'member' }),
  ).rejects.toThrow('A signed-in session is required to start a thread.');
  expect(viewer.reads()).toBe(0);
  expect(calls).toEqual([]);
});

test('the returned Realm must have the exact requested identity', async () => {
  const viewer = session();
  const { client, calls } = transport(() =>
    Response.json({ ...home, realm: { ...home.realm, realmId: PAGE_GLOBAL_CONTEXT } }),
  );

  await expect(
    loadDiscussionPublicationPage(client, viewer.request(), viewer.env, { placeId, expectedReaderSubject: 'member' }),
  ).rejects.toMatchObject({
    isNotFound: true,
  });
  expectRealmRead(calls);
});

test('a prepared credential with missing actual reader provenance is refused before the Realm read', async () => {
  const viewer = session('active', null);
  const { client, calls } = transport();

  await expect(
    loadDiscussionPublicationPage(client, viewer.request(), viewer.env, { placeId, expectedReaderSubject: 'member' }),
  ).rejects.toMatchObject({ isNotFound: true });
  expect(viewer.reads()).toBe(1);
  expect(calls).toEqual([]);
});

test('an expected reader compares with actual same-prepared provenance and never authenticates a replacement', async () => {
  const viewer = session();
  const { client, calls } = transport();

  await expect(
    loadDiscussionPublicationPage(client, viewer.request(), viewer.env, {
      placeId,
      expectedReaderSubject: 'other-member',
    }),
  ).rejects.toMatchObject({ isNotFound: true });
  expect(viewer.reads()).toBe(1);
  expect(calls).toEqual([]);
});
