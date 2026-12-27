import { expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import type { KernelClient } from '@rezics/client';
import * as storyStart from '../.storybook/react-start';
import { withPlatformClosedRecognition } from '../src/kernel/platform-closed';

const workerEnv: Partial<SessionEnv> = {};
let activeRequest = new Request('https://site.test/en/inbox');
let requestFailure: unknown;
let configuredKernel: KernelClient;
const responseHeaders = new Headers();

mock.module('@tanstack/react-start', () => storyStart);
mock.module('cloudflare:workers', () => ({ env: workerEnv }));
mock.module('@tanstack/react-start/server', () => ({
  getRequest: () => {
    if (requestFailure !== undefined) throw requestFailure;
    return activeRequest;
  },
  setResponseHeader: (name: string, value: string) => responseHeaders.set(name, value),
}));
const kernelBindings = { ...(await import('../src/kernel/client')) };
mock.module('../src/kernel/client', () => ({ ...kernelBindings, kernelClient: () => configuredKernel }));
import type { InboxNotice } from '../src/inbox/inbox-read';
const {
  decodeInboxPage,
  decodeUnreadCount,
  inboxPageActions,
  loadInboxPage,
  loadUnreadCount,
  nativeInboxEnvelope,
  readUnreadCount,
  readyInboxPage,
} = await import('../src/inbox/inbox-read');
const { inboxContent } = await import('../src/inbox/adapters/presentation');
import type { SessionEnv } from '../src/session/client';
import { preferenceRetryDeadline } from '../src/settings/preference-failure-retry';

function notice(id: string, unread = true, accountId = 'alice'): InboxNotice {
  return {
    id,
    kind: 'reply',
    createdAt: '2026-11-03T10:00:00.000Z',
    unread,
    actorId: 'actor-1',
    threadId: 'thread-1',
    postId: 'post-1',
    decisionId: null,
    reportId: null,
    actor: {
      state: 'available',
      accountId: 'actor-1',
      displayName: 'Momo',
      handle: 'momo',
      avatarUrl: null,
      automated: false,
    },
    target: {
      state: 'available',
      threadId: 'thread-1',
      postId: 'post-1',
      boardId: null,
      threadTitle: 'Current discussion',
      boardTitle: null,
    },
    summary: `Update ${id}`,
    actions: {
      open: { kind: 'thread_post', threadId: 'thread-1', postId: 'post-1' },
      markSeen: { method: 'POST', path: `/v1/accounts/${accountId}/notifications/${id}:markSeen` },
    },
  };
}

test('closed Inbox pages bind viewer, selection and owner-admitted page actions', () => {
  const items = [notice('newest'), notice('older', false)];
  items[0]!.target!.publishedByDelegate = true;
  const page = decodeInboxPage(nativeInboxEnvelope(items, null, 'alice', 'all'), 'alice');
  expect(page.items[0]?.target?.publishedByDelegate).toBe(true);
  expect(page.items[1]?.target).not.toHaveProperty('publishedByDelegate');
  expect(page.viewer).toEqual({ accountId: 'alice' });
  expect(page.selection).toBe('all');
  expect(page.actions.markSeen).toEqual({
    method: 'POST',
    path: '/v1/accounts/alice/notifications:markSeen',
    through: 'newest',
  });
  expect(() => decodeInboxPage({ items, next: null }, 'alice')).toThrow();
  expect(() => decodeInboxPage({ ...nativeInboxEnvelope(items, null, 'alice'), extra: true }, 'alice')).toThrow();
});

test('a Reply filter keeps only exact post destinations and current place labels', () => {
  const reply = notice('reply-1');
  const place = { kind: 'realm' as const, id: 'realm-1', title: 'Readers', address: 'north' };
  const page = nativeInboxEnvelope([reply], null, 'alice', 'unread', 'reply');
  const decode = (item: InboxNotice) => decodeInboxPage({ ...page, items: [item] }, 'alice');
  expect(decode({ ...reply, target: { ...reply.target!, place } }).items[0]?.target?.place).toEqual(place);
  expect(page.actions.markSeen).toBeNull();
  expect(() =>
    decode({ ...reply, actions: { ...reply.actions!, open: { kind: 'thread', threadId: 'thread-1' } } }),
  ).toThrow();
  expect(() => decode({ ...reply, target: { ...reply.target!, place, state: 'withheld' } })).toThrow();
});

test('unread continuation cannot admit bulk mark-through from the loaded array', () => {
  const items = [notice('visible-unread')];
  expect(inboxPageActions(items, 'opaque-next', 'unread', 'alice')).toEqual({ markSeen: null });
  expect(() =>
    decodeInboxPage(
      {
        ...nativeInboxEnvelope(items, 'opaque-next', 'alice', 'unread'),
        actions: {
          markSeen: { method: 'POST', path: '/v1/accounts/alice/notifications:markSeen', through: 'visible-unread' },
        },
      },
      'alice',
    ),
  ).toThrow();
  const exhausted = decodeInboxPage(nativeInboxEnvelope(items, null, 'alice', 'unread'), 'alice');
  expect(exhausted.actions.markSeen?.through).toBe('visible-unread');
});

test('a guessed timestamp or non-newest through fails the page', () => {
  const items = [notice('newest'), notice('older')];
  const envelope = nativeInboxEnvelope(items, null, 'alice');
  expect(() =>
    decodeInboxPage(
      {
        ...envelope,
        actions: {
          markSeen: { method: 'POST', path: '/v1/accounts/alice/notifications:markSeen', through: 'older' },
        },
      },
      'alice',
    ),
  ).toThrow();
  expect(() =>
    decodeInboxPage(
      {
        ...envelope,
        actions: {
          markSeen: {
            method: 'POST',
            path: '/v1/accounts/alice/notifications:markSeen',
            through: '2026-11-04T00:00:00.000Z',
          },
        },
      },
      'alice',
    ),
  ).toThrow();
});

test('loadInboxPage sends All or Unread with the page size and retries the same selection and cursor', async () => {
  const queries: string[] = [];
  const client = createKernelClient('http://kernel.local', {
    fetch: (async (input) => {
      const url = new URL(new Request(input).url);
      queries.push(url.searchParams.toString());
      return Response.json(nativeInboxEnvelope([notice('unread-1')], 'opaque-next', 'alice', 'unread'));
    }) as typeof fetch,
  });
  const page = await loadInboxPage(
    client,
    'alice',
    'Bearer alice',
    {
      selection: 'unread',
      cursor: 'opaque/+input==',
    },
    inboxContent,
  );
  expect(page.selection).toBe('unread');
  expect(page.actions.markSeen).toBeNull();
  await loadInboxPage(
    client,
    'alice',
    'Bearer alice',
    { selection: 'unread', cursor: 'opaque/+input==' },
    inboxContent,
  );
  expect(queries).toEqual([
    'limit=20&selection=unread&cursor=opaque%2F%2Binput%3D%3D',
    'limit=20&selection=unread&cursor=opaque%2F%2Binput%3D%3D',
  ]);
});

test('Mention sends the exact native address and closes the filtered page to Mention items and individual actions', async () => {
  const mention = { ...notice('mention-1'), kind: 'mention' };
  const filtered = nativeInboxEnvelope([mention], null, 'alice', 'unread', 'mention');
  const unfiltered = nativeInboxEnvelope([mention], null, 'alice', 'unread');
  const requests: Request[] = [];
  let response: unknown = filtered;
  const client = createKernelClient('http://kernel.local', {
    fetch: (async (input, init) => {
      requests.push(new Request(input, init));
      return Response.json(response);
    }) as typeof fetch,
  });
  const query = { selection: 'unread', kind: 'mention', cursor: 'mention/+seek==' } as const;
  const page = await loadInboxPage(client, 'alice', 'Bearer alice', query, inboxContent);
  expect(page).toMatchObject({
    kind: 'mention',
    items: [{ id: 'mention-1', actions: { markSeen: mention.actions.markSeen } }],
    actions: { markSeen: null },
  });
  expect([...new URL(requests[0]!.url).searchParams]).toEqual([
    ['limit', '20'],
    ['selection', 'unread'],
    ['kind', 'mention'],
    ['cursor', 'mention/+seek=='],
  ]);
  expect(() => decodeInboxPage({ ...filtered, items: [notice('reply-1')] }, 'alice')).toThrow();
  expect(() => decodeInboxPage({ ...filtered, actions: unfiltered.actions }, 'alice')).toThrow();
  response = unfiltered;
  await expect(loadInboxPage(client, 'alice', 'Bearer alice', query, inboxContent)).rejects.toThrow();
});

test('readyInboxPage is the consumer envelope for a retained current page', () => {
  const page = readyInboxPage([notice('row')], 'next', 'alice', 'unread');
  expect(page).toMatchObject({
    signedIn: true,
    state: 'ready',
    selection: 'unread',
    viewer: { accountId: 'alice' },
    next: 'next',
    actions: { markSeen: null },
  });
});

function countSession(signedIn = true) {
  const credential = async () =>
    signedIn
      ? { status: 'active' as const, subject: 'alice', accessToken: 'alice-token', csrfToken: 'A'.repeat(22) }
      : { status: 'absent' as const };
  const env = {
    SITE_ORIGINS: 'https://site.test',
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://kernel.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'inbox-read',
    WEBSITE_CLIENT_KEY: 'unused',
    SESSIONS: { idFromName: (id: string) => id, get: () => ({ credential, credentialIfFresh: credential }) },
  } as Partial<SessionEnv>;
  const request = () =>
    new Request('https://site.test/en/inbox', {
      headers: signedIn ? { cookie: `__Host-rezics_session=${'a'.repeat(43)}` } : {},
    });
  return { env, request };
}

function countClient(handler: (request: Request) => Response) {
  return createKernelClient('http://kernel.local', {
    fetch: (async (input, init) => handler(new Request(input, init))) as typeof fetch,
  });
}

const currentDisclosure = { kind: 'current-disclosure' as const, at: '2026-11-04T00:00:00.000Z' };

test('unread count keeps native zero, lower-bound, bounded Retry-After and signed-out without inventing delay or a zero', async () => {
  const owner = countSession();
  const ready = {
    count: 0,
    capped: false,
    basis: 'current-visible-unread' as const,
    witness: currentDisclosure,
  };
  expect(
    await loadUnreadCount(
      countClient(() => Response.json(ready)),
      owner.request(),
      owner.env,
    ),
  ).toEqual({
    signedIn: true,
    state: 'ready',
    ...ready,
  });
  const capped = {
    count: 100,
    capped: true,
    basis: 'current-visible-lower-bound' as const,
    witness: currentDisclosure,
  };
  expect(
    await loadUnreadCount(
      countClient(() => Response.json(capped)),
      owner.request(),
      owner.env,
    ),
  ).toEqual({
    signedIn: true,
    state: 'ready',
    ...capped,
  });
  for (const count of [0, 17]) {
    const lowerBound = { ...capped, count };
    expect(
      await loadUnreadCount(
        countClient(() => Response.json(lowerBound)),
        owner.request(),
        owner.env,
      ),
    ).toEqual({
      signedIn: true,
      state: 'ready',
      ...lowerBound,
    });
  }
  const exactCapped = { ...capped, basis: 'current-visible-unread' as const };
  expect(
    await loadUnreadCount(
      countClient(() => Response.json(exactCapped)),
      owner.request(),
      owner.env,
    ),
  ).toEqual({
    signedIn: true,
    state: 'ready',
    ...exactCapped,
  });
  const mismatchedBasis = { ...exactCapped, count: 17 };
  expect(
    await loadUnreadCount(
      countClient(() => Response.json(mismatchedBasis)),
      owner.request(),
      owner.env,
    ),
  ).toEqual({
    signedIn: true,
    state: 'unavailable',
    failure: { status: 200 },
  });
  const now = Date.parse('2026-10-31T00:00:00.000Z');
  for (const retryAfter of [
    '30',
    'Sat, 31 Oct 2026 00:01:00 GMT',
    'invalid',
    undefined,
    `${'9'.repeat(200)}`,
  ] as const) {
    const result = await loadUnreadCount(
      countClient(() =>
        Response.json(
          { status: 503, code: 'deadline_exceeded', retryable: true, request_id: 'count-wait' },
          { status: 503, headers: retryAfter === undefined ? {} : { 'Retry-After': retryAfter } },
        ),
      ),
      owner.request(),
      owner.env,
    );
    const kept = typeof retryAfter === 'string' && retryAfter.length <= 128 ? retryAfter : undefined;
    expect(result).toEqual({
      signedIn: true,
      state: 'unavailable',
      failure: {
        status: 503,
        code: 'deadline_exceeded',
        retryable: true,
        requestId: 'count-wait',
        ...(kept && (retryAfter === '30' || retryAfter?.endsWith('GMT') || retryAfter === 'invalid')
          ? { retryAfter: kept }
          : {}),
      },
    });
    expect(
      preferenceRetryDeadline(
        result.signedIn && result.state === 'unavailable' ? result.failure.retryAfter : undefined,
        now,
      ),
    ).toBe(retryAfter === '30' ? now + 30_000 : retryAfter?.endsWith('GMT') ? now + 60_000 : 0);
  }
  let nativeReads = 0;
  expect(
    await loadUnreadCount(
      countClient(() => {
        nativeReads += 1;
        return Response.json(ready);
      }),
      countSession(false).request(),
      countSession(false).env,
    ),
  ).toEqual({ signedIn: false });
  expect(nativeReads).toBe(0);
});

test('readUnreadCount keeps setup failures private and the configured Eden client on its native route', async () => {
  const owner = countSession();
  Object.assign(workerEnv, owner.env);
  activeRequest = owner.request();
  requestFailure = undefined;
  responseHeaders.delete('cache-control');
  const requests: string[] = [];
  const summary = {
    count: 3,
    capped: false,
    basis: 'current-visible-unread' as const,
    witness: currentDisclosure,
  };
  configuredKernel = withPlatformClosedRecognition(
    createKernelClient('http://kernel.local', {
      fetch: (async (input, init) => {
        requests.push(new Request(input, init).url);
        return Response.json(summary);
      }) as typeof fetch,
    }),
  );

  const result = await readUnreadCount();
  expect(result).toEqual({ signedIn: true, state: 'ready', ...summary });
  expect(requests.map((url) => new URL(url).pathname)).toEqual(['/v1/accounts/alice/notifications/count']);
  expect(responseHeaders.get('cache-control')).toBe('private, no-store');

  requestFailure = new Error('Bearer private-credential must not cross the server boundary');
  responseHeaders.delete('cache-control');
  const unavailable = await readUnreadCount();
  expect(unavailable).toEqual({ signedIn: true, state: 'unavailable', failure: { status: null } });
  expect(JSON.stringify(unavailable)).not.toContain('private-credential');
  expect(JSON.stringify(unavailable)).not.toContain('stack');
  expect(responseHeaders.get('cache-control')).toBe('private, no-store');
  requestFailure = undefined;
});

test('unread decoder keeps lower-bound, capped and exact native summaries', () => {
  const witness = { kind: 'current-disclosure' as const, at: '2026-11-04T00:00:00.000Z' };
  expect(decodeUnreadCount({ count: 0, capped: false, basis: 'current-visible-unread', witness })).toEqual({
    count: 0,
    capped: false,
    basis: 'current-visible-unread',
    witness,
  });
  expect(decodeUnreadCount({ count: 4, capped: true, basis: 'current-visible-lower-bound', witness })).toMatchObject({
    count: 4,
    capped: true,
    basis: 'current-visible-lower-bound',
  });
  expect(() => decodeUnreadCount({ count: 4, capped: false, basis: 'current-visible-lower-bound', witness })).toThrow();
});

test('installed actors decode avatar summaries while retained fixtures without avatar still pass', () => {
  const avatar = {
    media: '01a17a3b-0884-721b-91ef-d7ffd7bb58aa',
    width: 64,
    height: 64,
    placeholder: { thumbhash: 'P5N4GA==', color: '#112233' },
    variants: [{ format: 'webp' as const, width: 64 }],
    focalPoint: null,
    credit: null,
  };
  const installed = notice('watch-1');
  const page = decodeInboxPage(
    nativeInboxEnvelope(
      [
        {
          ...installed,
          kind: 'thread_watch',
          actor: { ...installed.actor!, avatar, avatarUrl: null },
        },
        notice('retained-reply'),
        {
          ...notice('withheld-mention', true),
          kind: 'mention',
          actorId: null,
          actor: {
            state: 'withheld',
            displayName: 'Former or unavailable account',
            handle: null,
            avatar: null,
            avatarUrl: null,
          },
        },
        {
          ...notice('system-outcome', false),
          kind: 'moderation_decision',
          actorId: null,
          threadId: null,
          postId: null,
          decisionId: 'decision-1',
          reportId: null,
          actor: { state: 'system', displayName: 'Moderation team', handle: null, avatar: null, avatarUrl: null },
          target: {
            state: 'withheld',
            threadId: null,
            postId: null,
            boardId: null,
            threadTitle: null,
            boardTitle: null,
          },
          actions: {
            open: { kind: 'moderation_decision', decisionId: 'decision-1' },
            markSeen: { method: 'POST', path: '/v1/accounts/alice/notifications/system-outcome:markSeen' },
          },
        },
      ],
      null,
      'alice',
    ),
    'alice',
  );
  expect(page.items.map(({ kind, actor }) => [kind, actor?.state, 'avatar' in (actor ?? {})])).toEqual([
    ['thread_watch', 'available', true],
    ['reply', 'available', false],
    ['mention', 'withheld', true],
    ['moderation_decision', 'system', true],
  ]);
  expect(page.items[0]?.actor).toMatchObject({ avatar, avatarUrl: null });
  expect(() =>
    decodeInboxPage(
      nativeInboxEnvelope(
        [
          {
            ...installed,
            actor: { ...installed.actor!, avatar, avatarUrl: 'https://images.test/stored.png' },
          },
        ],
        null,
        'alice',
      ),
      'alice',
    ),
  ).toThrow();
});
