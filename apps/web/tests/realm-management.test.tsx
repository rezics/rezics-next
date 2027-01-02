import { installLayoutGlobals } from './support/dom-globals.ts';
import { catalogueContext, realmContinuity } from './helpers/realm-continuity';
import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { act, createContext, useContext, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CommunityVisitApplication } from '../src/community/contract/visit';
import type { RealmPageData } from '../src/community/realm-page-model';
import type { CommunityModerationAdvice } from '../src/moderation/community/admission';
import type { Section } from '../src/community/realm-management/sections';
import type { RealmAppsCommand } from '../src/community/realm-management/apps-command';
import type { RealmAppQuery } from '../src/community/realm-app-directory-data';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/realms/one/manage' });
const restoreDomGlobals = installLayoutGlobals(window, {
  location: window.location,
  HTMLInputElement: window.HTMLInputElement,
  scrollTo: window.scrollTo.bind(window),
});

const sessionQuery = { queryKey: ['session'] as const };
const session = { state: 'signed-in' as const, subject: '0192f3a0-6c1e-7b2a-9d4e-000000000040', csrfToken: 'test' };
const realmId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const target = { kind: 'realm' as const, id: realmId };
const none = { targets: [], banRealmId: null };
let advice: CommunityModerationAdvice = none;
let setupReads = 0;
let appearanceVisits = 0;

const unavailable = '00000000-0000-4000-8000-000000000001';
const listed = '00000000-0000-4000-8000-000000000002';
const head = realmContinuity(realmId, catalogueContext).headRevisionId;
const appReads: RealmAppQuery[] = [];
const appWrites: { data: RealmAppsCommand; headers: Record<string, string> }[] = [];
mock.module('../src/community/realm-app-directory', () => ({
  readRealmApps: async ({ data }: { data: RealmAppQuery }) => {
    appReads.push(data);
    return {
      issuer: 'https://auth.test',
      apps:
        data.after === unavailable || data.appIds?.includes(listed)
          ? [{ app_id: listed, name: 'Reading list', organization: null, homepage: 'https://books.test/' }]
          : [],
      next: data.appIds || data.after ? null : unavailable,
    };
  },
}));
const appChecks: unknown[] = [];
mock.module('../src/community/realm-management/editor-read', () => ({
  readRealmEditor: async ({ data }: { data: unknown }) => {
    appChecks.push(data);
    return { kind: 'apps', head: '0192f3a0-6c1e-7b2a-9d4e-000000000003', appIds: [listed] };
  },
}));
mock.module('../src/community/realm-management/apps-action', () => ({
  saveRealmApps: async (input: (typeof appWrites)[number]) => {
    appWrites.push(structuredClone(input));
    if (appWrites.length === 1) throw new Error('Response lost');
    return { kind: 'saved', head: '0192f3a0-6c1e-7b2a-9d4e-000000000003' };
  },
}));
let namedRealmId = realmId;
const readerOrigin = { kind: 'signed-in', subject: session.subject };
mock.module('../src/community/realm-actions', () => ({
  locateRealmPage: async () => ({ kind: 'redirect', address: 'reading', readerOrigin }),
  readRealmPage: async () => ({
    realm: {
      id: namedRealmId,
      address: 'reading',
      title: 'Reading circle',
      visibility: 'public',
      boards: [],
      published: [],
      viewer: null,
      credentialMode: 'session',
    },
    readerOrigin,
  }),
}));
mock.module('../src/session/query', () => ({ sessionQuery }));
const classificationAdmission = new Set<string>();
let policyReads = 0;
let policyUnavailable = false;
mock.module('../src/kernel/exposure', () => ({
  useOperationAdmission: (operation: string) => (classificationAdmission.has(operation) ? 'available' : 'denied'),
}));
mock.module('../src/community/realm-management/discussion-fields/actions', () => ({
  readDiscussionFields: async () => {
    policyReads++;
    if (policyUnavailable) return { kind: 'unavailable' };
    return { kind: 'ready', policy: { policyRevision: 1, subjects: [], fields: [] } };
  },
  writeDiscussionFields: async () => {
    throw new Error('The operation is closed');
  },
}));
mock.module('../src/moderation/community/entry', () => ({
  useCommunityModerationAdvice: () => advice,
  CommunityQueueLinks: () => <a href="/reports">Realm reports</a>,
}));
mock.module('../src/community/realm-setup-page', () => ({
  useRealmSetupRead: () => {
    setupReads++;
    return undefined;
  },
  RealmSetupEntry: () => null,
}));
mock.module('../src/community/realm-presentation-panel', () => ({
  RealmAppearancePanel: () => {
    appearanceVisits++;
    return <input aria-label="Rules" />;
  },
}));
mock.module('../src/community/realm-bans-panel', () => ({ RealmBansPanel: () => <div>Private bans</div> }));
mock.module('../src/community/container-lifecycle-controls', () => ({
  ContainerLifecyclePanel: ({ onRestriction }: { onRestriction: (state: 'removed') => void }) => (
    <button data-recovery onClick={() => onRestriction('removed')}>
      Lifecycle receipt
    </button>
  ),
}));
mock.module('../src/community/realm-community/publication-controls', () => ({ RealmDiscussionSlowMode: () => null }));
mock.module('../src/community/reading-schedule-view', () => ({ ReadingScheduleEditor: () => null }));

