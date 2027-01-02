import type { LikeEntry } from '../../threads/likes';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';
import preferences from '../recorded/settings-preferences.json';
import book from '../recorded/subject-page.json';
import { summary } from '../recorded/subject.json';
import definitions from '../recorded/definitions-release.json';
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
let visit:
  | { owner: string; entries: LikeEntry[]; interrupt: boolean; withheld: boolean; failRead: boolean }
  | undefined;

function discussionLikes(): LikeEntry[] {
  const conversations = [
    'A fox and a prince',
    'The translation of apprivoiser',
    'Reading the watercolour plates',
    'Flying across the desert',
    'A rose under glass',
    'The Turkish astronomer',
    'Meeting the snake',
    'Letters from a pilot',
    'Who is the narrator?',
    'Who is the narrator?',
    'Counting the stars',
    'Making a desert diorama',
    'Writing to a friend',
    'A map of the asteroids',
    'Adapting the final chapter',
    'A theatre production',
    'Why the sheep is in a box',
    'Looking for the well',
    'The last drawing',
    'The dedication',
  ];
  return [
    ...conversations.map((title, index) => ({
      ...post,
      title,
      targetId: crypto.randomUUID(),
      audience: index % 2 === 0 ? ('public' as const) : ('private' as const),
      threadId: crypto.randomUUID(),
    })),
    { ...post, targetKind: 'thread', targetId: thread.id, audience: 'private' },
    post,
  ];
}

export function prepareLikes(records: boolean | 'discussions' | 'after-hidden', owner = likeReader, failRead = false) {
  const current = {
    owner,
    entries: records === 'discussions' ? discussionLikes() : records ? [subject, post] : [],
    interrupt: records === true || records === 'after-hidden',
    withheld: records === 'after-hidden',
    failRead,
  };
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
    path: '/v1/subjects/previews',
    story: ({ request }) => {
      const current = activeVisit(request);
      if (
        !current?.entries.some((entry) => entry.targetId === summary.id) ||
        new URL(request.url).searchParams.get('ids') !== summary.id
      )
        return;
      const locale = request.headers.get('accept-language')?.split(',')[0] ?? 'en';
      const labels: Record<string, string> = definitions.release.types['schema:Book'].labels;
      const typeLabel = labels[locale] ?? labels.en ?? '';
      return {
        status: 200,
        previews: [
          {
            original: summary.id,
            summary,
            typeLabel: typeLabel.charAt(0).toUpperCase() + typeLabel.slice(1),
            artwork: [],
          },
        ],
      };
    },
  },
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
      if (!target && current.withheld && !query.has('cursor'))
        return { status: 200, entries: [], nextCursor: 'after-withheld-likes' };
      const cursor = query.get('cursor') === 'after-withheld-likes' ? null : query.get('cursor');
      const start = cursor ? entries.findIndex((row) => row.targetId === cursor) + 1 : 0;
      if (cursor && !start) return { status: 400 };
      const page = entries.slice(start, start + 20);
      return {
        status: 200,
        entries: page,
        nextCursor: start + page.length < entries.length ? page.at(-1)!.targetId : null,
      };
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
