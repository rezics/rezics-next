import type { AccessSnapshot } from '../../accounts/resource-access/model';
import type { ReadingScheduleEntry } from '../../community/reading-schedule';
import type { InstalledRealmBanPage } from '../../community/realm-bans';
import type { NativeRealmHomePage } from '../../community/realm-home-native';
import { boardPinAdviceInput } from '../../threads/board-pins/advice';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';
import { readingClub } from './realm-club';
import { interfaceRealmHome, interfaceRealmId, participationAccountId } from './realm-home-interface';

const home = interfaceRealmHome(true);
export const realmSettingsOwnerId = home.realm.creator!;
export const realmReportsReaderId = '01a1a800-0000-7000-8000-000000000110';
export const realmBanOperatorId = '01a1a800-0000-7000-8000-000000000111';

function ownerRequest(request: Request): boolean {
  return (
    storyAccountId() === realmSettingsOwnerId && request.headers.get('authorization') === 'Bearer recorded-story-token'
  );
}

const realmPath = `/v1/realms/${interfaceRealmId}`;
const publicationPath = `/v1/publication-places/${interfaceRealmId}`;
const pinnedThreads = new Set<string>();
let pinRevision = 0;
let concurrentPin = false;

export function prepareRealmModerationFixture(changed = false) {
  concurrentPin = changed;
  pinnedThreads.clear();
  pinRevision = 0;
  return () => {
    concurrentPin = false;
    pinnedThreads.clear();
    pinRevision = 0;
  };
}

function discussionRequest(request: Request) {
  return ownerRequest(request) && new URL(request.url).searchParams.get('kind') === 'discussion';
}
const readingSchedule: ReadingScheduleEntry[] = [
  {
    id: '01a1a800-0000-7000-8000-000000000112',
    date: new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10),
    reading: 'Compare the two translations of the fox’s farewell.',
    edition: { id: '01a1a800-0000-7000-8000-000000000113', label: 'The Little Prince · bilingual edition' },
  },
];
type Recovery = 'apps' | 'schedule' | 'interrupted' | 'denied';
const firstApp = '973cac10-9260-4095-ae53-4237c3b92fad';
export const latestRealmApp = '04b21a28-5031-4520-8e45-4b9cfbd8fb6b';
const latestHead = '01a1a800-0000-7000-8000-000000000123';
let recovery: { scenario: Recovery; sent: boolean } | undefined;
export function prepareRealmEditor(scenario: Recovery) {
  recovery = { scenario, sent: false };
  return () => {
    recovery = undefined;
  };
}

const realmActions = [
  { action: 'realm:manage', operations: ['realm.update', 'realm_address.change'] },
  { action: 'realm:ban', operations: ['realm.bans'] },
  { action: 'moderation:read_reports', operations: ['realm.reports', 'publication_place.reports'] },
];
const permissions: AccessSnapshot = {
  resource: { id: interfaceRealmId, route: 1, type: 'community.realm' },
  authority: { accountId: realmSettingsOwnerId, clientId: 'rezics-website', principalId: null },
  roles: [{ id: 'community.realm.owner', actions: ['realm:manage', 'access:grant'], delegable: true }],
  actions: ['realm:manage', 'access:grant'],
  identities: [],
  grants: [],
  next: null,
  mutationState: 'ready',
};
const bans: InstalledRealmBanPage = {
  items: [],
  next: null,
  context: {
    state: 'available',
    realmTitle: home.realm.title,
  },
  viewer: {
    accountId: realmSettingsOwnerId,
    clientId: 'rezics-website',
    requestedBy: null,
    authnEpoch: 1,
    unban: {
      state: 'permitted',
      operationId: 'realm.unban',
      action: 'realm:ban',
      resource: { route: 1, id: interfaceRealmId },
      reauthorizes: true,
    },
  },
  selected: { state: 'not-requested' },
};