const { createRoot } = await import('react-dom/client');
const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } = await import('@tanstack/react-router');
const { isSignedInPath } = await import('../src/session/guard');
const { readRealmById } = await import('../src/community/realm-management/route-read');
const { RealmManagement } = await import('../src/community/realm-management/workspace');
const { RealmManagementEntry } = await import('../src/community/realm-management/entry');
const { bindRealmPageResult, captureRealmPageAdmission, RealmPageLifetimeHost, releaseRealmPageSessionSource } =
  await import('../src/community/realm-page-lifetime');
const { m } = await import('../src/paraglide/messages.js');
const { appCopy } = await import('../src/community/realm-management/apps-messages');

const app: CommunityVisitApplication = {
  session,
  locale: 'en',
  href: `/en/realms/${realmId}/manage`,
  operationsIdentity: undefined,
  Heading: () => null,
  Follow: () => null,
  ResourceAccess: () => null,
  Departure: ({ children }) => children,
  reading: () => {
    throw new Error('Management must not open the public shelves');
  },
  publicationHref: () => '',
  coverSrc: () => '',
};
const Frame = createContext<ReactNode>(null);
const host = document.createElement('main');
document.body.append(host);
const router = createRouter({
  routeTree: createRootRoute({ component: () => useContext(Frame) }),
  history: createMemoryHistory({ initialEntries: [app.href] }),
});
await router.load();
const cache = new QueryClient();
let root: ReturnType<typeof createRoot> | undefined;
function read(
  manage: boolean,
  contextId: string | null = catalogueContext,
  appIds?: string[],
  visibility: 'public' | 'protected' = 'public',
) {
  cache.setQueryData(sessionQuery.queryKey, session);
  const page: RealmPageData = {
    realm: {
      id: realmId,
      continuity: realmContinuity(realmId, contextId),
      title: 'Reading circle',
      address: 'reading',
      visibility,
      boards: [],
      published: [],
      viewer: null,
      credentialMode: 'session',
      ...(appIds
        ? {
            nativeSource: {
              realm: {
                headRevisionId: head,
                discoverability: visibility === 'protected' ? 'hidden' : 'listed',
                joinPolicy: visibility === 'protected' ? 'invite_only' : 'open',
                appIds,
                presentation: { avatarMediaId: null, bannerMediaId: null, rules: null },
              },
            },
          }
        : {}),
      nativeObservation: {
        viewer: { state: 'member', membership: 'none' },
        actions: {
          manage: manage ? 'admitted' : 'denied',
          join: 'denied',
          leave: 'denied',
          claim: 'denied',
          participate: 'admitted',
        },
      },
    },
  };
  const original = captureRealmPageAdmission(cache, { target, locale: 'en', credentialMode: 'session' });
  const admission = bindRealmPageResult(page, original, { kind: 'signed-in', subject: session.subject })!;
  return { page, admission };
}

