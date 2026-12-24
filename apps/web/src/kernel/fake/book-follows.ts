import { storyFollowPoint } from './follow-point';
import type { FakeRoute } from '../fake-modules';

/** Keep the Book and its authors independent across a single Storybook visit. */
export function bookFollowRoutes(accepts: (id: string) => boolean, current: () => Set<string>): FakeRoute[] {
  return ['GET', 'PUT', 'DELETE', 'PATCH'].map((method): FakeRoute => ({
    method,
    path: /^\/v1\/follows\/([^/]+)$/,
    story: ({ request, match }) => {
      const targetId = match?.[1];
      if (!targetId || !accepts(targetId)) return;
      if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
      const follows = current();
      if (method === 'PUT') follows.add(targetId);
      if (method === 'DELETE') follows.delete(targetId);
      return storyFollowPoint(follows, request, {
        targetId,
        targetType: 'subject',
        state: follows.has(targetId) ? 'following' : 'unfollowed',
        reason: 'explicit',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });
    },
  }));
}
