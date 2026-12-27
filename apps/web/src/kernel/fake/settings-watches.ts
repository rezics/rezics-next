import type { FakeRoute } from '../fake-modules';
import { interfaceRealmId, interfaceRealmTitle } from './realm-home-interface';
import { comparingEditions, featured } from './managed-classification';
import { storyWatchScope } from './discussion-watch';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import threadRecording from '../recorded/thread.json';

export const watchSettingsAccount = '00000000-0000-7000-8000-000000008201';
const threadWatchId = '00000000-0000-7000-8000-000000008202';
const publicationWatchId = '00000000-0000-7000-8000-000000008203';
const createdAt = '2026-11-22T10:00:00.000Z';
const inventory = `/v1/accounts/${watchSettingsAccount}/watches`;

export const watchedThread = {
  id: threadWatchId,
  kind: 'thread',
  revision: 1,
  createdAt,
  state: 'available',
  resourceId: threadRecording.thread.id,
  title: threadRecording.thread.title,
  place: { placeId: PAGE_GLOBAL_CONTEXT, title: null },
  command: { watchId: threadWatchId, kind: 'thread', expectedRevision: 1 },
} as const;

export const watchedPublication = {
  id: publicationWatchId,
  kind: 'publication',
  revision: 2,
  createdAt,
  state: 'available',
  resourceId: PAGE_GLOBAL_CONTEXT,
  title: 'Global discussions',
  place: { placeId: PAGE_GLOBAL_CONTEXT, title: null },
  command: { watchId: publicationWatchId, kind: 'publication', expectedRevision: 2 },
} as const;

const choiceWatchId = '00000000-0000-7000-8000-000000008204';
export const watchedChoice = {
  ...watchedPublication,
  id: choiceWatchId,
  resourceId: '00000000-0000-7000-8000-000000008205',
  place: { placeId: interfaceRealmId, title: interfaceRealmTitle },
  title: 'Discussions',
  scope: storyWatchScope([comparingEditions, featured])!,
  command: { ...watchedPublication.command, watchId: choiceWatchId },
} as const;
const subscriptions = [watchedThread, watchedPublication, watchedChoice];

const denied = { status: 403, code: 'forbidden' };
const invalid = { status: 400, code: 'invalid_request' };
type Attempt = { path: string; kind: string | null; body: unknown; key: string | null };
type WatchFixture = {
  loseRemovalResponse: boolean;
  removals: Map<string, string>;
  attempts: Attempt[];
  reads: ('thread' | 'publication')[];
};
let active: WatchFixture | undefined;

/** The subscription state belongs to the mounted synthetic settings visit. */
export function settingsWatchesFixture(loseRemovalResponse = false) {
  const attempts: Attempt[] = [];
  const reads: WatchFixture['reads'] = [];
  function install() {
    attempts.length = 0;
    reads.length = 0;
    const mounted = { loseRemovalResponse, removals: new Map<string, string>(), attempts, reads };
    active = mounted;
    return () => {
      if (active === mounted) active = undefined;
    };
  }
  return { install, attempts, reads };
}

function ownRequest(request: Request) {
  return request.headers.get('authorization') === 'Bearer recorded-story-token';
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: inventory,
    story: ({ request }) => {
      if (!active || !ownRequest(request)) return denied;
      const query = new URL(request.url).searchParams;
      const kind = query.get('kind');
      if ((kind !== 'thread' && kind !== 'publication') || query.get('limit') !== '20' || query.has('cursor'))
        return invalid;
      active.reads.push(kind);
      const fixture = active;
      return {
        status: 200,
        viewer: { state: 'current', accountId: watchSettingsAccount },
        actions: { remove: 'available' },
        items: subscriptions.filter((row) => row.kind === kind && !fixture.removals.has(row.id)),
        next: null,
      };
    },
  },
  {
    method: 'DELETE',
    path: new RegExp(`^${inventory}/([^/]+)$`),
    story: async ({ request, match }) => {
      const fixture = active;
      if (!fixture || !ownRequest(request)) return denied;
      const id = match?.[1];
      const row = subscriptions.find((entry) => entry.id === id);
      const url = new URL(request.url);
      const kind = url.searchParams.get('kind');
      const key = request.headers.get('idempotency-key');
      const body: unknown = await request.json().catch(() => null);
      if (active !== fixture) return denied;
      fixture.attempts.push({ path: url.pathname, kind, body, key });
      if (
        !row ||
        kind !== row.kind ||
        !key ||
        !/^"[0-9a-f-]{36}"$/i.test(key) ||
        !body ||
        typeof body !== 'object' ||
        Object.keys(body).length !== 1 ||
        !('expectedRevision' in body) ||
        body.expectedRevision !== row.revision
      )
        return invalid;
      const previous = fixture.removals.get(row.id);
      if (previous !== undefined)
        return previous === key ? { status: 200, removed: true } : { status: 409, code: 'conflict' };
      fixture.removals.set(row.id, key);
      return fixture.loseRemovalResponse
        ? { status: 503, code: 'dependency_unavailable' }
        : { status: 200, removed: true };
    },
  },
];
