import { afterAll, afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import type { NativeRealmHomeOperations, NativeRealmHomePage } from '../src/community/realm-home-native';
import type { FollowControlProps } from '../src/library/follow-control';
import type { RealmJoinAdvice } from '../src/community/native-operations';
import type { RealmPageData } from '../src/community/realm-page-model';
import { createKernelClient, type KernelClient } from '@rezics/client';
import type { RealmPageAdmission } from '../src/community/realm-page-lifetime';
import * as start from '../.storybook/react-start';
import { available, image } from '../src/kernel/fake/community';
import { realmMembershipTestReaders } from './realm-membership-test-fixture';
import { boardSearch, admittedBoardReturn } from '../src/threads/board-navigation';
import { threadLocation } from '../src/threads/thread-href';
import { realmBanEpisodeFixture } from './helpers/realm-ban-episode';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/realms/by-address/realm' });
const globals = {
  window,
  ...Object.fromEntries(
    'document navigator location HTMLElement Element Node Document DocumentFragment ShadowRoot HTMLButtonElement HTMLInputElement MutationObserver ResizeObserver'
      .split(' ')
      .map((key) => [key, window[key as keyof typeof window]]),
  ),
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  matchMedia: window.matchMedia.bind(window),
  scrollTo: () => {},
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const menuLib = { ...(await import('@rezics/ui/menu')) };
const { Menu: RealMenu } = menuLib;
// Observe the installed menu at its opening boundary before the lazy popup paints.
const menuOpenings: Pick<Parameters<typeof RealMenu>[0], 'title' | 'entries'>[] = [];
mock.module('@rezics/ui/menu', () => ({
  ...menuLib,
  Menu: (props: Parameters<typeof RealMenu>[0]) => (
    <RealMenu
      {...props}
      onOpenChange={(open) => {
        if (open) menuOpenings.push({ title: props.title, entries: props.entries });
        props.onOpenChange?.(open);
      }}
    />
  ),
}));
let session = { state: 'signed-in' as 'unknown' | 'signed-in' | 'signed-out', subject: 'reader', csrfToken: 'one' };
const sessionModule = {
  sessionQuery: {
    queryKey: ['session'] as const,
    queryFn: async () => session,
    staleTime: Infinity,
  },
};
mock.module('../src/session/query', () => ({
  ...sessionModule,
  AnonymousSessionContext: createContext(false),
  sessionCsrfToken: () => session.csrfToken,
  useSession: () => {
    const client = useQueryClient();
    return useSyncExternalStore(
      (notify) =>
        client.getQueryCache().subscribe((event) => {
          if (event.query.queryKey[0] !== 'session') return;
          const action = 'action' in event ? event.action : undefined;
          if (
            event.type === 'removed' ||
            (event.type === 'updated' &&
              action &&
              (action.type === 'success' || action.type === 'error' || action.type === 'setState'))
          )
            notify();
        }),
      () => client.getQueryData(sessionModule.sessionQuery.queryKey) ?? session,
    );
  },
}));
const spaceActions = await import('../src/community/realm-actions');
let readRealmBans = spaceActions.readRealmBans;
let joinAdvice: RealmJoinAdvice = { state: 'current', allowed: true };
const joinAdviceReads: string[] = [];
let membershipAction: () => Promise<unknown> = async () => ({ outcome: 'accepted', workflowId: 'membership-visit' });
const membershipActionCalls: string[] = [];
mock.module('../src/community/realm-membership-actions', () => ({
  readRealmMembership: ({ data }: { data: { realmId: string } }) =>
    realmMembershipTestReaders.readMembership(data.realmId),
  readRealmJoinAdvice: ({ data }: { data: { realmId: string } }) => {
    joinAdviceReads.push(data.realmId);
    return realmMembershipTestReaders.readJoinAdvice(data.realmId);
  },
}));
mock.module('../src/community/realm-actions', () => ({
  ...spaceActions,
  readRealmBans: (...args: Parameters<typeof readRealmBans>) => readRealmBans(...args),
  changeRealmMembership: (input: { data: { realmId: string; action: string } }) => {
    membershipActionCalls.push(`${input.data.realmId}:${input.data.action}`);
    return membershipAction();
  },
}));
const followTargets: string[] = [];
mock.module('../src/library/follow-target-control', () => ({
  FollowTargetControl: ({ targetId, renderAction }: Pick<FollowControlProps, 'targetId' | 'renderAction'>) => {
    followTargets.push(targetId);
    return renderAction?.({ following: false, entry: null }) ?? null;
  },
}));
mock.module('../src/accounts/resource-access/link', () => ({ ResourceAccessLink: () => null }));
mock.module('../src/community/realm-setup-page', () => ({
  RealmSetupEntry: () => null,
  useRealmSetupRead: () => null,
}));
mock.module('../src/community/container-lifecycle-controls', () => ({
  ContainerLifecyclePanel: () => null,
  ContainerLifecycleControls: () => null,
}));
mock.module('../src/community/realm-claim-panel', () => ({ RealmClaimPanel: () => null }));
mock.module('../src/community/realm-presentation-panel', () => ({ RealmAppearancePanel: () => null }));
const { RealmBansPanel } = await import('../src/community/realm-bans-panel');
const { loadRealmBans } = await import('../src/community/realm-bans');
let mountRealmBans = false;
mock.module('../src/community/realm-bans-panel', () => ({
  RealmBansPanel: (props: Parameters<typeof RealmBansPanel>[0]) =>
    mountRealmBans ? <RealmBansPanel {...props} /> : null,
}));
mock.module('../src/community/members/entry', () => ({ RealmMembersEntry: () => null }));
mock.module('../src/search/search', () => {
  const { createElement } = require('react') as typeof import('react');
  return {
    RealmCatalogueSearch: () => {
      const { m } = require('../src/paraglide/messages.js') as typeof import('../src/paraglide/messages.js');
      return createElement('h2', null, m.realm_catalogue_works_heading());
    },
    Search: () => null,
  };
});
const queueAdmission = await import('../src/moderation/community/admission');
const originalQueueTargets = queueAdmission.loadCommunityQueueTargets;
let loadQueueTargets = originalQueueTargets;
mock.module('../src/moderation/community/admission', () => ({
  ...queueAdmission,
  loadCommunityQueueTargets: (...args: Parameters<typeof originalQueueTargets>) => loadQueueTargets(...args),
}));
const { privateReaderFingerprint } = await import('../src/moderation/private-reader-origin');
const { bindNativeRealmHomeOperations, readNativeRealmHome, nativeRealmHomeShelves } =
  await import('../src/community/realm-home-native');
const { readRealmJoinAdvice: readInstalledRealmJoinAdvice } = await import('../src/community/native-operations');
const { loadRealmPageWithOrigin } = await import('../src/community/realm-page-model');
const { RealmPage, RealmShelf, useCommunityApplication } = await import('../src/session/community-application');
const { RealmManagement } = await import('../src/community/realm-management/workspace');
function ModerationWorkspace({ page, section }: { page: RealmPageData; section: 'bans' | 'moderation' }) {
  const application = useCommunityApplication();
  return <RealmManagement application={application} page={page} search={{ section }} />;
}
const { bindRealmPageResult, captureRealmPageAdmission, RealmPageLifetimeHost, releaseRealmPageSessionSource } =
  await import('../src/community/realm-page-lifetime');
const { releaseRealmMembershipLifetime } = await import('../src/community/realm-membership-lifetime');
const { releasePublicationSessionSource } = await import('../src/community/publication-controls-view');
const { createRoot } = await import('react-dom/client');
const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } = await import('@tanstack/react-router');
const { m } = await import('../src/paraglide/messages.js');
const { getLocale, overwriteGetLocale, locales } = await import('../src/paraglide/runtime.js');
const originalGetLocale = getLocale;
let visitLocale: (typeof locales)[number] = 'en';
overwriteGetLocale(() => visitLocale);
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const input = { realmId: id(1), spaceId: id(2), languages: ['en'], credentialMode: 'session' as const };
type FixtureViewer = 'anonymous' | 'none' | 'member';
function fixture(
  count = 1,
  viewer: FixtureViewer = 'none',
  options: {
    participation?: 'allowed' | 'denied';
    manage?: boolean;
    orphaned?: boolean;
    visibility?: NativeRealmHomePage['realm']['visibility'];
  } = {},
): NativeRealmHomePage {
  const metadata = {
    state: 'active' as const,
    headRevisionId: id(4),
    createdAt: '2026-10-01T00:00:00Z',
    creator: id(5),
    predecessor: null,
    revisionCreatedAt: '2026-10-01T00:00:00Z',
    author: id(5),
  };
  const orphaned = options.orphaned === true;
  const realm: NativeRealmHomePage['realm'] = {
    ...metadata,
    realmId: id(1),

    contextId: id(3),
    boardSchemeId: null,
    visibility: options.visibility ?? 'public',
    title: 'Native Realm',
    summary: '',
    ownershipState: orphaned ? 'orphaned' : 'owned',
    orphanedAt: orphaned ? '2026-09-01T00:00:00Z' : null,
    claimEligibleAt: orphaned ? '2026-09-02T00:00:00Z' : null,
    governanceReadOnly: orphaned,
    votes: {},
    presentation: { avatarMediaId: null, bannerMediaId: null, rules: null },
  };
  const currentViewer: NativeRealmHomePage['viewer'] =
    viewer === 'anonymous'
      ? { state: 'anonymous' }
      : {
          readability: 'allowed',
          membership:
            viewer === 'member'
              ? { state: 'member', since: '2026-10-01T00:00:00Z', reservationId: id(6), transactionId: id(7) }
              : { state: 'none', since: null, reservationId: null, transactionId: null },
          participation: options.participation ?? 'allowed',
        };
  const actions: NativeRealmHomePage['actions'] =
    viewer === 'anonymous'
      ? { state: 'sign-in' }
      : {
          state: 'current',
          enter: {
            state: 'available',
            method: 'GET',
            path: `/v1/realms/${id(1)}`,
            body: null,
            expectedStatus: 200,
          },
          manage: orphaned
            ? { state: 'prohibited', reason: 'governance_read_only' }
            : options.manage
              ? {
                  state: 'available',
                  method: 'GET',
                  path: `/v1/realms/${id(1)}/settings`,
                  body: null,
                  expectedStatus: 200,
                }
              : { state: 'prohibited', reason: 'not_authorized' },
          leave:
            viewer === 'member'
              ? {
                  state: 'available',
                  method: 'DELETE',
                  path: `/v1/realms/${id(1)}/membership`,
                  body: null,
                  expectedStatus: 202,
                }
              : { state: 'prohibited', reason: 'not_member' },
        };
  return {
    realm,

    presentation: {
      realmId: id(1),

      contextId: id(3),
      name: 'Native Realm',
      description: '',
      avatar: { state: 'none', value: null },
      banner: { state: 'none', value: null },
      rules: { state: 'none', value: null },
      members: { state: 'unknown', count: null, version: null },
    },
    boards: { items: [], next: 'boards-one' },
    publications: {
      items: Array.from({ length: count }, (_, n) => ({
        publication: {
          realmId: id(1),
          subjectId: id(20 + n),
          publicationId: id(40 + n),
          verdict: 'adopt',
          subjectRevisionId: null,
          publishedAt: '2026-10-01T00:00:00.000Z',
        },
        summary: {
          id: id(20 + n),
          type: 'schema:Book',
          types: ['schema:Book'],
          creativeWork: false,
          label: { value: `Work ${n}`, language: 'en' },
          cover: null,
        },
      })),
      next: 'publications-one',
    },
    viewer: currentViewer,
    actions,
  };
}
const calls: string[] = [];
let native = fixture();
let boardRead: NativeRealmHomeOperations['boardShelf'] = async () => ({ status: 200, data: { items: [], next: null } });
const operations: NativeRealmHomeOperations = {
  home: async () => {
    calls.push('home');
    return { status: 200, data: native };
  },
  boardShelf: (input) => {
    calls.push(`boards:${input.cursor}`);
    return boardRead(input);
  },
  publicationShelf: async (input) => {
    calls.push(`publications:${input.cursor}`);
    return { status: 200, data: { items: [], next: null } };
  },
};

test('public Space reading remains available when the mounted Realm Home endpoint is unavailable', async () => {
  const calls: string[] = [];
  const client = {
    spaceAddresses: () => ({
      get: async () => {
        calls.push('address');
        return { status: 200, data: { spaceId: id(2) } };
      },
    }),
    spaces: () => ({
      get: async () => {
        calls.push('space');
        return {
          status: 200,
          data: {
            space: {
              spaceId: id(2),
              realmId: id(1),
              headRevisionId: id(4),
              title: 'Carrying Space',
              summary: '',
            },
          },
        };
      },
    }),
    realms: ({ realmId }: { realmId: string }) => ({
      home: {
        get: async () => {
          calls.push(`home:${realmId}`);
          return { status: 503 };
        },
      },
    }),
  } as unknown as KernelClient;
  const request = new Request('https://site.test/en/realms/by-address/realm');
  const loaded = await loadRealmPageWithOrigin(
    client,
    request,
    {},
    { address: 'realm', languages: ['en', 'ja'] },
    'anonymous',
  );
  expect(calls).toEqual(['address', 'space', `home:${id(1)}`]);
  expect(loaded.value.space?.title).toBe('Carrying Space');
  expect(loaded.value.realmCarrier).toBe('unavailable');
});

test('Realm Home and shelves use the installed root-derived client transport with the prepared viewer', async () => {
  const requests: {
    method: string;
    path: string;
    languages: string[];
    cursor: string | null;
    category: string | null;
    authorization: string | null;
    cache: RequestCache;
  }[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = input instanceof Request ? input : new Request(input, init);
      const url = new URL(request.url);
      requests.push({
        method: request.method,
        path: url.pathname,
        languages: url.searchParams.getAll('languages'),
        cursor: url.searchParams.get('cursor'),
        category: url.searchParams.get('category'),
        authorization: request.headers.get('authorization'),
        cache: request.cache,
      });
      return Response.json(url.pathname.endsWith('/home') ? fixture(1, 'anonymous') : { items: [], next: null });
    },
  });
  const bound = bindNativeRealmHomeOperations(client, { headers: { authorization: 'Bearer prepared' } });
  const home = await bound.home({ realmId: id(1), languages: ['zh-Hant', 'en'] });
  const boards = await bound.boardShelf({ realmId: id(1), cursor: 'boards-raw' });
  const publications = await bound.publicationShelf({
    realmId: id(1),
    languages: ['ja'],
    cursor: 'publications-raw',
    category: 'characters',
  });
  expect([home.status, boards.status, publications.status]).toEqual([200, 200, 200]);
  expect(home.data?.realm.realmId).toBe(id(1));
  expect(requests).toEqual([
    {
      method: 'GET',
      path: `/v1/realms/${id(1)}/home`,
      languages: ['zh-Hant', 'en'],
      cursor: null,
      category: null,
      authorization: 'Bearer prepared',
      cache: 'no-store',
    },
    {
      method: 'GET',
      path: `/v1/realms/${id(1)}/boardShelf`,
      languages: [],
      cursor: 'boards-raw',
      category: null,
      authorization: 'Bearer prepared',
      cache: 'no-store',
    },
    {
      method: 'GET',
      path: `/v1/realms/${id(1)}/publicationShelf`,
      languages: ['ja'],
      cursor: 'publications-raw',
      category: 'characters',
      authorization: 'Bearer prepared',
      cache: 'no-store',
    },
  ]);
});

