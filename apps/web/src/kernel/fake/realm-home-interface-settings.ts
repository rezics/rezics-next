import type { AccessSnapshot } from '../../accounts/resource-access/data';
import type { ReadingScheduleEntry } from '../../community/reading-schedule';
import type { InstalledRealmBanPage } from '../../community/realm-bans';
import type { NativeRealmHomePage } from '../../community/realm-home-native';
import { boardPinAdviceInput } from '../../threads/board-pins/advice';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';
import { interfaceRealmHome, interfaceRealmId, interfaceSpaceId } from './realm-home-interface';

const home = interfaceRealmHome(true);
export const realmSettingsOwnerId = home.realm.creator!;

function ownerRequest(request: Request): boolean {
  return (
    storyAccountId() === realmSettingsOwnerId && request.headers.get('authorization') === 'Bearer recorded-story-token'
  );
}

const realmPath = `/v1/realms/${interfaceRealmId}`;
const spacePath = `/v1/spaces/${interfaceSpaceId}`;
const publicationPath = `/v1/publication-places/${interfaceRealmId}`;
const pinnedThreads = new Set<string>();
let pinRevision = 0;

export function prepareRealmModerationFixture() {
  pinnedThreads.clear();
  pinRevision = 0;
  return () => {
    pinnedThreads.clear();
    pinRevision = 0;
  };
}

function discussionRequest(request: Request) {
  return ownerRequest(request) && new URL(request.url).searchParams.get('kind') === 'discussion';
}
const readingSchedule: ReadingScheduleEntry[] = [];
const realmActions = [
  { action: 'realm:manage', operations: ['realm.update'] },
  { action: 'realm:ban', operations: ['realm.bans'] },
  { action: 'moderation:read_reports', operations: ['realm.reports'] },
];
const spaceActions = [
  { action: 'space:manage', operations: ['space.remove'] },
  { action: 'moderation:read_reports', operations: ['space.reports'] },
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
    spaceId: interfaceSpaceId,
    spaceTitle: home.space.title,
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

/** Owner-only responses for the Settings preview. Member and anonymous reads fall through to Realm home. */
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `${realmPath}/home`,
    story: ({ request }) => {
      if (!ownerRequest(request)) return;
      const base = interfaceRealmHome(true, new URL(request.url).searchParams.getAll('languages'));
      if (base.actions.state !== 'current') throw new Error('The Settings fixture requires current Realm actions.');
      const presentation = { ...base.presentation, readingSchedule };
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
    path: spacePath,
    story: ({ request }) => {
      if (!ownerRequest(request)) return;
      return {
        status: 200,
        space: home.space,
        community: { ...home.presentation, join: { membership: 'member', action: null } },
      };
    },
  },
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      if (!ownerRequest(request)) return;
      const { resources } = (await request.json()) as { resources: { id: string; type: string }[] };
      const advice = (resource: (typeof resources)[number]) => {
        if (resource.type === 'community.realm' && resource.id === interfaceRealmId) return realmActions;
        if (resource.type === 'community.space' && resource.id === interfaceSpaceId) return spaceActions;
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
      { kind: 'space', id: interfaceSpaceId, path: spacePath, head: home.space.headRevisionId, mayRemove: true },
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
    story: ({ request }) => (ownerRequest(request) ? { status: 200, ...bans } : undefined),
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