async function show(source: ReturnType<typeof read>, section: Section, entry?: ReactNode) {
  root ??= createRoot(host);
  await act(async () => {
    root!.render(
      <Frame.Provider
        value={
          <RealmPageLifetimeHost {...source} target={target} locale="en" credentialMode="session">
            {entry ?? <RealmManagement application={app} page={source.page} search={{ section }} />}
          </RealmPageLifetimeHost>
        }
      >
        <QueryClientProvider client={cache}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </Frame.Provider>,
    );
  });
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  releaseRealmPageSessionSource(cache);
  cache.clear();
  namedRealmId = realmId;
  advice = none;
  setupReads = appearanceVisits = 0;
  policyReads = 0;
  policyUnavailable = false;
  classificationAdmission.clear();
  appReads.length = appWrites.length = appChecks.length = 0;
});
afterAll(async () => {
  router.history.destroy();
  mock.restore();
  await window.happyDOM.close();
  restoreDomGlobals();
});

test('an ID workspace resolves a name under a fresh read and declines a reassigned address', async () => {
  expect(isSignedInPath(`/zh-Hant/realms/${realmId}/manage`)).toBe(true);
  expect(isSignedInPath(`/zh-Hant/realms/${realmId}`)).toBe(false);
  cache.setQueryData(sessionQuery.queryKey, session);
  const visit = () =>
    readRealmById({ client: cache, credentialMode: 'session', signal: new AbortController().signal }, realmId);
  const result = await visit();
  expect(result.admission.target).toEqual({ kind: 'address', address: 'reading' });
  expect(result.admission.readerOrigin).toEqual(readerOrigin);
  expect(result.page.realm.id).toBe(realmId);
  namedRealmId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
  await expect(visit()).rejects.toMatchObject({ isNotFound: true });
});

function workspaceLinks() {
  return [...host.querySelectorAll<HTMLAnchorElement>('[data-shell-context-navigation] a')].map((link) => {
    const url = new URL(link.href);
    if (url.pathname === `/realms/${realmId}/manage`) return url.searchParams.get('section') ?? 'overview';
    return url.pathname;
  });
}

test('direct member and narrower visits never mount setup or appearance, including after queue revocation', async () => {
  const source = read(false);
  await show(source, 'settings');
  expect(host.textContent).toContain(m.access_denied());
  expect(host.querySelector('a')?.getAttribute('href')).toBe('/en/realms/by-address/reading');
  expect(workspaceLinks()).toEqual([]);
  advice = { ...none, targets: [target] };
  await show(source, 'moderation');
  expect(host.textContent).toContain('Realm reports');
  expect(workspaceLinks()).toEqual(['overview', 'moderation']);
  expect(host.querySelector('a[href*="/insights/"]')).toBeNull();
  advice = { ...none, discussionRealmId: realmId };
  await show(source, 'moderation');
  expect(workspaceLinks()).toEqual(['overview', 'moderation', `/insights/realms/${realmId}`]);
  expect(host.querySelector('a[href*="/insights/participation/"]')).toBeNull();
  expect(host.querySelector('a[href*="/library/follow-counts"]')).toBeNull();
  expect(host.querySelector(`a[href*="place=${realmId}"]`)).not.toBeNull();
  advice = { ...none, banRealmId: realmId };
  await show(source, 'bans');
  expect(host.textContent).toContain('Private bans');
  expect(workspaceLinks()).toEqual(['overview', 'bans']);
  expect(host.querySelector('a[href*="/insights/"]')).toBeNull();
  namedRealmId = realmId;
  advice = none;
  await show(source, 'bans');
  expect(host.textContent).not.toContain('Private bans');
  expect(workspaceLinks()).toEqual([]);
  expect(host.textContent).toContain(m.access_denied());
  await show(source, 'appearance');
  expect(setupReads).toBe(0);
  expect(appearanceVisits).toBe(0);
});

