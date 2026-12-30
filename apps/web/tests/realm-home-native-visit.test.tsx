import { installDomGlobals } from './support/dom-globals.ts';
import { afterAll, afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { act, createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import type { NativeRealmHomeOperations, NativeRealmHomePage } from '../src/community/realm-home-native';
import type { RealmJoinAdvice } from '../src/community/native-operations';
import type { RealmPageData } from '../src/community/realm-page-model';
import { createKernelClient } from '@rezics/client';
import type { RealmPageAdmission } from '../src/community/realm-page-lifetime';
import * as start from '../.storybook/react-start';
import { available, image } from '../src/kernel/fake/community';
import { realmMembershipTestReaders } from './realm-membership-test-fixture';
import { interfaceRealmHome } from '../src/kernel/fake/realm-home-interface';
import type { FollowControlProps } from '../src/library/follow-control';
import { threadLocation } from '../src/threads/thread-href';
import { realmBanEpisodeFixture } from './helpers/realm-ban-episode';

const { Window } = await import('happy-dom');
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
const restoreDomGlobals = installDomGlobals(globals);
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
const realmActions = await import('../src/community/realm-actions');
let readRealmBans = realmActions.readRealmBans;
let joinAdvice: RealmJoinAdvice = { state: 'current', allowed: true };
const joinAdviceReads: string[] = [];
let membershipAction: () => Promise<unknown> = async () => ({ outcome: 'accepted', workflowId: 'membership-visit' });
const membershipActionCalls: string[] = [];
mock.module('../src/community/admissions/transport', () => ({
  readOwnAdmission: async () => ({ kind: 'denied' }),
}));
mock.module('../src/community/realm-membership-actions', () => ({
  readRealmMembership: ({ data }: { data: { realmId: string } }) =>
    realmMembershipTestReaders.readMembership(data.realmId),
  readRealmJoinAdvice: ({ data }: { data: { realmId: string } }) => {
    joinAdviceReads.push(data.realmId);
    return realmMembershipTestReaders.readJoinAdvice(data.realmId);
  },
}));
mock.module('../src/community/realm-actions', () => ({
  ...realmActions,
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
const { RealmPage, useCommunityApplication } = await import('../src/session/community-application');
const { RealmManagement } = await import('../src/community/realm-management/workspace');
type ManagementVisit = { section: 'bans' | 'moderation'; from?: string };
function ModerationWorkspace({ page, search }: { page: RealmPageData; search: ManagementVisit }) {
  const application = useCommunityApplication();
  return <RealmManagement application={application} page={page} search={search} />;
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
const input = { realmId: id(1), languages: ['en'], credentialMode: 'session' as const };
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
    address: 'realm',
    visibility: options.visibility ?? 'public',
    discoverability: options.visibility === 'protected' ? 'hidden' : 'listed',
    joinPolicy: options.visibility === 'protected' ? 'invite_only' : 'open',
    publicDescription: '',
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
    discussions: { state: 'current', threads: [], complete: true, pinRevision: '0' },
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
let publicationRead: NativeRealmHomeOperations['publicationShelf'] = async () => ({
  status: 200,
  data: { items: [], next: null },
});
const operations: NativeRealmHomeOperations = {
  home: async () => {
    calls.push('home');
    return { status: 200, data: native };
  },
  publicationShelf: (input) => {
    calls.push(`publications:${input.cursor}`);
    return publicationRead(input);
  },
};

test('named visits require a fresh matching Home and do not fall back to a different Realm', async () => {
  const paths: string[] = [];
  let status = 503;
  const home = fixture(0, 'anonymous');
  const kernel = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url).pathname;
      paths.push(path);
      expect(request.headers.has('authorization')).toBe(false);
      if (path === '/v1/realmAddresses/realm') return Response.json({ realmId: id(1) });
      return Response.json(status === 200 ? home : { code: 'unavailable' }, { status });
    },
  });
  const request = new Request('https://site.test/en/realms/by-address/realm');
  const read = () =>
    loadRealmPageWithOrigin(kernel, request, {}, { address: 'realm', languages: ['en', 'ja'] }, 'anonymous');
  await expect(read()).rejects.toThrow('Kernel community read failed');
  status = 200;
  home.realm.address = 'replacement';
  await expect(read()).rejects.toMatchObject({ isNotFound: true });
  home.realm.address = 'realm';
  expect((await read()).value.realm.id).toBe(id(1));
  expect(paths).toEqual(
    Array.from({ length: 3 }, () => ['/v1/realmAddresses/realm', `/v1/realms/${id(1)}/home`]).flat(),
  );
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
  const publicationsFirst = await bound.publicationShelf({ realmId: id(1), languages: ['en'], cursor: 'works-raw' });
  const publications = await bound.publicationShelf({
    realmId: id(1),
    languages: ['ja'],
    cursor: 'publications-raw',
    category: 'characters',
  });
  expect([home.status, publicationsFirst.status, publications.status]).toEqual([200, 200, 200]);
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
      path: `/v1/realms/${id(1)}/publicationShelf`,
      languages: ['en'],
      cursor: 'works-raw',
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

test('Home preserves the disclosed primary type independently of type closure order', async () => {
  const home = fixture(1);
  const row = home.publications.items[0]!;
  row.summary.type = 'skos:Concept';
  row.summary.types = ['schema:Thing', 'skos:Concept'];
  const page = await readNativeRealmHome({ ...operations, home: async () => ({ status: 200, data: home }) }, input);
  expect(page.realm.published).toMatchObject([
    { id: row.summary.id, primaryType: 'skos:Concept', types: ['schema:Thing', 'skos:Concept'] },
  ]);
});

test('each Realm category reads exactly its supplying window and admits only the disclosed kind', async () => {
  const calls: URL[] = [];
  let response: unknown;
  const client = createKernelClient('https://kernel.test', {
    fetch: async (request, init) => {
      calls.push(new URL((request instanceof Request ? request : new Request(request, init)).url));
      return Response.json(response);
    },
  });
  const shelves = nativeRealmHomeShelves(bindNativeRealmHomeOperations(client, {}), {
    realmId: id(1),
    languages: ['ja', 'en'],
  });
  const published = fixture(2).publications.items;
  const first = published[0]!;
  const second = published[1]!;
  const work = {
    ...first,
    summary: { ...first.summary, type: 'schema:CreativeWork', types: [] },
  };
  const derived = {
    ...second,
    summary: { ...second.summary, type: 'schema:Movie', types: ['schema:Thing', 'schema:CreativeWork'] },
  };
  const character = { ...first, summary: { ...first.summary, type: 'wd:Q95074', types: ['schema:Thing'] } };
  const concept = { ...first, summary: { ...first.summary, type: 'skos:Concept', types: ['schema:Thing'] } };
  for (const [key, categoryId, items] of [
    ['characters', id(55), [character]],
    ['works', id(56), [derived, work]],
    ['concepts', id(57), [concept]],
  ] as const) {
    const category = { id: categoryId, key };
    const cursor = `${key}-window`;
    response = { category, items, next: 'opaque-next' };
    const page = await shelves.publications({ category: key, cursor });
    expect(page).toMatchObject({
      kind: 'page',
      category,
      items: items.map(({ publication, summary }) => ({
        id: summary.id,
        publicationId: publication.publicationId,
        primaryType: summary.type,
      })),
      next: 'opaque-next',
      unavailable: 0,
    });
    const request = calls.at(-1)!;
    expect(request.pathname).toBe(`/v1/realms/${input.realmId}/publicationShelf`);
    expect(request.searchParams.getAll('category')).toEqual([key]);
    expect(request.searchParams.getAll('languages')).toEqual(['ja', 'en']);
    expect(request.searchParams.getAll('cursor')).toEqual([cursor]);
  }
  expect(calls).toHaveLength(3);

  const category = { id: id(56), key: 'works' };
  const misleading = { ...first, summary: { ...first.summary, creativeWork: true } };
  for (const invalid of [
    { items: [] },
    { category: { ...category, key: 'concepts' }, items: [] },
    { category: { ...category, id: 'not-a-category-id' }, items: [work] },
    { category, items: [derived, misleading] },
    { category, items: [{ ...work, publication: { ...work.publication, realmId: id(2) } }] },
    { category, items: [{ ...work, publication: { ...work.publication, verdict: 'withdraw' } }] },
    { category, items: [{ ...work, publication: { ...work.publication, subjectId: id(3) } }] },
  ]) {
    response = { ...invalid, next: 'must-not-escape' };
    expect(await shelves.publications({ category: 'works' })).toEqual({ kind: 'unavailable' });
  }
  for (const key of ['characters', 'concepts'] as const) {
    const indirect = { ...first, summary: { ...first.summary, types: ['wd:Q95074', 'skos:Concept'] } };
    response = { category: { id: id(55), key }, items: [indirect], next: null };
    expect(await shelves.publications({ category: key })).toEqual({ kind: 'unavailable' });
    expect(await shelves.publications({})).toEqual({ kind: 'unavailable' });
  }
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
// This visit mounts without the shell query observer. Keep its session alive until explicit replacement or teardown.
const sessionKey = sessionModule.sessionQuery.queryKey;
client.setQueryDefaults(sessionKey, { gcTime: Infinity });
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
async function paint(
  page: RealmPageData,
  source = operations,
  admission?: RealmPageAdmission,
  realmTabs = false,
  management?: ManagementVisit,
  onCheckMembership?: () => Promise<unknown>,
) {
  const content = management ? (
    <ModerationWorkspace page={page} search={management} />
  ) : (
    <RealmPage
      page={page}
      nativeOperations={source}
      realmTabs={realmTabs}
      {...(onCheckMembership && { onCheckMembership })}
    />
  );
  await settle(() => {
    // Even an equal session write retires the previous visit.
    if (!admission && client.getQueryData(sessionKey) !== session) client.setQueryData(sessionKey, session);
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
  native = fixture();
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
  router.history.destroy();
  router = makeRouter();
  await router.load();
  calls.length = 0;
  joinAdviceReads.length = 0;
  membershipActionCalls.length = 0;
  membershipAction = async () => ({ outcome: 'accepted', workflowId: 'membership-visit' });
  publicationRead = async () => ({ status: 200, data: { items: [], next: null } });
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
  router.history.destroy();
  await window.happyDOM.close();
  overwriteGetLocale(originalGetLocale);
  mock.module('@rezics/ui/menu', () => menuLib);
  mock.restore();
  restoreDomGlobals();
});

test('one typed native page renders 0/1/6/12 works and explicit nonmember advice without per-cover reads', async () => {
  for (const count of [0, 1, 6, 12]) {
    native = fixture(count);
    native.publications.next = null;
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
    await paint(signedInPage, operations, signedIn, false, { section: 'moderation' });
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
    const from = new URL(open()!.href).searchParams.get('from')!;
    expect(from).toBe('/en/realms/by-address/realm');
    await paint(page, operations, admission, false, { section: 'bans', from });
    await settle(() => {});
    const returnLink = [...host.querySelectorAll('a')].find((link) => link.textContent === m.rw_realm_view());
    expect(returnLink?.getAttribute('href')).toBe(from);
    expect(host.textContent).toContain(ban.reason);
    expect(controls()).toContain(m.realm_bans_unban());
    expect(controls()).not.toContain(m.moderation_scope_realm_reports());
    expect(controls()).not.toContain(m.rw_realm_manage());
    expect(banRequests).toHaveLength(1);

    await paint(page, operations, admission);
    expect(host.textContent).not.toContain(ban.reason);
    expect(new URL(open()!.href).searchParams.get('section')).toBe('bans');
    await paint(page, operations, admission, false, { section: 'bans' });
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

function publicationButton(label = m.realm_publications_more()) {
  const section = host.querySelector('[data-slot="realm-community-publications"]')!;
  const action = [...section.querySelectorAll('button')].find((button) => button.textContent?.trim() === label);
  if (!action) throw new Error(`Missing publication action: ${label}`);
  return action;
}

test('publication retry reuses the sparse cursor and leaves category continuation independent', async () => {
  native = fixture(0);
  let attempt = 0;
  const identity = { id: id(55), key: 'characters' } as const;
  publicationRead = async ({ category }) =>
    category === 'characters'
      ? { status: 200, data: { items: [], next: null, category: identity } }
      : ++attempt === 1
        ? { status: 503 }
        : { status: 200, data: { items: [], next: 'publications-two' } };
  await paint(await readNativeRealmHome(operations, input));
  await settle(() => {
    publicationButton().focus();
    publicationButton().click();
  });
  await settle(() => publicationButton(m.realm_shelf_retry()).click());
  expect(document.activeElement?.id).toBe('realm-published-heading');
  expect(calls).toEqual(['home', 'publications:publications-one', 'publications:publications-one']);
  const shelf = nativeRealmHomeShelves(operations, input);
  expect(await shelf.publications({ cursor: 'characters-one', category: 'characters' })).toEqual({
    kind: 'page',
    category: identity,
    items: [],
    next: null,
    unavailable: 0,
  });
  expect(calls.at(-1)).toBe('publications:characters-one');
  await settle(() => publicationButton().click());
  expect(calls.at(-1)).toBe('publications:publications-two');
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
  let current = social;
  const source = { ...operations, home: async () => ({ status: 200, data: current }) };
  const path = '/en/realms/by-address/realm';
  let publicationReturn: string | null = null;
  for (const suffix of [
    '',
    '?view=categories',
    '?view=catalogue',
    '?view=publications',
    '?node=characters&cursor=stale',
    '?node=works&cursor=stale',
    '?node=concepts&cursor=stale',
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
      const settings = new URL(host.querySelector<HTMLAnchorElement>('a[data-entry="settings"]')!.href);
      expect(settings.pathname.endsWith(`/realms/${id(1)}/manage`)).toBe(true);
      expect(settings.searchParams.get('section')).toBe('settings');
      expect(settings.searchParams.get('from')).toBe(path + suffix);
      if (suffix === '?view=publications') publicationReturn = settings.searchParams.get('from');
    }
    expect(
      host.querySelector('a[href*="view=categories"], a[href*="view=publications"], a[href*="view=catalogue"]'),
    ).toBeNull();
    expect(
      host.querySelector(
        '#realm-published-heading, #realm-catalogue-works, #realm-characters-heading, #realm-works-heading, #realm-concepts-heading',
      ),
    ).toBeNull();
    expect(
      host.querySelector('a[href*="node=characters"], a[href*="node=works"], a[href*="node=concepts"]'),
    ).toBeNull();
  }
  expect(calls).toEqual([]);
  expect(new Set(followTargets)).toEqual(new Set([id(1)]));

  // The original public address becomes a shelf only after the configured head is read.
  current = {
    ...configured,
    realm: { ...configured.realm, headRevisionId: id(76) },
    publications: { items: [], next: null },
  };
  router.history.push(publicationReturn!);
  await router.load();
  await paint(await readNativeRealmHome(source, input), source, undefined, true);
  expect(host.querySelector('[data-slot="realm-community-publications"]')).not.toBeNull();
  expect(host.querySelector('[data-entry="overview"]')).not.toBeNull();
  expect(host.querySelector('[data-entry="settings"]')).toBeNull();
  expect(host.textContent).not.toContain(m.realm_catalogue_not_configured());
});

test('a protected Realm without private directory admission strips an old filter from every return', async () => {
  native = fixture(0, 'member', { visibility: 'protected', manage: true });
  for (const [path, source] of [
    ['/en/realms/by-address/realm', 'type=skos%3AConcept'],
    [`/en/realms/${id(1)}`, 'source=managed'],
  ] as const) {
    router.history.push(`${path}?view=classification&${source}&subject=${id(60)}`);
    await router.load();
    await paint(await readNativeRealmHome(operations, input), operations, undefined, true);
    const recent = host.querySelector('[data-slot="community-public-discovery"] a');
    expect(recent?.textContent).toBe(m.realm_board_recent());
    expect(recent?.getAttribute('href')).toBe(path);
    expect(host.querySelector('a[href*="classification"]')).toBeNull();
    expect(host.querySelector('a[data-entry="overview"]')).not.toBeNull();
    const start = host.querySelector<HTMLAnchorElement>(`a[href*="/discussions/new/${id(1)}"]`);
    expect(new URL(start!.href).searchParams.get('returnTo')).toBe(`/en/realms/${id(1)}`);
  }
});

test('Characters continue through a sparse page and return from Discussion or Open entry to the same row', async () => {
  const page = await readNativeRealmHome(operations, input);
  const unrelatedWork = page.realm.published[0]!;
  const character = fixture(2).publications.items[1]!;
  character.summary = {
    ...character.summary,
    type: 'wd:Q95074',
    types: ['wd:Q95074'],
    label: { value: 'Adopted character', language: 'en' },
    cover: null,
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
  const home = '/en/realms/by-address/realm';
  router.history.push(`${home}?view=categories`);
  await router.load();
  await paint(page, source, undefined, true);
  const characters = host.querySelector<HTMLAnchorElement>(
    `a[href="${home}?node=characters#realm-characters-heading"]`,
  )!;
  expect(characters).not.toBeNull();
  const directory = characters.closest('nav')!;
  expect(directory.querySelectorAll('a[href]')).toHaveLength(3);
  for (const key of ['works', 'concepts']) {
    expect(directory.querySelector(`a[href="${home}?node=${key}#realm-${key}-heading"]`)).not.toBeNull();
  }
  expect(reads).toEqual([]);
  expect(followTargets).not.toContain(identity.id);
  expect(host.querySelector('[data-slot="realm-community-characters"]')).toBeNull();
  await act(async () => {
    router.history.push(characters.getAttribute('href')!);
    await router.load();
  });
  await settle(() => {});
  const category = host.querySelector('[data-slot="realm-community-characters"]')!;
  expect(category).not.toBeNull();
  expect(host.querySelector('[data-slot="realm-community-publications"]')).toBeNull();
  expect(host.querySelector(`#realm-publication-${unrelatedWork.id}`)).toBeNull();
  expect(category.textContent).toContain(m.character_person_page_empty());
  expect(followTargets).toContain(identity.id);
  expect(reads).toMatchObject([{ realmId: id(1), category: 'characters' }]);

  await settle(() => category.querySelector('button')!.click());
  expect(reads).toMatchObject([
    { realmId: id(1), category: 'characters' },
    { realmId: id(1), category: 'characters', cursor: 'continue-characters' },
  ]);
  const link = category.querySelector<HTMLAnchorElement>('a[data-slot="list-row-link"]')!;
  const row = link.closest('li')!;
  const title = row.querySelector('h3')!;
  expect(title.textContent).toBe('Adopted character');
  expect(document.getElementById(link.getAttribute('aria-labelledby')!)).toBe(title);
  expect(row.querySelector('[data-slot="cover"]')).toBeNull();
  expect(row.querySelectorAll('a')).toHaveLength(2);
  expect(row.querySelectorAll('a[data-slot="list-row-link"]')).toHaveLength(1);
  const action = document.getElementById(link.getAttribute('aria-describedby')!);
  expect(action?.textContent).toBe(m.subject_discussion());
  expect(row.contains(action)).toBe(true);
  expect(action?.closest('[hidden], [inert], [aria-hidden="true"], .sr-only')).toBeNull();
  const destination = new URL(link.href);
  expect(destination.pathname).toBe(`/en/subjects/${character.summary.id}/adopted-character/discussion`);
  expect(destination.searchParams.get('realm')).toBe(id(1));
  const back = destination.searchParams.get('via')!;
  expect(back).toBe(
    `/en/realms/by-address/realm?node=characters&cursor=continue-characters#realm-character-${character.summary.id}`,
  );
  const entry = row.querySelector<HTMLAnchorElement>('[data-slot="list-row-control"] a')!;
  expect(entry.closest('button, a[data-slot="list-row-link"]')).toBeNull();
  expect(entry.textContent).toBe(m.rwcentry_open());
  expect(entry.getAttribute('aria-label')).toBe(m.rwcentry_read({ title: 'Adopted character' }));
  const overview = new URL(entry.href);
  expect(overview.pathname).toBe(`/en/subjects/${character.summary.id}/adopted-character`);
  expect(overview.searchParams.getAll('realm')).toEqual([id(1)]);
  expect(overview.searchParams.getAll('via')).toEqual([back]);
  for (const target of [link, entry]) {
    target.focus();
    expect(document.activeElement).toBe(target);
  }
  expect(reads).toHaveLength(2);
  await act(async () => {
    router.history.push(overview.searchParams.get('via')!);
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
    const late = Promise.withResolvers<Awaited<ReturnType<NativeRealmHomeOperations['publicationShelf']>>>();
    publicationRead = () => late.promise;
    await paint(page);
    await settle(() => publicationButton().click());
    expect(calls.at(-1)).toBe('publications:publications-one');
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
    const lateItem = fixture(2).publications.items[1]!;
    lateItem.summary.label = { value: 'Late publication', language: 'en' };
    await settle(() => late.resolve({ status: 200, data: { items: [lateItem], next: null } }));
    expect(host.textContent, replacement).not.toContain('Late publication');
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

test('anonymous advice stays localized and a mismatched Realm never becomes Home', async () => {
  for (const locale of locales) {
    visitLocale = locale;
    session = { state: 'signed-out', subject: '', csrfToken: '' };
    native = fixture(0, 'anonymous');
    await paint(await readNativeRealmHome(operations, { ...input, credentialMode: 'anonymous' }));
    const join = host.querySelector('[data-native-advice] button[aria-haspopup="dialog"]');
    expect(join?.textContent).toBe(m.realm_join());
  }
  native = fixture();
  await expect(readNativeRealmHome(operations, { ...input, realmId: id(2) })).rejects.toThrow(
    'Realm home source changed',
  );
  native.realm.realmId = id(2);
  await expect(readNativeRealmHome(operations, input)).rejects.toThrow('Realm home action source changed');
  await expect(
    readNativeRealmHome({ ...operations, home: async () => ({ status: 404 }) }, input),
  ).rejects.toBeDefined();
});

test('member actions use current native advice while denied participation and orphaned authority stay distinct', async () => {
  native = fixture(0, 'member', { manage: true });
  // Erasing the original creator and author leaves the successor's authority intact.
  native.realm.creator = null;
  native.realm.author = null;
  const owned = await readNativeRealmHome(operations, input);
  expect(owned.realm?.nativeObservation?.actions.claim).toBe('unavailable');
  await paint(owned);
  expect(host.textContent).toContain(m.realm_joined());
  expect(host.textContent).toContain(m.rw_realm_manage());
  expect(controls()).not.toContain(m.realm_join());

  native = fixture(0, 'member', { participation: 'denied' });
  await paint(await readNativeRealmHome(operations, input));
  expect(host.textContent).toContain(m.realm_joined());
  expect(host.textContent).toContain(m.realm_native_access_denied());
  expect(controls()).not.toContain(m.realm_join());

  native = fixture(0, 'none', { participation: 'denied' });
  await paint(await readNativeRealmHome(operations, input));
  expect(host.textContent).toContain(m.realm_native_access_denied());
  expect(controls()).not.toContain(m.realm_join());
  expect(controls()).not.toContain(m.realm_leave());

  const directReads = joinAdviceReads.length;
  native = fixture(0, 'none', { manage: true });
  native.realm.joinPolicy = 'approval_required';
  await paint(await readNativeRealmHome(operations, input));
  expect(host.textContent).toContain(m.rw_realm_manage());
  expect(joinAdviceReads.length).toBe(directReads);
  expect(controls()).not.toContain(m.realm_join());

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
  'Realm Home offers contextual Check-in inside More actions (reports configured: %s)',
  async (reports) => {
    async function paintHome(viewer: FixtureViewer) {
      native = fixture(0, viewer);
      const page = await readNativeRealmHome(operations, input);
      if (reports) page.reportVerification = { sitekey: 'fixture', scriptUrl: 'https://turnstile.test/fixture.js' };
      const admission = bindRealmPageResult(page, capture(), { kind: 'signed-in', subject: session.subject })!;
      await paint(page, operations, admission, true);
    }
    const checkIn = () => document.querySelector<HTMLAnchorElement>('a[href*="/check-in?realm="]');
    const trigger = () =>
      host.querySelector<HTMLButtonElement>(
        `[data-slot="community-home-actions"] button[aria-label="${m.report_more()}: Native Realm"]`,
      );

    await paintHome('member');
    expect(host.textContent).toContain('Native Realm');
    expect(checkIn()).toBeNull();
    expect(trigger()).not.toBeNull();
    async function openRealmActions() {
      menuOpenings.length = 0;
      await act(async () => {
        trigger()!.focus();
        trigger()!.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      });
      const openedMenu = menuOpenings.at(-1);
      expect(openedMenu?.title).toBe(m.report_more());
      return openedMenu?.entries;
    }
    const entries = await openRealmActions();
    expect(entries).toContainEqual(
      expect.objectContaining({
        type: 'link',
        label: m.checkin_title(),
        href: `/en/check-in?realm=${input.realmId}`,
      }),
    );
    const labels = entries?.flatMap((entry) => ('label' in entry ? [entry.label] : []));
    expect(labels?.[0]).toBe(m.report_copy());
    if (reports) {
      expect(labels?.filter((label) => label === m.report_realm_title())).toHaveLength(1);
      expect(labels?.at(-1)).toBe(m.report_realm_title());
    }

    await settle(() => document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await paintHome('none');
    expect(checkIn()).toBeNull();
    expect(trigger()).not.toBeNull();
    expect(await openRealmActions()).not.toContainEqual(expect.objectContaining({ label: m.checkin_title() }));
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
        credit: {
          rightsHolder: 'Current banner artist',
          via: { name: 'Image archive', url: 'https://example.org/banner' },
          license: 'CC0-1.0',
          obligations: [],
        },
      },
    };
    native.realm.presentation!.bannerMediaId = id(90);
    const page = await readNativeRealmHome(operations, input);
    const admission = bindRealmPageResult(page, original, { kind: 'signed-in', subject: session.subject })!;
    const late = Promise.withResolvers<Awaited<ReturnType<NativeRealmHomeOperations['publicationShelf']>>>();
    publicationRead = () => late.promise;
    await paint(page, operations, admission);
    expect(host.querySelector('[data-slot="community-banner-image"]')).not.toBeNull();
    expect(host.textContent).toContain('Current banner artist');
    await settle(() => publicationButton().click());
    expect(calls.at(-1)).toBe('publications:publications-one');
    const realm = { ...page.realm! };
    if (replacement === 'presentation') page.realm!.presentation = { state: 'unavailable', value: null };
    if (replacement === 'observation') page.realm!.nativeObservation = { ...page.realm!.nativeObservation! };
    if (replacement === 'lifecycle') page.realm!.continuity = { ...page.realm!.continuity!, governanceReadOnly: true };
    if (replacement === 'head') page.realm!.nativeSource!.realm.headRevisionId = id(91);
    if (replacement === 'selection') page.realm!.nativeSource!.realm.presentation!.bannerMediaId = id(91);
    if (replacement === 'advice') Object.assign(page.realm!.nativeObservation!.actions, { manage: 'admitted' });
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
  native.publications.next = null;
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

function suppliedWork() {
  const item = fixture(1).publications.items[0]!;
  item.summary.label = { value: 'Supplied work', language: 'en' };
  return item;
}

function selectedPublication(id: string) {
  const link = host.querySelector<HTMLAnchorElement>(`#realm-publication-${id} a[href*="?realm="]`)!;
  const target = new URL(link.href);
  expect(target.searchParams.getAll('realm')).toEqual([input.realmId]);
  return target.searchParams.get('via');
}

test.each(['en', 'zh-Hant', 'ja'] as const)(
  'a localized publication returns to its exact supplying window in %s',
  async (locale) => {
    visitLocale = locale;
    session = { state: 'signed-out', subject: '', csrfToken: '' };
    native = fixture(0, 'anonymous');
    const item = suppliedWork();
    const selected = `/${locale}/realms/by-address/realm?node=publications&cursor=selected-window`;
    const via = `${selected}#realm-publication-${item.summary.id}`;
    router.history.push(via);
    await router.load();
    publicationRead = async () => ({ status: 200, data: { items: [item], next: null } });
    const page = await readNativeRealmHome(operations, { ...input, credentialMode: 'anonymous' });
    await paint(page, operations, undefined, true);
    await settle(() => {});
    expect(calls).toEqual(['home', 'publications:selected-window']);
    expect(host.textContent).toContain('Supplied work');
    expect(selectedPublication(item.summary.id)).toBe(via);
    expect(document.activeElement?.id).toBe(`realm-publication-${item.summary.id}`);
    const returnHome = host.querySelector('h1 a')!;
    expect(returnHome.getAttribute('href')).toBe(`/${locale}/realms/by-address/realm`);
    expect(host.querySelector('nav a[aria-current="page"]')?.textContent).toBe(m.realm_view_publications());
  },
);

test('acknowledged membership keeps the selected publication window current through subject return', async () => {
  router.history.push('/en/realms/by-address/realm?node=publications&cursor=selected-window');
  await router.load();
  native = fixture(0, 'none');
  native.presentation.members = { state: 'current', count: 7, version: 'members-7' };
  const item = suppliedWork();
  const shelfCursorReads: string[] = [];
  publicationRead = async ({ cursor }) => {
    shelfCursorReads.push(cursor ?? '');
    return { status: 200, data: { items: [item], next: null } };
  };
  const initialRead = capture();
  const initialPage = await readNativeRealmHome(operations, input);
  const initialAdmission = bindRealmPageResult(initialPage, initialRead, {
    kind: 'signed-in',
    subject: session.subject,
  })!;
  let homeChecks = 0;
  const checkHome = async () => {
    homeChecks++;
  };
  await paint(initialPage, operations, initialAdmission, true, undefined, checkHome);
  await settle(() => {});
  expect(shelfCursorReads).toEqual(['selected-window']);
  expect(host.querySelector('[data-slot="realm-community-publications"]')).not.toBeNull();

  const join = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.textContent === m.realm_join(),
  )!;
  await settle(() => {
    join.focus();
    join.click();
  });
  await settle(() => {});
  expect(membershipActionCalls).toEqual([`${id(1)}:join`]);
  expect(host.textContent).toContain(m.realm_membership_join_accepted());
  expect(host.textContent).not.toContain(m.realm_membership_command_retry());
  expect(homeChecks).toBe(1);
  const check = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.textContent === m.realm_membership_retry(),
  )!;
  await settle(() => {
    check.focus();
    check.click();
  });
  expect(homeChecks).toBe(2);

  native = fixture(0, 'member');
  native.presentation.members = { state: 'current', count: 7, version: 'members-7' };
  const refreshedPage = await readNativeRealmHome(operations, input);
  await paint(refreshedPage, operations, initialAdmission, true, undefined, checkHome);
  await settle(() => {});
  await settle(() => {});

  expect(membershipActionCalls).toEqual([`${id(1)}:join`]);
  expect(host.querySelector('[data-slot="realm-membership"]')?.getAttribute('data-member-state')).toBe('member');
  expect(host.querySelector('[data-slot="community-members"]')?.textContent).toBe(
    m.board_community_members({ count: 7 }),
  );
  expect(host.textContent).not.toContain(m.realm_membership_join_accepted());
  expect(document.activeElement?.id).toBe('realm-published-heading');
  await settle(() => {});
  expect(shelfCursorReads).toEqual(['selected-window', 'selected-window']);
  expect(selectedPublication(item.summary.id)).toBe(
    `/en/realms/by-address/realm?node=publications&cursor=selected-window#realm-publication-${item.summary.id}`,
  );
});

function discussions() {
  const preview = interfaceRealmHome(false).discussions;
  if (preview.state !== 'current' || preview.threads.length !== 3 || preview.complete)
    throw new Error('Expected a full, continuing native discussion preview');
  return {
    ...preview,
    pinRevision: '7',
    threads: preview.threads.map((item, index) => ({
      ...item,
      thread: { ...item.thread, placeId: input.realmId, createdAt: `2026-10-0${index + 1}T00:00:00Z` },
      pinned: index === 0,
    })),
  };
}

test('native discussion ordering, public counts and scoped links survive the named Home visit', async () => {
  session = { state: 'signed-out', subject: '', csrfToken: '' };
  native = fixture(0, 'anonymous');
  const recent = discussions();
  native.discussions = recent;
  const page = await readNativeRealmHome(operations, { ...input, credentialMode: 'anonymous' });
  expect(page.realm.discussions).toMatchObject({
    state: 'current',
    complete: false,
    pinRevision: '7',
    threads: recent.threads.map(({ thread, pinned, comments }) => ({
      id: thread.id,
      title: thread.title,
      ...(pinned ? { pinned: true } : {}),
      comments:
        comments.state === 'current' && comments.cohort === 'public'
          ? { state: 'current', ...comments.count }
          : { state: 'unavailable' },
    })),
  });
  await paint(page, operations, undefined, true);
  const feed = host.querySelector('[data-slot="realm-discussion-feed"]')!;
  const links = [...feed.querySelectorAll<HTMLAnchorElement>('[data-content-item-link]')];
  expect(links.map((link) => link.textContent)).toEqual(recent.threads.map((item) => item.thread.title));
  expect(feed.textContent).toContain(m.board_pin_badge());
  const home = `/en/realms/${input.realmId}`;
  for (const [index, link] of links.entries()) {
    expect(link.getAttribute('href')).toBe(
      threadLocation('en', recent.threads[index]!.thread, undefined, undefined, undefined, home),
    );
    expect(new URL(link.href).searchParams.get('placeReturn')).toBe(home);
  }
  expect(feed.querySelector('[data-history-return-key="all-discussions"]')?.getAttribute('href')).toBe(
    `${home}/discussions`,
  );
});

test('a mismatched native discussion cannot leak into the public preview or masquerade as an empty Realm', async () => {
  session = { state: 'signed-out', subject: '', csrfToken: '' };
  native = fixture(0, 'anonymous');
  const recent = discussions();
  recent.threads[1]!.thread.placeId = id(99);
  native.discussions = recent;
  const page = await readNativeRealmHome(operations, { ...input, credentialMode: 'anonymous' });
  expect(page.realm.discussions).toEqual({ state: 'unavailable' });
  await paint(page, operations, undefined, true);
  const feed = host.querySelector('[data-slot="realm-discussion-feed"]')!;
  expect(feed.textContent).toContain(m.realm_board_recent_unavailable());
  expect(feed.textContent).not.toContain(m.realm_board_recent_empty());
  expect(feed.querySelector('a[href*="/threads/"], [data-history-return-key="all-discussions"]')).toBeNull();
  native = fixture(0, 'anonymous');
  await paint(
    await readNativeRealmHome(operations, { ...input, credentialMode: 'anonymous' }),
    operations,
    undefined,
    true,
  );
  expect(host.textContent).toContain(m.realm_board_recent_empty());
  expect(host.querySelector('a[href$="?view=categories"]')).not.toBeNull();
});

test('anonymous Home retains its public discussion when the initial browser session arrives', async () => {
  session = { state: 'unknown', subject: '', csrfToken: '' };
  client.removeQueries({ queryKey: sessionKey });
  client.getQueryCache().build(client, { queryKey: sessionKey });
  native = fixture(0, 'anonymous');
  const recent = discussions();
  native.discussions = recent;
  const page = await readNativeRealmHome(operations, { ...input, credentialMode: 'anonymous' });
  const original = captureRealmPageAdmission(client, { target, locale: 'en', credentialMode: 'anonymous' });
  const admission = bindRealmPageResult(page, original, { kind: 'anonymous' })!;
  await paint(page, operations, admission, true);
  const link = () => host.querySelector('[data-slot="realm-discussion-feed"] [data-content-item-link]');
  expect(link()?.textContent).toBe(recent.threads[0]!.thread.title);
  expect(controls()).not.toContain(m.board_start_thread());
  await settle(() => {
    session = { state: 'signed-out', subject: '', csrfToken: '' };
    client.setQueryData(sessionModule.sessionQuery.queryKey, session);
  });
  expect(link()?.textContent).toBe(recent.threads[0]!.thread.title);
  expect(controls()).toContain(m.board_start_thread());
  await settle(() => client.setQueryData(sessionModule.sessionQuery.queryKey, { ...session }));
  expect(link()).toBeNull();
});

test('a banned current reader keeps public shelves and never receives a join control', async () => {
  native = fixture(0, 'none');
  native.publications.next = null;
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
  expect(host.querySelector('[data-slot="realm-community-publications"]')).not.toBeNull();
});

test('unrelated query chatter does not remount membership or repeat native advice reads', async () => {
  native = fixture(0, 'none');
  native.publications.next = null;
  client.setQueryData(sessionModule.sessionQuery.queryKey, session);
  const page = await readNativeRealmHome(operations, input);
  const admission = bindRealmPageResult(page, capture(), {
    kind: 'signed-in',
    subject: session.subject,
  })!;
  await paint(page, operations, admission);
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