/** Realm management decisions stay independent from the public membership fixture. */
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `${realmPath}/home`,
    story: ({ request }) => {
      if (!ownerRequest(request)) return;
      const base = interfaceRealmHome(true, new URL(request.url).searchParams.getAll('languages'));
      if (base.actions.state !== 'current') throw new Error('The Settings fixture requires current Realm actions.');
      if (recovery?.sent && recovery.scenario === 'denied') return { status: 403 };
      if (recovery?.scenario === 'apps')
        base.realm = { ...base.realm, appIds: [recovery.sent ? latestRealmApp : firstApp] };
      if (recovery?.sent) base.realm = { ...base.realm, headRevisionId: latestHead };
      const currentMeetings =
        recovery?.sent && recovery.scenario !== 'apps'
          ? readingSchedule.map((row) => ({
              ...row,
              reading: recovery?.scenario === 'interrupted' ? 'Read aloud.' : 'A different assignment.',
            }))
          : (readingClub()?.schedule ?? readingSchedule);
      const presentation = { ...base.presentation, readingSchedule: currentMeetings };
      const page: NativeRealmHomePage = {
        ...base,
        presentation,
        discussions:
          base.discussions.state === 'current'
            ? {
                ...base.discussions,
                pinRevision: String(pinRevision),
                threads: base.discussions.threads.map((row) => ({ ...row, pinned: pinnedThreads.has(row.thread.id) })),
              }
            : base.discussions,
        actions: {
          ...base.actions,
          manage: { state: 'available', method: 'GET', path: `${realmPath}/settings`, body: null, expectedStatus: 200 },
          leave: { state: 'prohibited', reason: 'not_authorized' },
        },
      };
      return { status: 200, ...page };
    },
  },
  {
    method: 'GET',
    path: realmPath,
    story: ({ request }) => {
      if (!ownerRequest(request) || recovery?.scenario !== 'apps') return;
      return { status: 200, realm: { ...home.realm, appIds: [firstApp] } };
    },
  },
  {
    method: 'PATCH',
    path: realmPath,
    story: async ({ request }) => {
      if (!ownerRequest(request) || !recovery) return;
      const data = (await request.json()) as { readingSchedule?: { reading: string }[]; appIds?: string[] };
      if (
        recovery.sent ||
        (recovery.scenario === 'apps'
          ? data.appIds?.length !== 0
          : data.readingSchedule?.[0]?.reading !== 'Read aloud.')
      )
        return { status: 422 };
      recovery.sent = true;
      return { status: recovery.scenario === 'interrupted' ? 503 : 409 };
    },
  },
  {
    method: 'POST',
    path: `${publicationPath}/pin-advice`,
    story: async ({ request }) => {
      if (!discussionRequest(request) || home.discussions.state !== 'current') return;
      const selection = boardPinAdviceInput(interfaceRealmId, await request.json());
      if (!selection) return { status: 422 };
      const rows = home.discussions.threads;
      if (
        (selection.pinRevision !== undefined && selection.pinRevision !== String(pinRevision)) ||
        selection.selected.some(
          ({ threadId, sourceRevisionId }) =>
            !rows.some(
              ({ thread }) =>
                thread.id === threadId &&
                thread.firstPost.availability === 'available' &&
                thread.firstPost.revisionId === sourceRevisionId,
            ),
        )
      )
        return { status: 200, state: 'stale' };
      return {
        status: 200,
        state: 'ready',
        viewer: { kind: 'account', id: realmSettingsOwnerId },
        management: 'allowed',
        placeId: interfaceRealmId,
        pinRevision: String(pinRevision),
        threads: selection.selected.map(({ threadId }) => {
          const pinned = pinnedThreads.has(threadId);
          return { threadId, pinned, actions: [pinned ? 'unpin' : 'pin'] };
        }),
      };
    },
  },
  {
    method: 'PUT',
    path: new RegExp(`^${publicationPath}/pins/([^/]+)$`),
    story: async ({ request, match }) => {
      if (!discussionRequest(request) || home.discussions.state !== 'current') return;
      const threadId = match?.[1];
      if (!threadId || !home.discussions.threads.some(({ thread }) => thread.id === threadId)) return;
      const body = (await request.json()) as { pinned?: boolean };
      if (typeof body.pinned !== 'boolean') return { status: 422 };
      if (concurrentPin) {
        concurrentPin = false;
        pinnedThreads.add(threadId);
        pinRevision++;
        return { status: 409 };
      }
      if (body.pinned !== pinnedThreads.has(threadId)) {
        if (body.pinned) pinnedThreads.add(threadId);
        else pinnedThreads.delete(threadId);
        pinRevision++;
      }
      return {
        status: 200,
        placeId: interfaceRealmId,
        threadId,
        pinned: body.pinned,
        pinPosition: body.pinned ? 1 : null,
      };
    },
  },
  {
    method: 'GET',
    path: `${realmPath}/presentation`,
    story: ({ request }) => {
      if (!ownerRequest(request)) return;
      return {
        status: 200,
        community: { ...home.presentation, join: { membership: 'member', action: null } },
      };
    },
  },
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      if (request.headers.get('authorization') !== 'Bearer recorded-story-token') return;
      const viewer = storyAccountId();
      // The public participation fixture owns this reader's exact Join advice.
      if (viewer === participationAccountId) return;
      const { resources } = (await request.json()) as { resources: { id: string; type: string }[] };
      const advice = (resource: (typeof resources)[number]) => {
        if (resource.type !== 'community.realm' || resource.id !== interfaceRealmId) return;
        if (viewer === realmSettingsOwnerId) return realmActions;
        if (viewer === realmReportsReaderId)
          return realmActions.filter((entry) => entry.action === 'moderation:read_reports');
        if (viewer === realmBanOperatorId) return realmActions.filter((entry) => entry.action === 'realm:ban');
        return [];
      };
      if (!resources.length || !resources.every(advice)) return;
      return {
        status: 200,
        resources: resources.map((resource) => ({ ...resource, viewerActions: advice(resource) })),
      };
    },
  },
  ...(
    [
      { kind: 'realm', id: interfaceRealmId, path: realmPath, head: home.realm.headRevisionId, mayRemove: false },
    ] as const
  ).map(({ kind, id, path, head, mayRemove }): FakeRoute => ({
    method: 'GET',
    path: `${path}/lifecycle`,
    story: ({ request }) => {
      if (!ownerRequest(request)) return;
      return {
        status: 200,
        container: {
          kind,
          id,
          state: 'active',
          headRevisionId: head,
          version: '1',
          removedAt: null,
          reason: null,
          removerRole: null,
          mayRemove,
          mayRestore: false,
        },
      };
    },
  })),
  {
    method: 'GET',
    path: `${realmPath}/bans`,
    story: ({ request }) => {
      const accountId = storyAccountId();
      if (
        request.headers.get('authorization') !== 'Bearer recorded-story-token' ||
        (accountId !== realmSettingsOwnerId && accountId !== realmBanOperatorId)
      )
        return;
      return { status: 200, ...bans, viewer: { ...bans.viewer, accountId } };
    },
  },
  {
    method: 'GET',
    path: '/v1/grants',
    story: ({ request }) => {
      if (ownerRequest(request) && new URL(request.url).searchParams.get('resourceId') === interfaceRealmId)
        return { status: 200, ...permissions };
    },
  },
];
