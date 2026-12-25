import type { KernelRecording } from '../fake.ts';
import type { FakeRoute } from '../fake-modules.ts';
import { storyAccountId } from './identities';
import { interfaceRealmId } from './realm-home-interface';

/** Story composition only. Native follow_count.target still owns management authority. */
export type PrivateFollowCountsStoryMode =
  | 'absent'
  | 'own'
  | 'renamed'
  | 'zero'
  | 'nonzero'
  | 'context'
  | 'denied'
  | 'unavailable'
  | 'loading';

export const privateFollowCountsStoryTarget = {
  targetType: 'collection' as const,
  targetId: '0192f3a0-6c1e-7b2a-9d4e-000000000021',
};

export const realmCountTarget = { targetType: 'realm', targetId: interfaceRealmId } as const;
export type RealmCountStory = 'ready' | 'denied' | 'mismatched';

export const countsReader = '0192f3a0-6c1e-7b2a-9d4e-000000000052';
const agentSubject = '0192f3a0-6c1e-7b2a-9d4e-000000000053';
const privateHeaders = { 'cache-control': 'private, no-store' };
const targetPath = /^\/v1\/followCounts\/(subject|collection|realm)\/([^/]+)$/;
let mode: PrivateFollowCountsStoryMode = 'absent';
let realmVisit: { outcome: RealmCountStory; viewer: string } | undefined;

export function prepareRealmCountStory(outcome: RealmCountStory) {
  const visit = { outcome, viewer: storyAccountId() };
  realmVisit = visit;
  return () => {
    if (realmVisit === visit) realmVisit = undefined;
  };
}

export function setPrivateFollowCountsStoryMode(next: PrivateFollowCountsStoryMode): void {
  mode = next;
}

function recording(
  status: number,
  body: Record<string, unknown> = {},
  headers: Record<string, string> = privateHeaders,
): KernelRecording {
  return { status, ...body, headers };
}

function answer(request: Request): KernelRecording | Promise<KernelRecording> {
  const url = new URL(request.url);
  const outgoing = url.pathname === '/v1/followCounts/outgoing';
  const match = targetPath.exec(url.pathname);
  if (realmVisit && (outgoing || match?.[1] === 'realm')) {
    if (
      url.search ||
      storyAccountId() !== realmVisit.viewer ||
      request.headers.get('authorization') !== 'Bearer recorded-story-token'
    )
      return recording(404, { code: 'not_found' });
    if (outgoing) return recording(200, { followingCount: 24 });
    if (match?.[2] !== realmCountTarget.targetId || realmVisit.outcome === 'denied')
      return recording(404, { code: 'not_found' });
    // A successful response for a different resource cannot unlock this Realm's return.
    const target = realmVisit.outcome === 'mismatched' ? privateFollowCountsStoryTarget : realmCountTarget;
    return recording(200, { ...target, followerCount: 0 });
  }
  if (match?.[1] === 'realm') return recording(404, { code: 'not_found' });
  // Default 404 matches unsigned route stories: outgoing unavailable, contextual denied, no counts.
  if (mode === 'loading') return new Promise<KernelRecording>(() => {});
  if (mode === 'unavailable')
    return recording(503, { code: 'dependency_unavailable' }, { ...privateHeaders, 'retry-after': '7' });
  if (outgoing) {
    if (mode === 'absent') return recording(404, { code: 'not_found' });
    return recording(200, { followingCount: mode === 'zero' ? 0 : 24 });
  }
  if (mode === 'own' || mode === 'renamed') {
    if (
      mode === 'own' &&
      storyAccountId() === countsReader &&
      match?.[1] === 'subject' &&
      match[2] === agentSubject &&
      request.headers.get('authorization') === 'Bearer recorded-story-token'
    )
      return recording(200, { targetType: 'subject', targetId: agentSubject, followerCount: 13 });
    return recording(404, { code: 'not_found' });
  }
  if (!match) return recording(404, { code: 'not_found' });
  if (mode === 'denied' || mode === 'absent') return recording(404, { code: 'not_found' });
  return recording(200, { targetType: match[1], targetId: decodeURIComponent(match[2]!), followerCount: 0 });
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/accounts',
    story: ({ request }) => {
      if ((mode !== 'own' && mode !== 'renamed') || storyAccountId() !== countsReader) return;
      const query = new URL(request.url).searchParams;
      const account = { id: countsReader, state: 'active', kind: 'actor', handle: 'mira' };
      if (query.get('ids') === countsReader) return recording(200, { accounts: [account] });
      if (query.get('handle') === account.handle)
        return recording(200, {
          accounts: [
            {
              ...account,
              ...(mode === 'renamed' ? { movedTo: 'mira_new' } : {}),
              subject: { id: agentSubject, label: 'Mira Okabe', type: 'schema:Person' },
            },
          ],
        });
    },
  },
  { method: 'GET', path: '/v1/followCounts/outgoing', story: ({ request }) => answer(request) },
  { method: 'GET', path: targetPath, story: ({ request }) => answer(request) },
];
