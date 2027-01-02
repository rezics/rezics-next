import { afterAll, expect, mock, test } from 'bun:test';
import { act, createContext, createElement, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import type { MembershipResult } from '../src/community/realm-page-model';
import type { NativeRealmHomeObservation } from '../src/community/realm-home-native';
import type { RealmJoinAdvice } from '../src/community/native-operations';
import type { RealmViewer } from '../src/community/realm-membership-queries';
import { realmMembershipTestReaders } from './realm-membership-test-fixture';
import * as start from '../.storybook/react-start';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => ({ ...start, getRequest: () => start.getRequest() }));
mock.module('cloudflare:workers', () => ({ env: {} }));

type MembershipCommand = {
  data: { realmId: string; action: 'join' | 'leave'; idempotencyKey: string };
  headers: { 'X-CSRF-Token': string };
};

const standingReads: string[] = [];
const joinAdviceReads: string[] = [];
const membershipCommands: MembershipCommand[] = [];
const sessionModule = {
  sessionQuery: {
    queryKey: ['session'] as const,
    queryFn: async () => ({ state: 'unknown', csrfToken: null, subject: null }),
    staleTime: Infinity,
  },
};
mock.module('../src/kernel/query', () => ({
  personalRead: { staleTime: 0, enabled: true },
  publicRead: { staleTime: 60_000 },
  readQueryKey: (key: readonly unknown[], mode: string) => [...key, mode],
}));
let readMembership: (realmId: string) => Promise<RealmViewer | null> = async () => viewer('member');
let readJoinAdvice: (realmId: string) => Promise<RealmJoinAdvice> = async () => ({ state: 'current', allowed: true });
let sendMembership: (input: MembershipCommand) => Promise<MembershipResult> = async () => ({
  outcome: 'accepted',
  workflowId: 'lifetime-workflow',
});

mock.module('../src/community/realm-membership-actions', () => ({
  readRealmMembership: ({ data }: { data: { realmId: string } }) => {
    standingReads.push(data.realmId);
    return realmMembershipTestReaders.readMembership(data.realmId);
  },
  readRealmJoinAdvice: ({ data }: { data: { realmId: string } }) => {
    joinAdviceReads.push(data.realmId);
    return realmMembershipTestReaders.readJoinAdvice(data.realmId);
  },
}));
const unusedAction = async () => null;
mock.module('../src/community/my-realms-actions', () => ({
  readMyRealmsPage: unusedAction,
  readMyRealmsPageForReview: unusedAction,
}));
mock.module('../src/community/realm-publication-actions', () => ({
  changeRealmPublication: unusedAction,
  readRealmPublicationPreparation: unusedAction,
}));
mock.module('../src/community/realm-actions', () => ({
  addRealmMember: unusedAction,
  readRealmPage: unusedAction,
  readRealmBoards: unusedAction,
  readRealmPublications: unusedAction,
  changeRealmBan: unusedAction,
  readRealmBans: unusedAction,
  resolveRealmBanTarget: unusedAction,
  changeRealmSetup: unusedAction,
  readRealmSetup: unusedAction,
  resolveRealmSetupChoice: unusedAction,
  searchRealmSetupContexts: unusedAction,
  readRealmSetupBoardChoices: unusedAction,
  readRealmAppearanceSettings: unusedAction,
  changeRealmAppearanceSettings: unusedAction,
  resolveRealmAppearanceChoice: unusedAction,
  readRealmRulesAuthoring: unusedAction,
  readRealmClaimState: unusedAction,
  readOwnRealmClaimStatus: unusedAction,
  submitRealmClaim: unusedAction,
  readContainerLifecycle: unusedAction,
  changeContainerLifecycle: unusedAction,
  readContainerLifecycleDestination: unusedAction,
  locateRealmPage: unusedAction,
  readRealmPage: unusedAction,
  changeRealmMembership: (input: MembershipCommand) => {
    membershipCommands.push(input);
    return sendMembership(input);
  },
}));

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
Object.defineProperty(globalThis, 'window', { configurable: true, value: {} });
mock.module('../src/session/query', () => ({
  ...sessionModule,
  AnonymousSessionContext: createContext(false),
  sessionCsrfToken: () => null,
  useSession: () => {
    const client = useQueryClient();
    return (
      useSyncExternalStore(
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
        () => client.getQueryData(sessionModule.sessionQuery.queryKey),
      ) ?? {
        state: 'unknown',
        csrfToken: null,
        subject: null,
      }
    );
  },
}));
const { realmMembershipQuery } = await import('../src/community/realm-membership-queries');
const { RealmMembership } = await import('../src/community/realm-membership');
const { RealmMembershipLifetimeStore, useRealmMembershipCaller, releaseRealmMembershipLifetime } =
  await import('../src/community/realm-membership-lifetime');
