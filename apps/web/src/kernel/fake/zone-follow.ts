import { storyFollowPoint } from './follow-point';
import type { FakeRoute } from '../fake-modules';

const visits = new Map<string, { following: boolean }>();

/** Only the mounted reader's Zone participates. An unrelated Follow still reaches its own fixture. */
export function prepareZoneFollow(targetId: string) {
  const visit = { following: false };
  visits.set(targetId, visit);
  return () => {
    if (visits.get(targetId) === visit) visits.delete(targetId);
  };
}

export const routes: FakeRoute[] = ['GET', 'PUT', 'DELETE', 'PATCH'].map((method): FakeRoute => ({
  method,
  path: /^\/v1\/follows\/([^/]+)$/,
  story: ({ request, match }) => {
    const targetId = match?.[1];
    if (!targetId) return;
    const visit = visits.get(targetId);
    if (!visit) return;
    if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
    if (method === 'PUT' || method === 'DELETE') visit.following = method === 'PUT';
    return storyFollowPoint(visit, request, {
      targetId,
      targetType: 'zone',
      state: visit.following ? 'following' : 'unfollowed',
    });
  },
}));