test('Realm join advice needs both the exact action and mounted operation', async () => {
  const answers = [
    [],
    [{ action: 'realm:join', operations: ['realm.leave'] }],
    [{ action: 'realm:manage', operations: ['realm.join'] }],
    [{ action: 'realm:join', operations: ['realm.join'] }],
  ];
  const requests: { method: string; path: string; authorization: string | null; body: unknown }[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = input instanceof Request ? input : new Request(input, init);
      requests.push({
        method: request.method,
        path: new URL(request.url).pathname,
        authorization: request.headers.get('authorization'),
        body: await request.json(),
      });
      const viewerActions = answers.shift()!;
      return Response.json({ resources: [{ type: 'community.realm', id: id(1), viewerActions }] });
    },
  });

  const results = [];
  for (let n = 0; n < 4; n++) results.push(await readInstalledRealmJoinAdvice(client, id(1), 'Bearer personal'));

  expect(results).toEqual([
    { state: 'current', allowed: false },
    { state: 'current', allowed: false },
    { state: 'current', allowed: false },
    { state: 'current', allowed: true },
  ]);
  expect(requests).toEqual(
    Array.from({ length: 4 }, () => ({
      method: 'POST',
      path: '/v1/viewerActions',
      authorization: 'Bearer personal',
      body: { resources: [{ type: 'community.realm', id: id(1) }] },
    })),
  );
});
const Frame = createContext<ReactNode>(null);
const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
const host = document.createElement('main');
document.body.append(host);
let root = createRoot(host);
function makeRouter() {
  return createRouter({
    routeTree: createRootRoute({ component: () => useContext(Frame) }),
    history: createMemoryHistory({ initialEntries: ['/en/realms/by-address/realm'] }),
  });
}
let router = makeRouter();
await router.load();
async function settle(action: () => void) {
  await act(async () => {
    action();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
function controls() {
  return [...host.querySelectorAll('button, a')].map((control) => control.textContent);
}
const target = { kind: 'address' as const, address: 'realm' };
function capture() {
  return captureRealmPageAdmission(client, { target, locale: 'en', credentialMode: 'session' });
}
function keepSessionInCache() {
  const queryKey = sessionModule.sessionQuery.queryKey;
  client.removeQueries({ queryKey });
  client.getQueryCache().build(client, { queryKey, gcTime: Infinity });
  client.setQueryData(queryKey, session);
  return queryKey;
}
async function paint(
  page: RealmPageData,
  source = operations,
  admission?: RealmPageAdmission,
  realmTabs = false,
  section?: 'bans' | 'moderation',
) {
  const content = section ? (
    <ModerationWorkspace page={page} section={section} />
  ) : (
    <RealmPage page={page} nativeOperations={source} realmTabs={realmTabs} />
  );
  await settle(() => {
    if (!admission) client.setQueryData(sessionModule.sessionQuery.queryKey, session);
    root.render(
      <Frame.Provider
        value={
          admission ? (
            <RealmPageLifetimeHost
              page={page}
              admission={admission}
              target={target}
              locale="en"
              credentialMode={admission.credentialMode}
            >
              {content}
            </RealmPageLifetimeHost>
          ) : (
            content
          )
        }
      >
        <QueryClientProvider client={client}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </Frame.Provider>,
    );
  });
  await settle(() => {});
}
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  followTargets.length = 0;
  visitLocale = 'en';
  joinAdviceReads.length = 0;
  membershipActionCalls.length = 0;
  membershipAction = async () => ({ outcome: 'accepted', workflowId: 'membership-visit' });
  joinAdvice = { state: 'current', allowed: true };
  realmMembershipTestReaders.readMembership = async () => null;
  realmMembershipTestReaders.readJoinAdvice = async () => joinAdvice;
  session = { state: 'signed-in', subject: 'reader', csrfToken: 'one' };
  client.setQueryData(sessionModule.sessionQuery.queryKey, session);
});
afterEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await settle(() => root.unmount());
  host.replaceChildren();
  root = createRoot(host);
  client.cancelQueries();
  client.clear();
  releaseRealmPageSessionSource(client);
  releaseRealmMembershipLifetime(client);
  releasePublicationSessionSource(client);
  session = { state: 'signed-in', subject: 'reader', csrfToken: 'one' };
  client.setQueryData(sessionModule.sessionQuery.queryKey, session);
  router = makeRouter();
  calls.length = 0;
  joinAdviceReads.length = 0;
  membershipActionCalls.length = 0;
  membershipAction = async () => ({ outcome: 'accepted', workflowId: 'membership-visit' });
  boardRead = async () => ({ status: 200, data: { items: [], next: null } });
  joinAdvice = { state: 'current', allowed: true };
  visitLocale = 'en';
});
afterAll(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  await settle(() => root.unmount());
  client.cancelQueries();
  client.clear();
  releaseRealmPageSessionSource(client);
  releaseRealmMembershipLifetime(client);
  releasePublicationSessionSource(client);
  host.remove();
  await window.happyDOM.close();
  overwriteGetLocale(originalGetLocale);
  mock.module('@rezics/ui/menu', () => menuLib);
  mock.restore();
  for (const [key, value] of previous) {
    if (value) Object.defineProperty(globalThis, key, value);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('one typed native page renders 0/1/6/12 works and explicit nonmember advice without per-cover reads', async () => {
  for (const count of [0, 1, 6, 12]) {
    native = fixture(count);
    native.publications.next = null;
    native.boards.next = null;
    await paint(await readNativeRealmHome(operations, input));
    expect(calls.splice(0)).toEqual(['home']);
    expect(host.textContent).toContain('Native Realm');
    expect(host.textContent).toContain(m.realm_join());
    expect(
      [...host.querySelectorAll('h2')].filter((heading) => heading.textContent === m.realm_catalogue_heading()),
    ).toHaveLength(1);
    expect(host.textContent).toContain(m.realm_catalogue_works_heading());
    expect(host.querySelector('[data-slot="realm-membership"]')).not.toBeNull();
    expect(host.querySelectorAll('a[href*="?realm="]')).toHaveLength(count);
    expect(host.textContent).not.toContain(m.rw_realm_manage());
    if (!count) expect(host.textContent).toContain(m.realm_published_empty());
  }
});

test('discussion moderation and Insights require the exact publication-place report operation', async () => {
  const realm = { kind: 'realm' as const, id: id(1) };
  for (const [action, operation, admitted] of [
    ['realm:manage', 'publication_place.reports', false],
    ['moderation:read_reports', 'realm.reports', false],
    ['moderation:read_reports', 'publication_place.reports', true],
  ] as const) {
    const kernel = createKernelClient('https://kernel.test', {
      fetch: async () =>
        Response.json({
          resources: [
            {
              type: 'community.realm',
              id: realm.id,
              viewerActions: [{ action, operations: [operation] }],
            },
          ],
        }),
    });
    const advice = await queueAdmission.readCommunityModerationAdvice(kernel, 'Bearer moderator', [realm]);
    expect(advice.discussionRealmId).toBe(admitted ? realm.id : undefined);
    expect(advice.targets).toEqual(operation === 'realm.reports' ? [realm] : []);
    expect(advice.banRealmId).toBeNull();
  }
});

test('Realm Home offers only the report scope admitted for its promoted signed-in reader', async () => {
  const sessionKey = keepSessionInCache();
  const readerOrigin = { subject: session.subject, csrfFingerprint: await privateReaderFingerprint(session.csrfToken) };
  const advice = mock(async ({ data }: Parameters<typeof originalQueueTargets>[0]) => ({
    readerOrigin,
    targets: data.filter((target) => target.kind === 'realm'),
    banRealmId: null,
  }));
  loadQueueTargets = advice;
  try {
    native = fixture(0, 'anonymous');
    const anonymousPage = await readNativeRealmHome(operations, { ...input, credentialMode: 'anonymous' });
    const anonymous = captureRealmPageAdmission(client, { target, locale: 'en', credentialMode: 'anonymous' });
    await paint(anonymousPage, operations, bindRealmPageResult(anonymousPage, anonymous, { kind: 'anonymous' })!);
    expect(controls()).not.toContain(m.rw_realm_manage());
    expect(advice).not.toHaveBeenCalled();

    native = fixture(0, 'none');
    const signedInPage = await readNativeRealmHome(operations, input);
    const signedIn = bindRealmPageResult(signedInPage, capture(), { kind: 'signed-in', subject: session.subject })!;
    await paint(signedInPage, operations, signedIn);
    expect(advice).toHaveBeenCalledTimes(1);
    expect(advice.mock.calls[0]?.[0].data).toEqual([{ kind: 'realm', id: id(1) }]);
    const moderation = [...host.querySelectorAll('a')].find((link) => link.textContent === m.rw_realm_moderation());
    expect(new URL(moderation!.href).searchParams.get('section')).toBe('moderation');
    expect(controls()).not.toContain(m.rw_realm_manage());
    await paint(signedInPage, operations, signedIn, false, 'moderation');
    const reports = [...host.querySelectorAll('a')].find(
      (link) => link.textContent === m.moderation_scope_realm_reports(),
    );
    expect(reports).toBeDefined();
    expect(new URL(reports!.href).pathname).toMatch(/\/moderation\/workbench$/);
    expect(new URL(reports!.href).searchParams.get('scope')).toBe('realm');
    expect(new URL(reports!.href).searchParams.get('container')).toBe(id(1));
    expect(controls()).not.toContain(m.rw_realm_manage());
    await settle(() => client.setQueryData(sessionKey, { state: 'signed-out' }));
    expect(controls()).not.toContain(m.moderation_scope_realm_reports());
  } finally {
    loadQueueTargets = originalQueueTargets;
  }
});

test('a Realm moderator without manage or report advice can open current ban review and reopen it after closing', async () => {
  const sessionKey = keepSessionInCache();
  native = fixture(0, 'none');
  const page = await readNativeRealmHome(operations, input);
  expect(page.realm?.nativeObservation?.actions.manage).toBe('denied');
  const readerOrigin = { subject: session.subject, csrfFingerprint: await privateReaderFingerprint(session.csrfToken) };
  const authorization = 'Bearer current-moderator';
  const ban = realmBanEpisodeFixture(id(1), {
    accountId: id(37),
    reason: 'Private current restriction',
    actor: null,
    at: '2026-11-01T09:00:00Z',
    expiresAt: null,
  });
  const adviceRequests: Request[] = [];
  const banRequests: Request[] = [];
  let finishReopenedList: ((response: Response) => void) | undefined;
  const moderatorClient = createKernelClient('https://kernel.test', {
    fetch: async (url, init) => {
      const request = new Request(url, init);
      const path = new URL(request.url);
      if (path.pathname === '/v1/viewerActions') {
        adviceRequests.push(request);
        const { resources } = await request.clone().json();
        return Response.json({
          resources: resources.map((resource: { type: string; id: string }) => ({
            ...resource,
            viewerActions:
              resource.type === 'community.realm' ? [{ action: 'realm:ban', operations: ['realm.bans'] }] : [],
          })),
        });
      }
      banRequests.push(request);
      if (banRequests.length === 1) return Response.json({ items: [ban], next: null });
      return new Promise<Response>((resolve) => {
        finishReopenedList = resolve;
      });
    },
  });
  const open = () => [...host.querySelectorAll('a')].find((link) => link.textContent === m.realm_bans_heading());
  loadQueueTargets = async ({ data }) => ({
    readerOrigin,
    ...(await queueAdmission.readCommunityModerationAdvice(moderatorClient, authorization, data)),
  });
  const originalReadRealmBans = readRealmBans;
  readRealmBans = ({ data }) =>
    loadRealmBans(moderatorClient, new Request('https://site.test/action', { headers: { authorization } }), {}, data);
  mountRealmBans = true;
  try {
    const admission = bindRealmPageResult(page, capture(), { kind: 'signed-in', subject: session.subject })!;
    await paint(page, operations, admission);
    expect(adviceRequests).toHaveLength(1);
    expect(await adviceRequests[0]!.json()).toEqual({
      resources: [{ type: 'community.realm', id: id(1) }],
    });
    expect(adviceRequests[0]!.headers.get('authorization')).toBe(authorization);
    expect(banRequests).toHaveLength(0);
    expect(open()).toBeDefined();
    await paint(page, operations, admission, false, 'bans');
    await settle(() => {});
    expect(host.textContent).toContain(ban.reason);
    expect(controls()).toContain(m.realm_bans_unban());
    expect(controls()).not.toContain(m.moderation_scope_realm_reports());
    expect(controls()).not.toContain(m.rw_realm_manage());
    expect(banRequests).toHaveLength(1);

    await paint(page, operations, admission);
    expect(host.textContent).not.toContain(ban.reason);
    expect(new URL(open()!.href).searchParams.get('section')).toBe('bans');
    await paint(page, operations, admission, false, 'bans');
    await settle(() => {});
    expect(adviceRequests).toHaveLength(4);
    expect(banRequests.map((request) => [request.method, request.url, request.headers.get('authorization')])).toEqual(
      Array.from({ length: 2 }, () => ['GET', `https://kernel.test/v1/realms/${id(1)}/bans?limit=20`, authorization]),
    );
    expect(finishReopenedList).toBeDefined();

    await settle(() => client.setQueryData(sessionKey, { ...session, subject: 'later-reader' }));
    await settle(() => finishReopenedList!(Response.json({ items: [ban], next: null })));
    expect(open()).toBeUndefined();
    expect(host.textContent).not.toContain(ban.reason);
    expect(controls()).not.toContain(m.realm_bans_unban());
  } finally {
    mountRealmBans = false;
    readRealmBans = originalReadRealmBans;
    loadQueueTargets = originalQueueTargets;
  }
});

test('Realm ban advice for a different reader cannot reveal a management entry', async () => {
  keepSessionInCache();
  native = fixture(0, 'none');
  const page = await readNativeRealmHome(operations, input);
  const advice = mock(async () => ({
    readerOrigin: { subject: 'other-reader', csrfFingerprint: await privateReaderFingerprint(session.csrfToken) },
    targets: [],
    banRealmId: id(1),
  }));
  loadQueueTargets = advice;
  try {
    const admission = bindRealmPageResult(page, capture(), { kind: 'signed-in', subject: session.subject })!;
    await paint(page, operations, admission);
    expect(advice).toHaveBeenCalledTimes(1);
    expect(controls()).not.toContain(m.rw_realm_manage());
  } finally {
    loadQueueTargets = originalQueueTargets;
  }
});

test('unavailable, refused and empty Realm advice never hide public reading or invent a join control', async () => {
  native = fixture(0, 'none');
  native.publications.next = null;
  joinAdvice = { state: 'unavailable' };
  await paint(await readNativeRealmHome(operations, input));
  expect(joinAdviceReads).toEqual([id(1)]);
  expect(host.textContent).toContain('Native Realm');
  expect(host.textContent).toContain(m.realm_membership_unavailable());
  expect(host.textContent).toContain(m.realm_membership_retry());
  expect(controls()).not.toContain(m.realm_join());

  joinAdvice = { state: 'refused' };
  await paint(await readNativeRealmHome(operations, input));
  expect(host.textContent).toContain(m.realm_membership_advice_refused());
  expect(controls()).not.toContain(m.realm_join());
  expect(host.querySelector('a[href*="auth/sign-in"]')).toBeNull();

  joinAdvice = { state: 'current', allowed: false };
  await paint(await readNativeRealmHome(operations, input));
  expect(host.textContent).toContain(m.rw_realm_public_join_denied());
  expect(host.textContent).not.toContain(m.realm_native_access_denied());
  expect(controls()).not.toContain(m.realm_join());
  expect(host.textContent).toContain(m.realm_published_empty());
});

test('native sparse continuation retries the same board cursor and leaves publication continuation independent', async () => {
  native = fixture(0);
  const page = await readNativeRealmHome(operations, input);
  let attempt = 0;
  boardRead = async () =>
    ++attempt === 1 ? { status: 503 } : { status: 200, data: { items: [], next: 'boards-two' } };
  await paint(page);
  const button = () =>
    host.querySelector('#realm-boards-heading')!.closest('section')!.querySelector<HTMLButtonElement>('button')!;
  await settle(() => {
    button().focus();
    button().click();
  });
  expect(button().textContent).toBe(m.realm_shelf_retry());
  await settle(() => button().click());
  expect(document.activeElement?.id).toBe('realm-boards-heading');
  expect(calls).toEqual(['home', 'boards:boards-one', 'boards:boards-one']);
  const shelf = nativeRealmHomeShelves(operations, input);
  expect(await shelf.publications({ cursor: 'publications-one' })).toEqual({
    kind: 'page',
    items: [],
    next: null,
    unavailable: 0,
  });
  expect(calls.at(-1)).toBe('publications:publications-one');
});

test('a social Realm keeps the feed and management without mounting catalogue or category reads', async () => {
  const configured = fixture(0, 'member', { manage: true });
  const social: NativeRealmHomePage = {
    ...configured,
    realm: { ...configured.realm, contextId: null },
    presentation: { ...configured.presentation, contextId: null },
    publications: { items: [], next: null },
    discussions: { state: 'current', complete: true, pinRevision: '0', threads: [] },
  };
  const source = { ...operations, home: async () => ({ status: 200, data: social }) };
  const path = '/en/realms/by-address/realm';
  for (const suffix of [
    '',
    '?view=categories',
    '?view=catalogue',
    '?view=publications',
    '?node=characters&cursor=stale',
  ]) {
    router.history.push(path + suffix);
    await router.load();
    const page = await readNativeRealmHome(source, input);
    await paint(page, source, undefined, true);
    if (!suffix) {
      expect(host.querySelector('[data-slot="realm-discussion-feed"]')).not.toBeNull();
      expect(host.querySelector(`a[href*="/discussions/new/${id(1)}"]`)).not.toBeNull();
      expect(host.querySelector('[data-entry="overview"]')).not.toBeNull();
    } else {
      expect(host.textContent).toContain(m.realm_catalogue_not_configured());
      expect(host.querySelector('a[href*="section=settings"]')).not.toBeNull();
    }
    expect(
      host.querySelector('a[href*="view=categories"], a[href*="view=publications"], a[href*="view=catalogue"]'),
    ).toBeNull();
    expect(
      host.querySelector('#realm-published-heading, #realm-catalogue-works, #realm-characters-heading'),
    ).toBeNull();
  }
  expect(calls).toEqual([]);
  expect(new Set(followTargets)).toEqual(new Set([id(1)]));
});

test('Characters continue through a sparse category page and open Discussion with the supplying window as the return', async () => {
  const page = await readNativeRealmHome(operations, input);
  page.realm!.boards.push({ id: id(80), title: 'Existing Board', purpose: 'discussion', visibility: 'published' });
  const character = fixture(1).publications.items[0]!;
  character.summary = {
    ...character.summary,
    type: 'wd:Q95074',
    types: ['wd:Q95074'],
    label: { value: 'Adopted character', language: 'en' },
  };
  const identity = { id: id(55), key: 'characters' } as const;
  const reads: { realmId: string; cursor?: string; category?: string }[] = [];
  const source: NativeRealmHomeOperations = {
    ...operations,
    publicationShelf: async (input) => {
      reads.push(input);
      return {
        status: 200,
        data: input.cursor
          ? { items: [character], next: null, category: identity }
          : { items: [], next: 'continue-characters', category: identity },
      };
    },
  };
  router.history.push('/en/realms/by-address/realm?view=categories');
  await router.load();
  await paint(page, source, undefined, true);
  const category = host.querySelector('[data-slot="realm-community-characters"]')!;
  expect(category).not.toBeNull();
  expect(host.querySelector('[data-slot="realm-community-boards"]')).toBeNull();
  expect(host.textContent).not.toContain('Existing Board');
  expect(category.textContent).toContain(m.character_person_page_empty());
  expect(followTargets).toContain(identity.id);
  expect(reads).toMatchObject([{ realmId: id(1), category: 'characters' }]);

  await settle(() => category.querySelector('button')!.click());
  expect(reads).toMatchObject([
    { realmId: id(1), category: 'characters' },
    { realmId: id(1), category: 'characters', cursor: 'continue-characters' },
  ]);
  const link = category.querySelector<HTMLAnchorElement>('a[href*="/discussion"]')!;
  const destination = new URL(link.href);
  expect(destination.pathname).toBe(`/en/subjects/${character.summary.id}/adopted-character/discussion`);
  expect(destination.searchParams.get('realm')).toBe(id(1));
  const back = destination.searchParams.get('via')!;
  expect(back).toBe(
    `/en/realms/by-address/realm?node=characters&cursor=continue-characters#realm-character-${character.summary.id}`,
  );
  await act(async () => {
    router.history.push(back);
    await router.load();
  });
  await settle(() => {});
  expect(reads.at(-1)).toMatchObject({ realmId: id(1), category: 'characters', cursor: 'continue-characters' });
  expect(document.activeElement?.id).toBe(`realm-character-${character.summary.id}`);
});

test('presentation replacement and credential, account or reader retirement discard pending rows and private presentation', async () => {
  for (const replacement of ['presentation', 'credential', 'account', 'reader', 'locale']) {
    native = fixture();
    native.presentation.description = native.realm.summary = 'Original presentation';
    const page = await readNativeRealmHome(operations, input);
    const late = Promise.withResolvers<Awaited<ReturnType<NativeRealmHomeOperations['boardShelf']>>>();
    boardRead = () => late.promise;
    await paint(page);
    await settle(() =>
      host
        .querySelector('#realm-boards-heading')!
        .closest('section')!
        .querySelector<HTMLButtonElement>('button')!
        .click(),
    );
    if (replacement === 'presentation') {
      native = fixture(0);
      native.presentation.description = native.realm.summary = 'Replacement presentation';
      await paint(await readNativeRealmHome(operations, input));
    } else {
      if (replacement === 'credential') session = { ...session, csrfToken: 'two' };
      if (replacement === 'account') session = { ...session, subject: 'replacement-reader' };
      if (replacement === 'locale') visitLocale = 'ja';
      await paint(page, replacement === 'reader' ? { ...operations } : operations);
    }
    await settle(() =>
      late.resolve({
        status: 200,
        data: {
          items: [
            {
              id: id(80),
              realmId: id(1),
              title: 'Late board',
              purpose: 'discussion',
              visibility: 'published',
              availability: 'available',
            },
          ],
          next: null,
        },
      }),
    );
    expect(host.textContent, replacement).not.toContain('Late board');
    expect(host.textContent).not.toContain('Original presentation');
    if (replacement !== 'presentation') {
      session = { state: 'signed-in', subject: 'reader', csrfToken: 'one' };
      visitLocale = 'en';
      await paint(page);
      expect(host.textContent).toBe('');
      await paint(await readNativeRealmHome(operations, input));
      expect(host.textContent).toContain('Original presentation');
    }
  }
});

test('anonymous advice remains localized and a missing or replaced carrier never becomes a home', async () => {
  for (const locale of locales) {
    visitLocale = locale;
    session = { state: 'signed-out', subject: '', csrfToken: '' };
    native = fixture(0, 'anonymous');
    await paint(await readNativeRealmHome(operations, input));
    expect(host.textContent).not.toContain(m.realm_sign_in_to_join());
    const join = host.querySelector('[data-native-advice] button[aria-haspopup="dialog"]');
    expect(join?.textContent).toBe(m.realm_join());
    expect(join?.className).toContain('min-h-11');
  }
  native = fixture();
  native.space.realmId = null;
  await expect(readNativeRealmHome(operations, input)).rejects.toThrow('Realm home source changed');
  await expect(
    readNativeRealmHome({ ...operations, home: async () => ({ status: 404 }) }, input),
  ).rejects.toBeDefined();
});

test('member actions use current native advice while denied participation and orphaned authority stay distinct', async () => {
  native = fixture(0, 'member', { manage: true });
  await paint(await readNativeRealmHome(operations, input));
  expect(host.textContent).toContain(m.realm_joined());
  expect(host.textContent).toContain(m.rw_realm_manage());
  expect(controls()).not.toContain(m.realm_join());

  native = fixture(0, 'none', { participation: 'denied' });
  await paint(await readNativeRealmHome(operations, input));
  expect(host.textContent).toContain(m.realm_native_access_denied());
  expect(controls()).not.toContain(m.realm_join());
  expect(controls()).not.toContain(m.realm_leave());

  native = fixture(0, 'none', { visibility: 'protected' });
  await paint(await readNativeRealmHome(operations, input));
  expect(host.textContent).toContain(m.realm_protected_admission());
  expect(controls()).not.toContain(m.realm_join());
  expect(host.querySelector('a[href*="auth/sign-in"]')).toBeNull();

  native = fixture(0, 'none', { orphaned: true });
  const orphaned = await readNativeRealmHome(operations, input);
  expect(orphaned.realm?.continuity?.governanceReadOnly).toBe(true);
  expect(orphaned.realm?.nativeObservation?.actions.manage).toBe('orphaned');
});

test.each([true, false])(
  'Space Home offers contextual Check-in inside More actions (reports configured: %s)',
  async (reports) => {
    keepSessionInCache();
    async function paintHome(viewer: FixtureViewer) {
      native = fixture(0, viewer);
      const page = await readNativeRealmHome(operations, input);
      if (reports) page.reportVerification = { sitekey: 'fixture', scriptUrl: 'https://turnstile.test/fixture.js' };
      const admission = bindRealmPageResult(page, capture(), { kind: 'signed-in', subject: session.subject })!;
      await paint(page, operations, admission, true);
    }
    const checkIn = () => document.querySelector<HTMLAnchorElement>('a[href*="/check-in?space="]');
    const trigger = () =>
      host.querySelector<HTMLButtonElement>(
        `[data-slot="community-home-actions"] button[aria-label="${m.report_more()}"]`,
      );

    await paintHome('member');
    expect(host.textContent).toContain('Carrying Space');
    expect(checkIn()).toBeNull();
    expect(trigger()).not.toBeNull();
    async function openSpaceActions() {
      menuOpenings.length = 0;
      await act(async () => {
        trigger()!.focus();
        trigger()!.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      });
      const openedMenu = menuOpenings.at(-1);
      expect(openedMenu?.title).toBe(m.report_more());
      return openedMenu?.entries;
    }
    const entries = await openSpaceActions();
    expect(entries).toContainEqual(
      expect.objectContaining({
        type: 'link',
        label: m.checkin_title(),
        href: `/en/check-in?space=${input.spaceId}`,
      }),
    );
    const labels = entries?.flatMap((entry) => ('label' in entry ? [entry.label] : []));
    expect(labels?.[0]).toBe(m.report_copy());
    if (reports) {
      expect(labels).not.toContain(m.report_space_title());
      expect(labels?.at(-1)).toBe(m.report_realm_title());
    }

    await settle(() => document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await paintHome('none');
    expect(checkIn()).toBeNull();
    expect(trigger()).not.toBeNull();
    expect(await openSpaceActions()).not.toContainEqual(expect.objectContaining({ label: m.checkin_title() }));
  },
);

test('route admission retires native media and pending shelves on nested source replacement', async () => {
  for (const replacement of ['presentation', 'observation', 'lifecycle', 'page', 'head', 'selection', 'advice']) {
    client.setQueryData(sessionModule.sessionQuery.queryKey, session);
    const original = capture();
    native = fixture();
    native.presentation.banner = {
      state: 'available',
      value: {
        id: id(90),
        containerId: id(1),
        digest: 'a'.repeat(64),
        width: 1200,
        height: 200,
        variants: [{ format: 'webp', width: 1200, height: 200 }],
        placeholder: null,
        focalPoint: null,
        credit: null,
      },
    };
    native.realm.presentation!.bannerMediaId = id(90);
    const page = await readNativeRealmHome(operations, input);
    const admission = bindRealmPageResult(page, original, { kind: 'signed-in', subject: session.subject })!;
    const late = Promise.withResolvers<Awaited<ReturnType<NativeRealmHomeOperations['boardShelf']>>>();
    boardRead = () => late.promise;
    await paint(page, operations, admission);
    expect(host.querySelector('[data-slot="community-banner-image"]')).not.toBeNull();
    await settle(() =>
      host.querySelector('#realm-boards-heading')!.closest('section')!.querySelector('button')!.click(),
    );
    const realm = { ...page.realm! };
    if (replacement === 'presentation') page.realm!.presentation = { state: 'unavailable', value: null };
    if (replacement === 'observation') page.realm!.nativeObservation = { ...page.realm!.nativeObservation! };
    if (replacement === 'lifecycle') page.realm!.continuity = { ...page.realm!.continuity!, governanceReadOnly: true };
    if (replacement === 'head') page.realm!.nativeSource!.space.headRevisionId = id(91);
    if (replacement === 'selection') page.realm!.nativeSource!.realm.presentation!.bannerMediaId = id(91);
    if (replacement === 'advice') page.realm!.nativeObservation!.actions.manage = 'admitted';
    await paint(replacement === 'page' ? { ...page } : page, operations, admission);
    await settle(() => late.resolve({ status: 200, data: { items: [], next: 'late-cursor' } }));
    expect(host.textContent).toBe('');
    expect(host.querySelector('img')).toBeNull();
    Object.assign(page.realm!, realm);
    await paint(page, operations, admission);
    expect(host.textContent).toBe('');
    await settle(() => root.unmount());
    root = createRoot(host);
  }
});

test('standalone visits cannot lose native advice or reuse shelves on a fresh response', async () => {
  await paint(await readNativeRealmHome(operations, input));
  expect(host.querySelectorAll('a[href*="?realm="]')).toHaveLength(1);
  native = fixture(0);
  native.boards.next = native.publications.next = null;
  const page = await readNativeRealmHome(operations, input);
  await paint(page);
  expect(host.querySelectorAll('a[href*="?realm="]')).toHaveLength(0);
  expect(host.textContent).toContain(m.realm_published_empty());
  const observation = page.realm!.nativeObservation!;
  delete page.realm!.nativeObservation;
  await paint(page);
  expect(host.textContent).toBe('');
  page.realm!.nativeObservation = observation;
  await paint(page);
  expect(host.textContent).toBe('');
  await paint(await readNativeRealmHome(operations, input));
  expect(host.querySelectorAll('a[href*="?realm="]')).toHaveLength(0);
  expect(host.textContent).toContain(m.realm_published_empty());
});

test('native presentation cannot disclose a different selected rules revision or media', async () => {
  native = fixture();
  native.presentation.avatar = {
    state: 'available',
    value: image,
  };
  await expect(readNativeRealmHome(operations, input)).rejects.toThrow('Realm home presentation changed');
  native.presentation.avatar = { state: 'none', value: null };
  native.presentation.rules = available.rules;
  native.realm.presentation!.rules = { postId: available.presentation.rules!.postId, revisionId: id(93) };
  await expect(readNativeRealmHome(operations, input)).rejects.toThrow('Realm home presentation changed');
});

test('late initial native home cannot bind to a retired route observation', async () => {
  client.setQueryData(sessionModule.sessionQuery.queryKey, session);
  const original = capture();
  const late = Promise.withResolvers<Awaited<ReturnType<NativeRealmHomeOperations['home']>>>();
  const pending = readNativeRealmHome({ ...operations, home: () => late.promise }, input);
  client.setQueryData(sessionModule.sessionQuery.queryKey, { ...session, csrfToken: 'replacement' });
  late.resolve({ status: 200, data: fixture() });
  const page = await pending;
  expect(bindRealmPageResult(page, original, { kind: 'signed-in', subject: session.subject })).toBeNull();
  expect(host.textContent).toBe('');
});

test.each(['en', 'zh-Hant', 'ja'] as const)(
  'the mounted Board seam preserves the %s supplying shelf through thread return',
  async (locale) => {
    visitLocale = locale;
    native = fixture(0);
    client.setQueryData(sessionModule.sessionQuery.queryKey, session);
    const page = await readNativeRealmHome(operations, input);
    const realm = page.realm!;
    const restored: (string | undefined)[] = [];
    const returnTo = `/${locale}/realms/by-address/realm?node=boards&cursor=selected-window`;
    await settle(() =>
      root.render(
        <Frame.Provider
          value={
            <RealmShelf
              realm={realm}
              returnTo={returnTo}
              transport={{
                publications: async () => ({ kind: 'page', items: [], next: null, unavailable: 0 }),
                change: async () => ({ kind: 'denied' }),
                boards: async ({ cursor }) => {
                  restored.push(cursor);
                  return {
                    kind: 'page',
                    items: [
                      {
                        id: id(80),
                        title: 'Supplied Board',
                        description: 'Independent description',
                        purpose: 'discussion',
                        visibility: 'published',
                        recent: {
                          state: 'current',
                          complete: true,
                          threads: [
                            {
                              id: id(81),
                              title: 'Ordinary thread',
                              comments: { state: 'current', kind: 'exact', value: 1 },
                            },
                            {
                              id: id(84),
                              title: 'Popular thread',
                              comments: { state: 'current', kind: 'lower-bound', value: 5 },
                            },
                            {
                              id: id(85),
                              title: 'Unknown replies thread',
                              comments: { state: 'unavailable' },
                            },
                            {
                              id: id(86),
                              title: 'Beyond recent prefix',
                              comments: { state: 'current', kind: 'exact', value: 99 },
                            },
                          ],
                        },
                      },
                      {
                        id: id(82),
                        title: 'Quiet Board',
                        purpose: 'discussion',
                        visibility: 'protected',
                        recent: { state: 'current', complete: true, threads: [] },
                      },
                      {
                        id: id(83),
                        title: 'Unavailable Board',
                        purpose: 'discussion',
                        visibility: 'draft',
                        recent: { state: 'unavailable' },
                      },
                    ],
                    next: null,
                    unavailable: 0,
                  };
                },
              }}
            />
          }
        >
          <QueryClientProvider client={client}>
            <RouterProvider router={router} />
          </QueryClientProvider>
        </Frame.Provider>,
      ),
    );
    await settle(() => {});
    expect(restored).toEqual(['selected-window']);
    const section = host.querySelector('[data-slot="realm-community-boards"]')!;
    const boardLinks = [...section.querySelectorAll<HTMLAnchorElement>('[data-slot="realm-board-link"]')];
    expect(boardLinks.map((item) => item.textContent)).toEqual(['Supplied Board', 'Quiet Board', 'Unavailable Board']);
    const link = boardLinks[0]!;
    expect(link.textContent).toBe('Supplied Board');
    expect(link.closest('h3')).not.toBeNull();
    expect(link.textContent).not.toContain('Independent description');
    expect(link.className).not.toContain('absolute');
    expect(section.querySelectorAll('a')).toHaveLength(9);
    const recent = section.querySelector<HTMLAnchorElement>('[data-content-item-link="realm-board-recent-link"]')!;
    expect(recent.textContent).toBe('Ordinary thread');
    const comments = [...section.querySelectorAll('[data-slot="community-activity"]')];
    expect(comments.map((link) => link.textContent)).toEqual(['1', '5+', '']);
    expect(comments.map((link) => new URL((link as HTMLAnchorElement).href).hash)).toEqual(
      Array.from({ length: 3 }, () => '#thread-posts-heading'),
    );
    expect(section.querySelectorAll('[data-content-item-link="realm-board-recent-link"]')).toHaveLength(3);
    expect(section.textContent).not.toContain('Beyond recent prefix');
    expect(section.querySelector('[data-slot="realm-board-recent-empty"]')?.textContent).toBe(
      m.realm_board_recent_empty(),
    );
    expect(section.querySelector('[data-slot="realm-board-recent-unavailable"]')?.textContent).toBe(
      m.realm_board_recent_unavailable(),
    );
    const destination = new URL(link.href, 'https://site.test');
    expect(destination.pathname).toBe(`/${locale}/audiences/${id(80)}`);
    expect(destination.searchParams.get('returnTo')).toBe(`${returnTo}#realm-board-${id(80)}`);
    const thread = new URL(
      threadLocation(
        locale,
        { id: id(81), title: 'Ordinary thread' },
        undefined,
        undefined,
        undefined,
        link.getAttribute('href')!,
      ),
      'https://site.test',
    );
    expect(new URL(recent.href, 'https://site.test').href).toBe(thread.href);
    const backToBoard = admittedBoardReturn(thread.searchParams.get('boardReturn'))!;
    expect(backToBoard).toBe(link.getAttribute('href')!);
    expect(
      boardSearch(Object.fromEntries(new URL(backToBoard, 'https://site.test').searchParams), locale).returnTo,
    ).toBe(`${returnTo}#realm-board-${id(80)}`);
    expect(document.activeElement?.id).toBe('realm-boards-heading');
  },
);

test('acknowledged native membership refresh keeps the selected Board visit current through thread return', async () => {
  visitLocale = 'en';
  router.history.push('/en/realms/by-address/realm?node=boards&cursor=selected-window');
  await router.load();
  native = fixture(0, 'none');
  native.presentation.members = { state: 'current', count: 7, version: 'members-7' };
  const shelfCursorReads: string[] = [];
  boardRead = async ({ cursor }) => {
    shelfCursorReads.push(cursor ?? '');
    return {
      status: 200,
      data: {
        items: [
          {
            id: id(80),
            realmId: id(1),
            route: 1,
            visibility: 'published',
            securityRevision: '1',
            createdAt: '2026-10-01T00:00:00Z',
            title: 'Supplied Board',
            purpose: 'discussion',
            availability: 'available',
            recent: {
              state: 'current',
              complete: true,
              threads: [
                {
                  thread: { id: id(81), title: 'Ordinary thread' },
                  target: { kind: 'thread', id: id(81), boardId: id(80) },
                  comments: {
                    state: 'current',
                    cohort: 'public',
                    count: { kind: 'exact', value: 1 },
                    lastActivityAt: '2026-11-01T00:00:00Z',
                    source: { epoch: 1, position: '16' },
                  },
                },
              ],
            },
          },
        ],
        next: null,
      },
    };
  };
  client.setQueryData(sessionModule.sessionQuery.queryKey, session);
  const initialRead = capture();
  const initialPage = await readNativeRealmHome(operations, input);
  const initialAdmission = bindRealmPageResult(initialPage, initialRead, {
    kind: 'signed-in',
    subject: session.subject,
  })!;
  await paint(initialPage, operations, initialAdmission);
  await settle(() => {});
  expect(shelfCursorReads).toEqual(['selected-window']);
  expect(host.querySelector('[data-slot="realm-community-boards"]')).not.toBeNull();

  const join = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.textContent === m.realm_join(),
  )!;
  await settle(() => {
    join.focus();
    join.click();
  });
  await settle(() => {});
  expect(membershipActionCalls).toEqual([`${id(1)}:join`]);
  expect(host.textContent).toContain(m.realm_membership_command_uncertain());

  native = fixture(0, 'member');
  native.presentation.members = { state: 'current', count: 7, version: 'members-7' };
  const refreshedPage = await readNativeRealmHome(operations, input);
  await paint(refreshedPage, operations, initialAdmission);
  await settle(() => {});
  await settle(() => {});

  expect(membershipActionCalls).toEqual([`${id(1)}:join`]);
  expect(host.querySelector('[data-slot="realm-membership"]')?.getAttribute('data-member-state')).toBe('member');
  expect(host.querySelector('[data-slot="community-members"]')?.textContent).toBe(
    m.board_community_members({ count: 7 }),
  );
  expect(host.textContent).not.toContain(m.realm_membership_command_uncertain());
  expect(document.activeElement?.id).toBe('realm-boards-heading');
  await settle(() => {});
  await settle(() => {});
  expect(shelfCursorReads).toEqual(['selected-window', 'selected-window']);
  const section = host.querySelector('[data-slot="realm-community-boards"]')!;
  const boardLink = section.querySelector<HTMLAnchorElement>('[data-slot="realm-board-link"]')!;
  const realmReturn = new URL(boardLink.href, 'https://site.test').searchParams.get('returnTo');
  expect(realmReturn).toBe(`/en/realms/by-address/realm?node=boards&cursor=selected-window#realm-board-${id(80)}`);
  const threadLink = section.querySelector<HTMLAnchorElement>('[data-content-item-link="realm-board-recent-link"]')!;
  const thread = new URL(threadLink.href, 'https://site.test');
  const boardReturn = admittedBoardReturn(thread.searchParams.get('boardReturn'))!;
  expect(boardReturn).toBe(boardLink.getAttribute('href'));
  expect(boardSearch(Object.fromEntries(new URL(boardReturn, 'https://site.test').searchParams), 'en').returnTo).toBe(
    realmReturn,
  );
});

test('installed Home and Board shelf mappings retain native recent and Board visibility fields', async () => {
  native = fixture(0);
  native.boards = {
    items: [
      {
        id: id(80),
        realmId: id(1),
        route: 1,
        securityRevision: '1',
        createdAt: '2026-10-01T00:00:00Z',
        title: 'Supplied Board',
        purpose: 'discussion',
        visibility: 'protected',
        availability: 'available',
        recent: {
          state: 'current',
          complete: true,
          threads: [
            {
              thread: { id: id(81), title: 'Ordinary thread' },
              target: { kind: 'thread', id: id(81), boardId: id(80) },
              comments: {
                state: 'current',
                cohort: 'public',
                count: { kind: 'exact', value: 1 },
                lastActivityAt: '2026-11-01T00:00:00Z',
                source: { epoch: 1, position: '16' },
              },
            },
          ],
        },
      },
    ],
    next: null,
  };
  const page = await readNativeRealmHome(operations, input);
  expect(page.realm!.boards).toEqual([
    {
      id: id(80),
      title: 'Supplied Board',
      purpose: 'discussion',
      visibility: 'protected',
      recent: {
        state: 'current',
        complete: true,
        threads: [{ id: id(81), title: 'Ordinary thread', comments: { state: 'current', kind: 'exact', value: 1 } }],
      },
    },
  ]);

  const shelf = nativeRealmHomeShelves(
    {
      ...operations,
      boardShelf: async ({ cursor }) => {
        expect(cursor).toBe('boards-next');
        return {
          status: 200,
          data: {
            items: [
              {
                id: id(82),
                realmId: id(1),
                route: 1,
                visibility: 'draft',
                securityRevision: '1',
                createdAt: '2026-10-02T00:00:00Z',
                title: 'Continued Board',
                purpose: 'discussion',
                availability: 'available',
                recent: { state: 'unavailable' },
              },
            ],
            next: null,
          },
        };
      },
    },
    input,
  );
  expect(await shelf.boards({ cursor: 'boards-next' })).toEqual({
    kind: 'page',
    items: [
      {
        id: id(82),
        title: 'Continued Board',
        purpose: 'discussion',
        visibility: 'draft',
        recent: { state: 'unavailable' },
      },
    ],
    next: null,
    unavailable: 0,
  });
});

test('Realm Home receives the native pin generation and keeps older pins above newer discussions', async () => {
  native = fixture(0, 'anonymous');
  const placePolicyId = id(80);
  const opening = (threadId: string, title: string, createdAt: string, pinned: boolean) => ({
    thread: { id: threadId, title, createdAt },
    target: { kind: 'thread' as const, id: threadId, boardId: placePolicyId },
    comments: { state: 'unavailable' as const },
    pinned,
  });
  native.boards.defaultDiscussion = {
    id: placePolicyId,
    realmId: id(1),
    route: 1,
    securityRevision: '1',
    createdAt: '2026-10-01T00:00:00Z',
    title: 'Native Realm',
    purpose: 'discussion',
    visibility: 'published',
    availability: 'available',
    recent: {
      state: 'current',
      complete: true,
      pinRevision: '7',
      threads: [
        opening(id(81), 'Pinned older discussion', '2026-10-02T00:00:00Z', true),
        opening(id(82), 'Newer discussion', '2026-10-03T00:00:00Z', false),
      ],
    },
  } as NonNullable<typeof native.boards.defaultDiscussion>;
  session = { state: 'signed-out', subject: '', csrfToken: '' };
  router.history.push('/en/realms/by-address/realm?view=home');
  await router.load();
  const page = await readNativeRealmHome(operations, input);
  expect(page.realm?.boards.find((row) => row.defaultDiscussion)?.recent).toMatchObject({
    pinRevision: '7',
    threads: [{ id: id(81), pinned: true }, { id: id(82) }],
  });
  await paint(page, operations, undefined, true);
  const links = [...host.querySelectorAll('[data-content-item-link="realm-discussion-link"]')];
  expect(links.map((link) => link.textContent)).toEqual(['Pinned older discussion', 'Newer discussion']);
  expect(host.querySelector('[data-slot="realm-discussion-feed"]')?.textContent).toContain(m.board_pin_badge());
});

test('the initial public native Board link is canonical and recent discussion retains the supplying shelf', async () => {
  native = fixture(1, 'anonymous');
  native.boards.items.push({
    id: id(80),
    realmId: id(1),
    route: 1,
    securityRevision: '1',
    createdAt: '2026-10-01T00:00:00Z',
    title: 'A long community name for patient readers, careful notes, and shared discoveries · Discussion',
    purpose: 'discussion',
    visibility: 'published',
    availability: 'available',
    recent: {
      state: 'current',
      complete: true,
      threads: [
        {
          thread: { id: id(81), title: 'Ordinary thread' },
          target: { kind: 'thread', id: id(81), boardId: id(80) },
          comments: { state: 'unavailable' },
        },
      ],
    },
  });
  session = { state: 'signed-out', subject: '', csrfToken: '' };
  await paint(await readNativeRealmHome(operations, input));

  const board = host.querySelector<HTMLAnchorElement>('[data-slot="realm-board-link"]')!;
  expect(board.textContent).toBe(native.boards.items[0]!.title);
  expect(board.getAttribute('href')).toBe(`/en/audiences/${id(80)}`);
  const recent = host.querySelector<HTMLAnchorElement>('[data-content-item-link="realm-board-recent-link"]')!;
  const boardReturn = new URL(recent.href).searchParams.get('boardReturn')!;
  expect(new URL(boardReturn, recent.origin).searchParams.get('returnTo')).toBe(
    `/en/realms/by-address/realm?node=boards#realm-board-${id(80)}`,
  );
  const navigate = spyOn(window.location, 'assign').mockImplementation(() => {});
  try {
    board.click();
    expect(navigate).toHaveBeenCalledWith(boardReturn);
  } finally {
    navigate.mockRestore();
  }
});

test('an admitted anonymous native Board stays mounted when the initial browser session arrives', async () => {
  session = { state: 'unknown', subject: '', csrfToken: '' };
  client.removeQueries({ queryKey: sessionModule.sessionQuery.queryKey });
  client.getQueryCache().build(client, { queryKey: sessionModule.sessionQuery.queryKey, gcTime: Infinity });
  native = fixture(0, 'anonymous');
  const page = await readNativeRealmHome(operations, { ...input, credentialMode: 'anonymous' });
  page.realm!.boards.push({ id: id(80), title: 'Published Board', purpose: 'discussion', visibility: 'published' });
  const original = captureRealmPageAdmission(client, { target, locale: 'en', credentialMode: 'anonymous' });
  const admission = bindRealmPageResult(page, original, { kind: 'anonymous' })!;
  await paint(page, operations, admission);
  const boardLink = () => host.querySelector('[data-slot="realm-board-link"]');
  expect(boardLink()?.textContent).toBe('Published Board');

  await settle(() => {
    session = { state: 'signed-out', subject: '', csrfToken: '' };
    client.setQueryData(sessionModule.sessionQuery.queryKey, session);
  });
  expect(boardLink()?.textContent).toBe('Published Board');
  expect(boardLink()?.getAttribute('href')).toBe(`/en/audiences/${id(80)}`);

  await settle(() => client.setQueryData(sessionModule.sessionQuery.queryKey, { ...session }));
  expect(boardLink()).toBeNull();
});

test('a banned current reader keeps public shelves and never receives a join control', async () => {
  native = fixture(0, 'none');
  native.boards.next = native.publications.next = null;
  const page = await readNativeRealmHome(operations, input);
  page.realm!.nativeObservation = {
    viewer: { state: 'banned' },
    actions: {
      participate: 'banned',
      join: 'denied',
      leave: 'denied',
      claim: 'unavailable',
      manage: 'denied',
    },
  };
  await paint(page);
  expect(host.textContent).toContain(m.realm_banned());
  expect(controls()).not.toContain(m.realm_join());
  expect(controls()).not.toContain(m.realm_leave());
  expect(host.textContent).toContain(m.realm_published_empty());
  expect(host.querySelector('[data-slot="realm-community-boards"]')).not.toBeNull();
});

test('unrelated query chatter does not remount membership or repeat native advice reads', async () => {
  native = fixture(0, 'none');
  native.boards.next = native.publications.next = null;
  client.setQueryData(sessionModule.sessionQuery.queryKey, session);
  const admission = bindRealmPageResult(await readNativeRealmHome(operations, input), capture(), {
    kind: 'signed-in',
    subject: session.subject,
  })!;
  await paint(await readNativeRealmHome(operations, input), operations, admission);
  const membership = host.querySelector('[data-slot="realm-membership"]');
  expect(membership).not.toBeNull();
  const adviceReads = joinAdviceReads.length;
  for (let n = 0; n < 20; n++) {
    await client.fetchQuery({ queryKey: ['visit-noise', n], queryFn: async () => n, staleTime: 0, gcTime: 0 });
  }
  await settle(() => {});
  expect(host.querySelector('[data-slot="realm-membership"]')).toBe(membership);
  expect(joinAdviceReads.length).toBe(adviceReads);
  expect(membershipActionCalls).toEqual([]);
});