const { releaseRealmPageSessionSource } = await import('../src/community/realm-page-lifetime');
const { m } = await import('../src/paraglide/messages.js');
const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.example.test/en/realms/by-address/atlas' });
const { createRoot } = await import('react-dom/client');
const surfaceGlobals = {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  Node: window.Node,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  scrollTo: () => {},
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previousSurfaceGlobals = new Map(
  Object.keys(surfaceGlobals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
);
for (const [key, value] of Object.entries(surfaceGlobals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
afterAll(async () => {
  await window.happyDOM.close();
  for (const [key, descriptor] of previousSurfaceGlobals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
  else Reflect.deleteProperty(globalThis, 'window');
});

const realmId = '0192f3a0-6c1e-7b2a-9d4e-000000000201';
const nextRealmId = '0192f3a0-6c1e-7b2a-9d4e-000000000202';
const subject = 'lifetime-person';
const replacementSubject = 'replacement-person';
const idempotencyKey = '123e4567-e89b-42d3-a456-426614174000';

function viewer(state: RealmViewer['state'], key = idempotencyKey): RealmViewer {
  return { state, idempotencyKey: key };
}

function signedIn(account = subject, csrfToken: string | null = 'csrf-original') {
  return { state: 'signed-in' as const, subject: account, csrfToken };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

type SurfaceConfig = {
  realmId: string;
  nativeObservation?: NativeRealmHomeObservation;
  sourceIdentity?: string;
  onCheckMembership?: () => Promise<unknown>;
  onCompleted?: import('../src/community/realm-community/completion').RealmCompleted<
    import('../src/community/realm-membership').RealmMembershipCompletion
  >;
};

function MembershipSurface({ config }: { config: SurfaceConfig }) {
  const id = config.realmId;
  const realm = { id, visibility: 'public' as const, viewer: null };
  return createElement(RealmMembership, {
    realm,
    returnTo: '/realms/by-address/atlas',
    ...(config.sourceIdentity ? { sourceIdentity: config.sourceIdentity } : {}),
    ...(config.onCheckMembership ? { onCheckMembership: config.onCheckMembership } : {}),
    ...(config.onCompleted ? { onCompleted: config.onCompleted } : {}),
    ...(config.nativeObservation ? { nativeObservation: config.nativeObservation } : {}),
  });
}

function nativeHome(membership: 'none' | 'pending' | 'member' = 'none'): NativeRealmHomeObservation {
  return {
    viewer: { state: 'member', membership },
    actions: {
      participate: 'admitted',
      join: 'unavailable',
      leave: membership === 'member' ? 'admitted' : 'denied',
      claim: 'unavailable',
      manage: 'denied',
    },
  };
}

/** A real caller starts the production shared query, then publishes several authority notifications in one effect. */
function TransitionWhileImportIsQueued({ realm }: { realm: string }) {
  const client = useQueryClient();
  const caller = useRealmMembershipCaller(client, realm, subject, 'csrf-original');
  const fired = useRef(false);
  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    void client.fetchQuery(realmMembershipQuery(realm, subject, caller)).catch(() => {});
    client.setQueryData(sessionModule.sessionQuery.queryKey, signedIn(replacementSubject, 'csrf-other'));
    client.setQueryData(sessionModule.sessionQuery.queryKey, signedIn());
  }, [client, realm]);
  return null;
}

async function makeSurface(
  config: SurfaceConfig = { realmId },
  suppliedClient?: QueryClient,
  options: { transitionWhileImportIsQueued?: boolean } = {},
) {
  const client = suppliedClient ?? new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  client.setQueryDefaults(sessionModule.sessionQuery.queryKey, { gcTime: Infinity });
  client.setQueryData(sessionModule.sessionQuery.queryKey, signedIn());
  const configRef = { current: config };
  let publishConfig: (next: SurfaceConfig) => void = () => {};
  const route = createRootRoute({
    component: () => {
      const [current, setCurrent] = useState(configRef.current);
      publishConfig = setCurrent;
      return createElement(
        'div',
        null,
        options.transitionWhileImportIsQueued
          ? createElement(TransitionWhileImportIsQueued, { realm: configRef.current.realmId })
          : null,
        createElement(MembershipSurface, { config: current }),
      );
    },
  });
  const router = createRouter({ routeTree: route, history: createMemoryHistory({ initialEntries: ['/'] }) });
  await router.load();
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  let disposed = false;
  await act(async () => {
    root.render(createElement(QueryClientProvider, { client }, createElement(RouterProvider, { router })));
  });

  async function settle() {
    await act(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });
  }

  async function until(predicate: () => boolean, label: string) {
    for (let turn = 0; turn < 200; turn++) {
      if (predicate()) {
        await settle();
        if (predicate()) return;
        continue;
      }
      await settle();
    }
    throw new Error(
      `Timed out waiting for ${label}; session=${JSON.stringify(client.getQueryData(['session']))}; ` +
        `standing=${JSON.stringify(client.getQueryState(['realm-membership', realmId, subject]))}; ` +
        `adviceReads=${joinAdviceReads.length}; standingReads=${standingReads.length}; text=${host.textContent}`,
    );
  }

  async function updateConfig(next: SurfaceConfig, nextClient = client) {
    configRef.current = next;
    await act(async () => {
      publishConfig(next);
      root.render(
        createElement(QueryClientProvider, { client: nextClient }, createElement(RouterProvider, { router })),
      );
    });
  }

  async function setSessions(...sessions: ReturnType<typeof signedIn>[]) {
    await act(async () => {
      for (const value of sessions) client.setQueryData(sessionModule.sessionQuery.queryKey, value);
    });
  }

  function button(label: string): HTMLButtonElement {
    const found = [...host.querySelectorAll('button')].find((item) => item.textContent === label);
    if (!found) throw new Error(`Missing button: ${label}`);
    return found as HTMLButtonElement;
  }

  function hasText(text: string) {
    return host.textContent?.includes(text) ?? false;
  }

  async function dispose(retainClient = false) {
    if (disposed) return;
    disposed = true;
    await act(async () => root.unmount());
    if (!retainClient) {
      client.cancelQueries();
      client.clear();
      releaseRealmMembershipLifetime(client);
      releaseRealmPageSessionSource(client);
    }
    host.remove();
  }

  return { client, host, router, settle, until, updateConfig, setSessions, button, hasText, dispose };
}

function resetFixtures() {
  standingReads.length = 0;
  joinAdviceReads.length = 0;
  membershipCommands.length = 0;
  readMembership = async () => viewer('member');
  readJoinAdvice = async () => ({ state: 'current', allowed: true });
  realmMembershipTestReaders.readMembership = (id) => readMembership(id);
  realmMembershipTestReaders.readJoinAdvice = (id) => readJoinAdvice(id);
  sendMembership = async () => ({ outcome: 'accepted', workflowId: 'lifetime-workflow' });
}

test('accepted native membership attempts retain their exact workflow identity beside the original command', () => {
  const client = new QueryClient();
  const store = new RealmMembershipLifetimeStore(client);
  const attempt = store.retainNativeCommand({
    realmId: '0192f3a0-6c1e-7b2a-9d4e-000000000201',
    actor: 'current-account',
    credential: 'csrf-original',
    body: {
      realmId: '0192f3a0-6c1e-7b2a-9d4e-000000000201',
      action: 'leave',
      idempotencyKey: '123e4567-e89b-42d3-a456-426614174000',
    },
    observation: 7,
    source: 'my-realms-episode',
  });

  store.acknowledgeNativeCommand(attempt, 'accepted-native-workflow');
  expect(store.nativeCommandAcknowledged(attempt)).toBe(true);
  expect(store.nativeCommandWorkflowId(attempt)).toBe('accepted-native-workflow');
  expect(store.nativeCommand(attempt.realmId, attempt.actor)).toBe(attempt);
  store.retireNativeCommandAcknowledgement(attempt);
  expect(store.nativeCommandAcknowledged(attempt)).toBe(false);
  expect(store.nativeCommandWorkflowId(attempt)).toBeNull();

  store.dispose();
  client.clear();
});

function observeFollowThrough(surface: Awaited<ReturnType<typeof makeSurface>>) {
  const invalidations: unknown[][] = [];
  const originalInvalidateQueries = surface.client.invalidateQueries.bind(surface.client);
  surface.client.invalidateQueries = ((filters: { queryKey?: readonly unknown[] }, options?: unknown) => {
    invalidations.push([...(filters.queryKey ?? [])]);
    return originalInvalidateQueries(filters as never, options as never);
  }) as typeof surface.client.invalidateQueries;
  let routerInvalidations = 0;
  const originalRouterInvalidate = surface.router.invalidate.bind(surface.router);
  surface.router.invalidate = ((...args: Parameters<typeof surface.router.invalidate>) => {
    routerInvalidations++;
    return originalRouterInvalidate(...args);
  }) as typeof surface.router.invalidate;
  return { invalidations, routerInvalidations: () => routerInvalidations };
}

async function click(surface: Awaited<ReturnType<typeof makeSurface>>, label: string) {
  await act(async () => surface.button(label).click());
  await surface.settle();
}

test('queued standing imports and late reads retire across notification-time A-B-A and CSRF readiness changes', async () => {
  resetFixtures();
  const staleRead = deferred<RealmViewer | null>();
  const freshAbaRead = deferred<RealmViewer | null>();
  const nextCredentialRead = deferred<RealmViewer | null>();
  let readIndex = 0;
  readMembership = async () => {
    readIndex++;
    if (readIndex === 1) return viewer('member');
    if (readIndex === 2) return staleRead.promise;
    if (readIndex === 3) return freshAbaRead.promise;
    if (readIndex === 4) return nextCredentialRead.promise;
    return viewer('member');
  };
  const surface = await makeSurface({ realmId }, undefined, { transitionWhileImportIsQueued: true });
  try {
    await surface.until(() => standingReads.length === 1, 'the current read after queued import retirement');
    expect(standingReads).toEqual([realmId]);
    expect(surface.button(m.realm_leave()).disabled).toBe(false);

    const membershipKey = ['realm-membership', realmId, subject] as const;
    void surface.client.refetchQueries({ queryKey: membershipKey, exact: true });
    await surface.until(() => standingReads.length === 2, 'a deferred old standing read');
    await surface.setSessions(signedIn(replacementSubject, 'csrf-other'), signedIn());
    await surface.until(() => standingReads.length === 3, 'a fresh standing read for the returned account');
    expect(surface.hasText(m.realm_membership_loading())).toBe(true);
    expect(surface.host.textContent).not.toContain(m.realm_leave());

    staleRead.resolve(viewer('banned', 'obsolete-key'));
    await surface.settle();
    expect(surface.client.getQueryData(membershipKey)).not.toEqual(viewer('banned', 'obsolete-key'));
    freshAbaRead.resolve(viewer('member'));
    await surface.until(() => surface.hasText(m.realm_leave()), 'the returned account standing');

    await surface.setSessions(signedIn(subject, null));
    expect(surface.host.textContent).not.toContain(m.realm_leave());
    await surface.setSessions(signedIn(subject, 'csrf-replacement'));
    await surface.until(() => standingReads.length === 4, 'a read after CSRF readiness returns');
    nextCredentialRead.resolve(viewer('member'));
    await surface.until(() => surface.hasText(m.realm_leave()), 'the current standing after CSRF readiness');
    expect(surface.button(m.realm_leave()).disabled).toBe(false);
  } finally {
    await surface.dispose();
  }
});

test('late accepted and failed commands cannot update a replacement CSRF lifetime or start invalidations', async () => {
  resetFixtures();
  const accepted = deferred<MembershipResult>();
  const failed = deferred<MembershipResult>();
  let commandIndex = 0;
  sendMembership = async () => (commandIndex++ === 0 ? accepted.promise : failed.promise);
  const surface = await makeSurface();
  const followThrough = observeFollowThrough(surface);
  try {
    await surface.until(() => standingReads.length === 1, 'initial shared standing');
    await click(surface, m.realm_leave());
    await surface.until(() => membershipCommands.length === 1, 'the original leave command');

    await surface.setSessions(signedIn(subject, 'csrf-rotated'));
    await surface.until(
      () => standingReads.length === 2 && surface.hasText(m.realm_leave_uncertain()),
      'current standing and unresolved leave after CSRF rotation',
    );
    accepted.resolve({ outcome: 'accepted', workflowId: 'obsolete-accepted' });
    await surface.settle();
    expect(surface.hasText(m.realm_state_pending())).toBe(false);
    expect(surface.hasText(m.realm_leave_uncertain())).toBe(true);
    expect(followThrough.invalidations).toEqual([]);
    expect(followThrough.routerInvalidations()).toBe(0);

    await click(surface, m.realm_leave_retry_same());
    await surface.until(() => membershipCommands.length === 2, 'a current explicit retry of the retained intent');
    expect(membershipCommands[1]).toEqual({
      data: { realmId, action: 'leave', idempotencyKey },
      headers: { 'X-CSRF-Token': 'csrf-original' },
    });
    await surface.setSessions(signedIn(subject, 'csrf-next'));
    await surface.until(() => standingReads.length === 3, 'standing after the next credential change');
    failed.resolve({ outcome: 'refused', detail: 'late failure detail' });
    await surface.settle();
    expect(surface.hasText(m.realm_leave_refused())).toBe(false);
    expect(surface.hasText(m.realm_leave_uncertain())).toBe(true);
    expect(surface.hasText('late failure detail')).toBe(false);
    expect(surface.button(m.realm_leave_retry_same()).disabled).toBe(false);
    expect(followThrough.invalidations).toEqual([]);
    expect(followThrough.routerInvalidations()).toBe(0);
    expect(membershipCommands.map((entry) => entry.headers['X-CSRF-Token'])).toEqual([
      'csrf-original',
      'csrf-original',
    ]);
  } finally {
    await surface.dispose();
  }
});

test('an interrupted Join checks personal standing before offering the same request', async () => {
  resetFixtures();
  readMembership = async () => viewer('none', standingReads.length === 1 ? idempotencyKey : 'new-read');
  sendMembership = async () => ({ outcome: 'refused' });
  const surface = await makeSurface();
  try {
    await surface.until(() => surface.hasText(m.realm_join()), 'initial standing');
    await click(surface, m.realm_join());
    await surface.until(() => surface.hasText(m.realm_membership_command_retry()), 'unchanged current membership');
    expect(standingReads).toHaveLength(2);
    expect(membershipCommands).toHaveLength(1);
    await click(surface, m.realm_membership_command_retry());
    await surface.until(() => standingReads.length === 3, 'second standing after deliberate retry');
    expect(membershipCommands).toHaveLength(2);
    expect(membershipCommands[1]).toEqual(membershipCommands[0]);
  } finally {
    await surface.dispose();
  }
});

test('an uncertain leave check retires on transition, then exact retry and current settlement keep bounded semantics', async () => {
  resetFixtures();
  const lateCheck = deferred<RealmViewer | null>();
  let beforeRotationReads = 0;
  readMembership = async () => {
    beforeRotationReads++;
    if (beforeRotationReads === 2) return lateCheck.promise;
    return viewer('member');
  };
  let commandIndex = 0;
  sendMembership = async () =>
    commandIndex++ === 0 ? { outcome: 'refused' } : { outcome: 'accepted', workflowId: 'current-workflow' };
  const surface = await makeSurface();
  const followThrough = observeFollowThrough(surface);
  const originalSetTimeout = globalThis.setTimeout;
  const delays: number[] = [];
  try {
    await surface.until(() => standingReads.length === 1, 'initial current standing');
    await click(surface, m.realm_leave());
    await surface.until(() => surface.hasText(m.realm_leave_uncertain()), 'uncertain leave recovery');
    expect(membershipCommands).toHaveLength(1);

    await surface.until(() => standingReads.length === 2, 'the automatic uncertain leave check');
    await surface.setSessions(signedIn(subject, 'csrf-rotated'));
    await surface.until(
      () => standingReads.length === 3 && surface.hasText(m.realm_leave_uncertain()),
      'current standing and retained uncertain recovery after rotation',
    );
    lateCheck.resolve(viewer('none', 'obsolete-key'));
    await surface.settle();
    expect(surface.hasText(m.realm_leave_uncertain())).toBe(true);
    expect(followThrough.invalidations).toEqual([]);
    expect(followThrough.routerInvalidations()).toBe(0);

    const settlement = [viewer('member'), viewer('member'), viewer('member'), viewer('none')];
    readMembership = async () => settlement.shift() ?? viewer('none');
    globalThis.setTimeout = ((callback: () => void, delay = 0) => {
      delays.push(delay);
      queueMicrotask(callback);
      return 0;
    }) as typeof globalThis.setTimeout;
    await click(surface, m.realm_leave_retry_same());
    await surface.until(
      () => surface.host.textContent?.includes(m.realm_join()) ?? false,
      'current accepted leave settlement',
    );

    expect(membershipCommands).toEqual([
      { data: { realmId, action: 'leave', idempotencyKey }, headers: { 'X-CSRF-Token': 'csrf-original' } },
      { data: { realmId, action: 'leave', idempotencyKey }, headers: { 'X-CSRF-Token': 'csrf-original' } },
    ]);
    expect(standingReads.length - 3).toBe(4);
    expect(delays.filter((delay) => delay > 0)).toEqual([500, 1500, 3000]);
    expect(followThrough.invalidations).toEqual([['my-realms'], ['follow-state', subject, realmId]]);
    expect(followThrough.routerInvalidations()).toBe(1);
    expect(surface.host.textContent).not.toContain(m.realm_leave_uncertain());
  } finally {
    globalThis.setTimeout = originalSetTimeout;
    await surface.dispose();
  }
});

test('closed joins recover only through an explicit current admission check and a separate join', async () => {
  resetFixtures();
  readMembership = async () => viewer('none');
  sendMembership = async () => ({ outcome: 'closed' });
  const surface = await makeSurface();
  try {
    await surface.until(() => surface.hasText(m.realm_join()), 'initial join admission');
    await click(surface, m.realm_join());
    for (const failure of [null, new Error('Kernel Realm participation read failed')]) {
      readMembership = async () => {
        if (failure) throw failure;
        return null;
      };
      await click(surface, m.realm_membership_retry());
      await surface.until(() => surface.hasText(m.realm_membership_unavailable()), 'unavailable admission');
      expect(surface.hasText(m.realm_change_closed())).toBe(true);
      expect(surface.button(m.realm_membership_retry()).disabled).toBe(false);
    }
    const obsolete = deferred<RealmViewer | null>();
    readMembership = () => obsolete.promise;
    await act(async () => {
      surface.button(m.realm_membership_retry()).click();
      surface.button(m.realm_membership_retry()).click();
    });
    await surface.until(() => standingReads.length === 4, 'one explicit admission read');
    expect(surface.button(m.realm_membership_retry()).disabled).toBe(true);
    expect(membershipCommands).toHaveLength(1);
    readMembership = async () => viewer('banned');
    await surface.setSessions(signedIn(subject, 'csrf-rotated'));
    await surface.until(
      () => standingReads.length === 5 && !surface.hasText(m.realm_membership_loading()),
      'new caller',
    );
    obsolete.resolve(viewer('none', 'obsolete-key'));
    await surface.settle();
    expect(surface.hasText(m.realm_change_closed())).toBe(true);
    expect(surface.hasText(m.realm_join())).toBe(false);
    readMembership = async () => viewer('none', 'reopened-key');
    await click(surface, m.realm_membership_retry());
    await surface.until(() => surface.hasText(m.realm_join()), 'observed reopening');
    expect(surface.hasText(m.realm_change_closed())).toBe(false);
    expect(membershipCommands).toHaveLength(1);
    readMembership = async () => viewer('member');
    sendMembership = async () => ({ outcome: 'accepted', workflowId: 'reopened-join' });
    await click(surface, m.realm_join());
    await surface.until(() => surface.hasText(m.realm_leave()), 'current joined membership');
    expect(membershipCommands).toHaveLength(2);
    expect(membershipCommands[1]).toEqual({
      data: { realmId, action: 'join', idempotencyKey: 'reopened-key' },
      headers: { 'X-CSRF-Token': 'csrf-rotated' },
    });
  } finally {
    await surface.dispose();
  }
});

test('refused leave recovery requires a current standing check before it releases the original intent', async () => {
  resetFixtures();
  sendMembership = async () => ({ outcome: 'refused', effect: 'not-applied' });
  const surface = await makeSurface();
  try {
    await surface.until(() => standingReads.length === 1, 'initial shared standing');
    await click(surface, m.realm_leave());
    await surface.until(() => surface.hasText(m.realm_leave_refused()), 'refused leave recovery');
    const before = standingReads.length;
    await click(surface, m.realm_leave_check_before_retry());
    await surface.until(
      () => !surface.hasText(m.realm_leave_refused()) && surface.button(m.realm_leave()).disabled === false,
      'current standing after refusal',
    );
    expect(standingReads.length).toBe(before + 1);
    expect(membershipCommands).toHaveLength(1);
  } finally {
    await surface.dispose();
  }
});

test('Realm and QueryClient replacement plus unmount prevent late standing cache writes', async () => {
  resetFixtures();
  const oldRealmRead = deferred<RealmViewer | null>();
  const newRealmRead = deferred<RealmViewer | null>();
  readMembership = async (id) => (id === realmId ? oldRealmRead.promise : newRealmRead.promise);
  const surface = await makeSurface();
  const nextClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  nextClient.setQueryData(sessionModule.sessionQuery.queryKey, signedIn());
  try {
    await surface.until(() => standingReads.length === 1, 'the original Realm standing read');
    await surface.updateConfig({ realmId: nextRealmId }, nextClient);
    await surface.until(() => standingReads.includes(nextRealmId), 'the replacement Realm QueryClient read');
    expect(surface.host.textContent).not.toContain(m.realm_leave());

    oldRealmRead.resolve(viewer('banned', 'old-realm-key'));
    await surface.settle();
    expect(surface.client.getQueryData(['realm-membership', realmId, subject])).toBeUndefined();
    expect(nextClient.getQueryData(['realm-membership', nextRealmId, subject])).toBeUndefined();

    await surface.dispose();
    newRealmRead.resolve(viewer('member', 'late-unmount-key'));
    await Promise.resolve();
    await Promise.resolve();
    expect(nextClient.getQueryData(['realm-membership', nextRealmId, subject])).toBeUndefined();
  } finally {
    nextClient.clear();
    if (surface.host.isConnected) await surface.dispose();
  }
});

test('native join advice retries and retires across fetching, equal observations, remount and A-B-A', async () => {
  resetFixtures();
  const oldA = deferred<RealmJoinAdvice>();
  const oldB = deferred<RealmJoinAdvice>();
  const replacement = deferred<RealmJoinAdvice>();
  const equalReplacement = deferred<RealmJoinAdvice>();
  const remountRead = deferred<RealmJoinAdvice>();
  let read = 0;
  readJoinAdvice = async () => {
    read++;
    if (read === 1) return { state: 'unavailable' };
    if (read === 2) return oldA.promise;
    if (read === 3) return oldB.promise;
    if (read === 4) return { state: 'current', allowed: true };
    if (read === 5) return replacement.promise;
    if (read === 6) return equalReplacement.promise;
    if (read === 7) return remountRead.promise;
    return { state: 'current', allowed: false };
  };
  const config = { realmId, nativeObservation: nativeHome('none') };
  const surface = await makeSurface(config);
  let remounted: Awaited<ReturnType<typeof makeSurface>> | undefined;
  try {
    await surface.until(
      () => joinAdviceReads.length === 1 && surface.hasText(m.realm_membership_unavailable()),
      'unavailable advice',
    );
    expect(surface.host.textContent).not.toContain(m.realm_join());
    await click(surface, m.realm_membership_retry());
    await surface.until(
      () => joinAdviceReads.length === 2 && surface.hasText(m.realm_membership_loading()),
      'a retried pending read',
    );
    expect(surface.host.textContent).not.toContain(m.realm_join());

    await surface.setSessions(signedIn(replacementSubject, 'csrf-other'));
    await surface.until(
      () => joinAdviceReads.length === 3 && surface.hasText(m.realm_membership_loading()),
      'replacement account advice',
    );
    await surface.setSessions(signedIn());
    await surface.until(() => joinAdviceReads.length === 4 && surface.hasText(m.realm_join()), 'fresh A advice');
    oldA.resolve({ state: 'current', allowed: false });
    oldB.resolve({ state: 'current', allowed: false });
    await surface.settle();
    expect(surface.hasText(m.realm_join())).toBe(true);

    const key = ['realm-membership-advice', realmId] as const;
    void surface.client.invalidateQueries({ queryKey: key });
    await surface.until(
      () => joinAdviceReads.length === 5 && surface.hasText(m.realm_membership_loading()),
      'advice invalidation',
    );
    expect(surface.host.textContent).not.toContain(m.realm_join());
    replacement.resolve({ state: 'current', allowed: true });
    await surface.until(() => surface.hasText(m.realm_join()), 'advice after invalidation');

    await surface.updateConfig({ realmId, nativeObservation: nativeHome('none') });
    await surface.until(
      () => joinAdviceReads.length === 6 && surface.hasText(m.realm_membership_loading()),
      'equal observation replacement',
    );
    equalReplacement.resolve({ state: 'current', allowed: true });
    await surface.until(() => surface.hasText(m.realm_join()), 'replacement observation advice');

    const sameClient = surface.client;
    await surface.dispose(true);
    remounted = await makeSurface(config, sameClient);
    await remounted.until(
      () => joinAdviceReads.length === 7 && remounted!.hasText(m.realm_membership_loading()),
      'remount advice read',
    );
    expect(remounted.host.textContent).not.toContain(m.realm_join());
    remountRead.resolve({ state: 'current', allowed: true });
    await remounted.until(() => remounted!.hasText(m.realm_join()), 'advice after remount');
  } finally {
    await surface.dispose();
    if (remounted) await remounted.dispose();
  }
});

test('native uncertain join retains its original command through A-B-A and remount for retry or discard', async () => {
  resetFixtures();
  const staleB = deferred<RealmJoinAdvice>();
  let adviceReads = 0;
  readJoinAdvice = async () => {
    adviceReads++;
    return adviceReads === 2 ? staleB.promise : { state: 'current', allowed: true };
  };
  sendMembership = async () => ({ outcome: 'refused', effect: 'unknown' });
  const config = { realmId, nativeObservation: nativeHome('none') };
  const surface = await makeSurface(config);
  let remounted: Awaited<ReturnType<typeof makeSurface>> | undefined;
  try {
    await surface.until(() => surface.hasText(m.realm_join()), 'native join advice');
    await click(surface, m.realm_join());
    await surface.until(() => surface.hasText(m.realm_membership_command_uncertain()), 'uncertain native join');
    expect(membershipCommands).toHaveLength(1);
    expect(membershipCommands[0]).toEqual({
      data: { realmId, action: 'join', idempotencyKey: expect.any(String) },
      headers: { 'X-CSRF-Token': 'csrf-original' },
    });

    await surface.setSessions(signedIn(replacementSubject, 'csrf-other'));
    await surface.until(() => joinAdviceReads.length === 2, 'replacement account read');
    await surface.setSessions(signedIn(subject, 'csrf-rotated'));
    await surface.until(() => surface.hasText(m.realm_membership_command_uncertain()), 'returned actor recovery');
    staleB.resolve({ state: 'current', allowed: false });
    await surface.settle();
    expect(surface.hasText(m.realm_membership_command_uncertain())).toBe(true);
    expect(membershipCommands).toHaveLength(1);

    const sameClient = surface.client;
    await surface.dispose(true);
    remounted = await makeSurface(config, sameClient);
    await remounted.setSessions(signedIn(subject, 'csrf-final'));
    await remounted.until(
      () => remounted!.hasText(m.realm_membership_command_uncertain()) && !!remounted!.host.querySelector('button'),
      'retained command after remount',
    );
    const retry = [...remounted.host.querySelectorAll('button')].find(
      (button) => button.textContent === m.realm_membership_command_retry(),
    );
    expect(retry).toBeDefined();
    await click(remounted, m.realm_membership_command_retry());
    await remounted.until(() => membershipCommands.length === 2, 'deliberate same-key retry');
    expect(membershipCommands[1]).toEqual(membershipCommands[0]);
    expect(membershipCommands[1].headers['X-CSRF-Token']).toBe('csrf-original');
    await remounted.until(
      () => remounted!.hasText(m.realm_membership_command_discard()),
      'fresh standing before discard',
    );
    await click(remounted, m.realm_membership_command_discard());
    await remounted.until(() => remounted!.hasText(m.realm_join()), 'join control after discard');
    expect(membershipCommands).toHaveLength(2);
  } finally {
    await surface.dispose();
    if (remounted) await remounted.dispose();
  }
});

test.each(['accepted', 'refused'] as const)(
  'native %s completion requires acknowledgement and committed refreshed membership',
  async (outcome) => {
    resetFixtures();
    sendMembership = async () => (outcome === 'accepted' ? { outcome, workflowId: 'native-completion' } : { outcome });
    const completions: import('../src/community/realm-membership').RealmMembershipCompletion[] = [];
    const onCompleted = (receipt: import('../src/community/realm-membership').RealmMembershipCompletion) => {
      expect(surface.host.querySelector('[data-member-state]')?.getAttribute('data-member-state')).toBe('member');
      expect(surface.hasText(m.realm_membership_command_uncertain())).toBe(false);
      expect(receipt.current()).toBe(true);
      completions.push(receipt);
      return false;
    };
    const surface = await makeSurface({ realmId, nativeObservation: nativeHome('none'), onCompleted });
    try {
      await surface.until(() => surface.hasText(m.realm_join()), 'native join advice');
      await click(surface, m.realm_join());
      const message =
        outcome === 'accepted' ? m.realm_membership_join_accepted() : m.realm_membership_command_uncertain();
      await surface.until(() => surface.hasText(message), 'native command settlement');
      expect(completions).toHaveLength(0);
      await surface.updateConfig({ realmId, nativeObservation: nativeHome('member'), onCompleted });
      await surface.settle();
      expect(completions).toHaveLength(outcome === 'accepted' ? 1 : 0);
      expect(surface.hasText(m.realm_membership_command_uncertain())).toBe(outcome !== 'accepted');
      await surface.settle();
      expect(completions).toHaveLength(outcome === 'accepted' ? 1 : 0);
    } finally {
      await surface.dispose();
      expect(completions.every((receipt) => !receipt.current() && !receipt.focusEligible())).toBe(true);
    }
  },
);

test('an accepted join follows a delayed Home and stops on a failed check without another write', async () => {
  resetFixtures();
  const receipt = deferred<MembershipResult>();
  sendMembership = () => receipt.promise;
  const confirmation = deferred<void>();
  let reads = 0;
  let completions = 0;
  const config = {
    realmId,
    nativeObservation: nativeHome(),
    sourceIdentity: 'same-realm-head',
    onCheckMembership: async () => {
      reads++;
      if (reads === 2) throw new Error('Home unavailable');
      if (reads === 3) await confirmation.promise;
    },
    onCompleted: () => {
      completions++;
      return false;
    },
  };
  const surface = await makeSurface(config);
  const followThrough = observeFollowThrough(surface);
  try {
    await surface.until(() => surface.hasText(m.realm_join()), 'native join advice');
    await click(surface, m.realm_join());
    expect(surface.hasText(m.realm_membership_command_uncertain())).toBe(false);
    expect(surface.hasText(m.realm_membership_retry())).toBe(false);
    expect(reads).toBe(0);
    await act(async () => receipt.resolve({ outcome: 'accepted', workflowId: 'accepted' }));
    await surface.until(() => reads === 1 && surface.hasText(m.realm_membership_join_accepted()), 'accepted join');
    await surface.updateConfig({ ...config, nativeObservation: nativeHome() });
    expect(reads).toBe(1);
    expect(surface.hasText(m.realm_membership_join_accepted())).toBe(true);
    expect(surface.hasText(m.realm_membership_command_retry())).toBe(false);
    expect(surface.hasText(m.realm_membership_command_discard())).toBe(false);
    expect(surface.hasText(m.realm_membership_retry())).toBe(false);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 550));
    });
    expect(surface.hasText(m.realm_membership_pending_unavailable())).toBe(true);
    await click(surface, m.realm_membership_retry());
    expect(surface.hasText(m.realm_membership_retry())).toBe(false);
    expect(surface.hasText(m.realm_membership_checking())).toBe(true);
    expect(completions).toBe(0);
    await surface.updateConfig({ ...config, nativeObservation: nativeHome('member') });
    await act(async () => confirmation.resolve());
    await surface.settle();
    expect(completions).toBe(1);
    expect(surface.hasText(m.realm_membership_retry())).toBe(false);
    expect(reads).toBe(3);
    expect(followThrough.routerInvalidations()).toBe(0);
    expect(followThrough.invalidations.filter(([key]) => key === 'my-realms')).toHaveLength(1);
    expect(membershipCommands).toHaveLength(1);
    expect(joinAdviceReads).toHaveLength(1);
  } finally {
    await surface.dispose();
  }
});

