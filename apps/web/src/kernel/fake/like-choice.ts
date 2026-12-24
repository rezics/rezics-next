import type { LikeEntry } from '../../threads/likes';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';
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
let visit: { owner: string; entries: LikeEntry[]; interrupt: boolean; failRead: boolean } | undefined;

export function prepareLikes(records: boolean, owner = likeReader, failRead = false) {
  const current = { owner, entries: records ? [subject, post] : [], interrupt: records, failRead };
  visit = current;
  return () => {
    if (visit === current) visit = undefined;
  };
}

function activeVisit(request: Request) {
  return request.headers.has('authorization') && visit?.owner === storyAccountId() ? visit : undefined;
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/accounts/${likeReader}/preferences`,
    story: () => {
      if (visit?.owner !== likeReader || storyAccountId() !== likeReader) return;
      return { status: 200, ...preferences, shelf: { recordAudiences: { like: 'public' } } };
    },
  },
  {
    method: 'GET',
    path: '/v1/likes',
    story: ({ request }) => {
      const current = activeVisit(request);
      if (!current) return;
      const query = new URL(request.url).searchParams;
      const target = query.get('targetId');
      if (target && current.failRead) {
        current.failRead = false;
        return { status: 503, code: 'unavailable' };
      }
      const audience = query.get('audience');
      if (query.has('accountId')) return;
      const entries = current.entries.filter(
        (row) => (!target || row.targetId === target) && (!audience || row.audience === audience),
      );
      return { status: 200, entries, nextCursor: null };
    },
  },
  ...['PUT', 'DELETE'].map((method): FakeRoute => ({
    method,
    path: /^\/v1\/likes\/(subject|post|thread)\/([0-9a-f-]{36})$/i,
    story: async ({ request, match }) => {
      const current = activeVisit(request);
      if (!current) return;
      const targetKind = match?.[1];
      const targetId = match?.[2];
      if (!targetId || (targetKind !== 'subject' && targetKind !== 'thread' && targetKind !== 'post')) return;
      const sameTarget = (row: LikeEntry) => row.targetKind === targetKind && row.targetId === targetId;
      const audience = method === 'PUT' ? ((await request.json()) as LikeEntry).audience : null;
      if (method === 'PUT' && audience !== 'public' && audience !== 'private') return { status: 400, code: 'invalid' };
      current.entries = current.entries.filter((row) => !sameTarget(row));
      if (audience) {
        const target: Omit<LikeEntry, 'audience'> = [subject, post].find(sameTarget) ?? {
          targetKind,
          targetId,
          title: null,
          threadId: targetKind === 'thread' ? targetId : null,
        };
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