test('a protected Realm without a catalogue needs both policy read and write admission to enter or retain the editor', async () => {
  const policy = 'realm.discussion_classifications';
  const edit = 'realm.discussion_fields_set';
  const source = read(true, null, undefined, 'protected');
  for (const operation of [policy, edit]) {
    classificationAdmission.clear();
    classificationAdmission.add(operation);
    await show(source, 'classification');
    expect(workspaceLinks()).not.toContain('classification');
    expect(host.textContent).toContain(m.access_denied());
    expect(policyReads).toBe(0);
  }
  classificationAdmission.add(policy).add(edit);
  await show(source, 'overview');
  expect(workspaceLinks()).toContain('classification');
  expect(policyReads).toBe(0);
  await show(source, 'classification');
  expect(policyReads).toBe(1);
  const add = [...host.querySelectorAll('button')].find((button) => button.textContent === m.rfm_add_field());
  await act(async () => {
    add!.click();
  });
  const draft = host.querySelector('input')!;
  await show(source, 'overview');
  expect(draft.closest('[inert]')).not.toBeNull();
  policyUnavailable = true;
  await show(source, 'classification');
  expect(host.textContent).toContain(m.rfm_unavailable());
  expect(draft.closest('[inert]')).not.toBeNull();
  policyUnavailable = false;
  const retry = [...host.querySelectorAll('button')].find((button) => button.textContent === m.status_retry());
  await act(async () => {
    retry!.click();
  });
  expect(host.contains(draft)).toBe(true);
  expect(draft.closest('[inert]')).toBeNull();
  classificationAdmission.delete(policy);
  await show(source, 'classification');
  expect(host.contains(draft)).toBe(false);
  expect(host.textContent).toContain(m.access_denied());
});

test('only a manager can reach settings from an unconfigured publishing address', async () => {
  await show(read(true, null), 'publishing');
  expect(host.textContent).toContain(m.realm_catalogue_not_configured());
  expect(host.querySelector('a[href*="section=settings"]')).not.toBeNull();
  expect(host.querySelector('a[href*="view=publications"], a[href*="section=publishing"]')).toBeNull();
  expect(setupReads).toBe(0);
  await show(read(false, null), 'publishing');
  expect(host.textContent).toContain(m.access_denied());
  expect(host.querySelector('a[href*="section=settings"]')).toBeNull();
  await show(read(true), 'publishing');
  expect(host.querySelector('a[href*="view=publications"]')).not.toBeNull();
});

test('a manager keeps a draft across sections but loses it on an equal session replacement', async () => {
  const source = read(true);
  await show(source, 'overview');
  expect(workspaceLinks()).toEqual([
    'overview',
    'community',
    'publishing',
    'settings',
    'appearance',
    'lifecycle',
    `/insights/participation/${realmId}`,
    '/library/follow-counts',
  ]);
  const followers = host.querySelector<HTMLAnchorElement>('a[href*="/library/follow-counts"]')!;
  expect(followers.textContent).toContain(m.rwrealmcounts_followers());
  expect([...new URL(followers.href).searchParams]).toEqual([
    ['targetType', 'realm'],
    ['targetId', realmId],
  ]);
  expect(host.querySelector('a[href*="/insights/realms/"]')).toBeNull();
  expect(appearanceVisits).toBe(0);
  await show(source, 'appearance');
  const input = host.querySelector('input')!;
  input.value = 'Only the current operator can see this';
  await show(source, 'overview');
  expect(input.closest('[inert]')).not.toBeNull();
  await show(source, 'appearance');
  expect(host.querySelector('input')).toBe(input);
  expect(input.value).toContain('Only the current operator');
  expect(setupReads).toBe(0);
  await act(async () => {
    cache.setQueryData(sessionQuery.queryKey, { ...session });
  });
  expect(host.querySelector('input')).toBeNull();
  expect(host.querySelector('[data-shell-context-navigation]')).toBeNull();
  await show(read(false), 'appearance');
  expect(host.textContent).toContain(m.access_denied());
  expect(host.querySelector('input')).toBeNull();
});