test.each(['equal', 'denied', 'A-B-A', 'head', 'session'] as const)(
  'native acknowledgement cannot cross a %s replacement',
  async (replacement) => {
    resetFixtures();
    sendMembership = async () => ({ outcome: 'accepted', workflowId: 'retired-completion' });
    const initial = nativeHome('none');
    let completions = 0;
    const onCompleted = () => {
      completions++;
      return false;
    };
    const config = {
      realmId,
      nativeObservation: initial,
      onCompleted,
      ...(replacement === 'head' || replacement === 'session' ? { sourceIdentity: 'first-head' } : {}),
    };
    const surface = await makeSurface(config);
    try {
      await surface.until(() => surface.hasText(m.realm_join()), 'native join advice');
      await click(surface, m.realm_join());
      await surface.until(() => surface.hasText(m.realm_membership_join_accepted()), 'acknowledged join');
      if (replacement === 'session') {
        await surface.setSessions(signedIn(replacementSubject, 'csrf-other'), signedIn(subject, 'csrf-original'));
      } else {
        const replaced = nativeHome('none');
        if (replacement === 'denied') replaced.viewer = { state: 'denied' };
        await surface.updateConfig({
          ...config,
          nativeObservation: replaced,
          ...(replacement === 'head' ? { sourceIdentity: 'other-head' } : {}),
        });
        if (replacement === 'A-B-A') await surface.updateConfig(config);
      }
      await surface.until(() => surface.hasText(m.realm_membership_command_uncertain()), 'retired acknowledgement');
      await surface.updateConfig({ ...config, nativeObservation: nativeHome('member') });
      await surface.settle();
      expect(completions).toBe(0);
      expect(surface.hasText(m.realm_membership_command_uncertain())).toBe(true);
      await click(surface, m.realm_membership_command_discard());
      expect(surface.hasText(m.realm_membership_command_uncertain())).toBe(false);
    } finally {
      await surface.dispose();
    }
  },
);
