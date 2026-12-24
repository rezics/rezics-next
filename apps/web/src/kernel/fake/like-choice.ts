import type { LikeEntry } from '../../threads/likes';
import type { FakeRoute } from '../fake-modules';
import preferences from '../recorded/settings-preferences.json';
import book from '../recorded/subject-page.json';
import { thread } from '../recorded/thread.json';

export const likeReader = '0192f3a0-6c1e-7b2a-9d4e-000000000099';
const subject: LikeEntry = {
  targetKind: 'subject',
  targetId: book.subject,
  title: 'The Little Prince',
  threadId: null,
  audience: 'private',
};
const post: LikeEntry = {
  targetKind: 'post',
  targetId: thread.firstPost.id,
  title: thread.title,
  threadId: thread.id,
  audience: 'public',
};
let visit: { entries: LikeEntry[]; interrupt: boolean } | undefined;

export function prepareLikes(records: boolean) {
  const current = { entries: records ? [subject, post] : [], interrupt: records };
  visit = current;
  return () => {
    if (visit === current) visit = undefined;
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/accounts/${likeReader}/preferences`,
    story: () => visit && { status: 200, ...preferences, shelf: { recordAudiences: { like: 'public' } } },
  },
  {
    method: 'GET',
    path: '/v1/likes',
    story: ({ request }) => {
      if (!visit || !request.headers.has('authorization')) return;
      const query = new URL(request.url).searchParams;
      const target = query.get('targetId');
      const audience = query.get('audience');
      const entries = visit.entries.filter(
        (row) => (!target || row.targetId === target) && (!audience || row.audience === audience),
      );
      return { status: 200, entries, nextCursor: null };
    },
  },
  ...['PUT', 'DELETE'].map((method): FakeRoute => ({
    method,
    path: /^\/v1\/likes\/(subject|post)\/([^/]+)$/,
    story: async ({ request, match }) => {
      if (!visit || !request.headers.has('authorization')) return;
      const target = match?.[1] === 'post' ? post : subject;
      if (target.targetId !== match?.[2]) return;
      const current = visit;
      current.entries = current.entries.filter((row) => row.targetId !== target.targetId);
      if (method === 'PUT') {
        const { audience } = (await request.json()) as LikeEntry;
        current.entries.unshift({ ...target, audience });
      }
      if (current.interrupt) {
        current.interrupt = false;
        return { status: 503, code: 'unavailable' };
      }
      return { status: 204 };
    },
  })),
];