test('only Settings resolves stored IDs, confirms a replacement across sparse pages and replays one lost save', async () => {
  const label = appCopy();
  const click = async (text: string) => {
    const control = [...host.querySelectorAll('button')].find((button) => button.textContent?.trim() === text);
    expect(control).toBeDefined();
    await act(async () => control!.click());
  };
  await show(read(false, catalogueContext, [unavailable]), 'settings');
  expect(host.textContent).not.toContain(label.title);
  const source = read(true, catalogueContext, [unavailable]);
  await show(source, 'overview');
  expect(appReads).toEqual([]);
  await show(source, 'settings');
  expect(appReads).toEqual([{ appIds: [unavailable] }]);
  expect(host.textContent).toContain(label.unlisted);
  expect(host.textContent).toContain(unavailable);
  await click(label.remove + ' 1');
  await click(label.browse);
  await act(async () => {
    await Bun.sleep(20);
  });
  expect(appReads).toEqual([{ appIds: [unavailable] }, {}, { after: unavailable }]);
  const detail = host.querySelector('a[href="https://auth.test/apps?app_id=' + listed + '"]');
  expect(detail?.getAttribute('referrerpolicy')).toBe('no-referrer');
  await click(label.add + ' Reading list');
  await click(label.review);
  expect(host.textContent).toContain(label.removed);
  expect(host.textContent).toContain(unavailable);
  expect(appWrites).toHaveLength(0);
  await click(label.confirm);
  expect(appWrites[0]).toMatchObject({
    data: { realmId, head, subject: session.subject, key: expect.any(String), appIds: [listed] },
    headers: { 'X-CSRF-Token': session.csrfToken },
  });
  await act(async () => {
    await Bun.sleep(20);
  });
  expect(host.textContent).toContain(label.unknown);
  expect(host.textContent).toContain(m.realm_appearance_matches());
  expect(appChecks).toEqual([{ realmId, subject: session.subject, field: 'apps' }]);
  expect(appWrites).toHaveLength(1);
  await show(source, 'overview');
  await show(source, 'settings');
  await click(m.realm_setup_retry());
  expect(appWrites).toEqual([appWrites[0]!, appWrites[0]!]);
  expect(host.textContent).toContain(label.saved);
  await act(async () => {
    cache.setQueryData(sessionQuery.queryKey, { ...session });
  });
  expect(host.textContent).not.toContain(label.title);
});

test('removal retires drafts and navigation while retaining the lifecycle receipt', async () => {
  const source = read(true);
  await show(source, 'appearance');
  await show(source, 'lifecycle');
  const receipt = host.querySelector('button[data-recovery]') as HTMLButtonElement;
  expect(host.querySelector('input')).not.toBeNull();
  await act(async () => receipt.click());
  expect(host.querySelector('button[data-recovery]')).toBe(receipt);
  expect(host.querySelector('input')).toBeNull();
  expect(host.querySelector('a')).toBeNull();
});

test('both public links open one workspace with a scoped return and no setup read', async () => {
  const source = read(true);
  for (const path of [`/en/realms/${realmId}`, '/en/realms/by-address/reading']) {
    const href = `${path}?view=classification`;
    await show(
      source,
      'overview',
      <RealmManagementEntry
        realm={source.page.realm}
        href={href}
        locale="en"
        permissions={{ manage: true, bans: false, reports: false, discussions: false }}
      />,
    );
    const link = host.querySelector('a')!;
    const destination = new URL(link.href);
    expect(destination.pathname).toBe(`/realms/${realmId}/manage`);
    expect(destination.searchParams.get('from')).toBe(href);
    expect(setupReads).toBe(0);
  }
});

test('each public address exposes only the entry granted to a narrow moderator', async () => {
  const source = read(false);
  for (const path of [`/en/realms/${realmId}`, '/en/realms/by-address/reading']) {
    for (const scope of ['reports', 'discussions', 'bans', 'none'] as const) {
      const href = `${path}?view=publications`;
      await show(
        source,
        'overview',
        <RealmManagementEntry
          realm={source.page.realm}
          href={href}
          locale="en"
          permissions={{
            manage: false,
            reports: scope === 'reports',
            discussions: scope === 'discussions',
            bans: scope === 'bans',
          }}
        />,
      );
      const links = host.querySelectorAll('a');
      expect(links).toHaveLength(scope === 'none' ? 0 : 1);
      if (scope === 'none') continue;
      const url = new URL(links[0]!.href);
      expect(url.pathname).toBe(`/realms/${realmId}/manage`);
      expect(url.searchParams.get('from')).toBe(href);
      expect(url.searchParams.get('section')).toBe(scope === 'bans' ? 'bans' : 'moderation');
    }
  }
  expect(setupReads).toBe(0);
  expect(appearanceVisits).toBe(0);
});
