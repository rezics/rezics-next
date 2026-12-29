import { reviewArchiveBook, reviewSummary } from '../fixtures/collection-showcase';
import { storyAccountId } from './identities';
import type { FakeRoute } from '../fake-modules';
import entries from '../recorded/library-entries.json';
import { subject, summary } from '../recorded/subject.json';

export const profileId = '01a17a3a-20f5-72aa-9f14-f4cc56678188';
let visit:
  | {
      fail: boolean;
      archive: boolean;
      publicProfile: boolean;
      cursor: string;
      interrupt: boolean;
      audience: string;
      hidden: string;
      statuses: Map<string, { audience: string; revision: number }>;
    }
  | undefined;
export function prepareRecords(fail: boolean, archive = false, publicProfile = false) {
  const current: NonNullable<typeof visit> = {
    fail,
    archive,
    publicProfile,
    cursor: crypto.randomUUID(),
    interrupt: fail,
    hidden: 'public',
    audience: 'private',
    statuses: new Map(),
  };
  visit = current;
  return () => {
    if (visit === current) visit = undefined;
  };
}
const transactionId = '01a17a3a-20f5-72aa-9f14-f4cc56678180';

function libraryEntries(archive: boolean) {
  const sample = entries.libraryEntries.slice(0, 4).map((entry, i) => ({
    ...entry,
    state: i === 0 ? 'completed' : entry.state,
    subject:
      i === 0
        ? summary
        : i === 2
          ? {
              ...entry.subject,
              label: 'Around the World in Eighty Days · Illustrated edition with maps and correspondence',
            }
          : entry.subject,
    hidden: i === 3,
    audience: i % 2 ? 'private' : 'public',
  }));
  if (!archive) return sample;
  return [
    ...Array.from({ length: 20 }, (_, index) => ({
      ...entries.libraryEntries[index % 4]!,
      subject: reviewSummary(reviewArchiveBook(index)),
      hidden: false,
      audience: index % 2 ? 'private' : 'public',
    })),
    ...sample,
  ].sort((a, b) => a.subject.id.localeCompare(b.subject.id));
}

export const routes: FakeRoute[] = [
  {
    method: 'PUT',
    path: /^\/v1\/libraryEntries\/([^/]+)$/,
    story: async ({ request, match }) => {
      if (!visit || !match?.[1]) return;
      const subjectId = match[1];
      const entry = libraryEntries(visit.archive).find((row) => row.subject.id === subjectId);
      if (!entry) return;
      const body = (await request.json()) as { state: string; audience: string; revision: number };
      if (visit.interrupt) {
        visit.interrupt = false;
        return { status: 503 };
      }
      const revision = visit.statuses.get(subjectId)?.revision ?? entry.revision;
      if (body.state !== entry.state || body.revision !== revision) return { status: 409 };
      const saved = { audience: body.audience, revision: revision + 1 };
      visit.statuses.set(subjectId, saved);
      return { status: 200, libraryEntry: { ...entry, subjectId, ...saved } };
    },
  },
  {
    method: 'GET',
    path: '/v1/accounts',
    story: ({ request }) => {
      if (!visit?.publicProfile) return;
      const query = new URL(request.url).searchParams;
      const identity = {
        id: profileId,
        kind: 'actor',
        state: 'active',
        handle: 'mira',
        displayName: 'Mira Okabe',
        automated: false,
        operatorId: null,
      };
      if (query.get('ids') === profileId) return { status: 200, accounts: [identity], next: null };
      if (query.get('handle') === identity.handle)
        return {
          status: 200,
          accounts: [
            {
              ...identity,
              bio: null,
              links: [],
              avatar: null,
              subject: null,
              verified: false,
              publicViews: { posts: false, reviews: false, collections: true, realms: false },
            },
          ],
          next: null,
        };
    },
  },
  {
    method: 'GET',
    path: '/v1/followRecords',
    story: ({ request }) => {
      if (!visit) return;
      const filter = new URL(request.url).searchParams.get('audience');
      return {
        status: 200,
        entries: [
          {
            id: subject.id,
            transactionId,
            audience: visit.audience,
            target: { resourceKind: 'subject', resourceId: subject.id, title: subject.labels.en },
          },
          { id: profileId, transactionId, audience: visit.hidden, target: null },
          { id: '01a17a3a-20f5-72aa-9f14-f4cc56678187', transactionId, audience: 'private', target: null },
          { id: '01a17a3a-20f5-72aa-9f14-f4cc56678186', audience: 'public', target: null },
        ].filter((row) => !filter || filter === row.audience),
        next: null,
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/follows/' + profileId,
    story: () => {
      if (visit)
        return {
          status: 200,
          follow: {
            targetId: profileId,
            ownerId: storyAccountId(),
            transactionId,
            audience: visit.hidden,
            state: 'following',
          },
        };
    },
  },
  {
    method: 'PATCH',
    path: new RegExp('^/v1/follows/(' + subject.id + '|' + profileId + ')$'),
    story: async ({ request }) => {
      if (!visit) return;
      const body = (await request.json()) as { transactionId: string; audience: string };
      if (body.transactionId !== transactionId) return { status: 409 };
      if (new URL(request.url).pathname.endsWith(profileId)) {
        visit.hidden = body.audience;
        // The edit took effect but the response was lost and the public-only list no longer contains it.
        return { status: 503 };
      }
      if (visit.interrupt) {
        visit.interrupt = false;
        return { status: 503 };
      }
      visit.audience = body.audience;
      return { status: 200 };
    },
  },
  {
    method: 'GET',
    path: new RegExp('^/v1/(accounts/' + profileId + '/)?libraryRecords$'),
    story: ({ request }) => {
      if (!visit) return;
      if (visit.fail) {
        visit.fail = false;
        return { status: 503 };
      }
      const url = new URL(request.url);
      const visitor = url.pathname.includes('/accounts/');
      const audience = visitor ? 'public' : url.searchParams.get('audience');
      const state = url.searchParams.get('state');
      const { statuses } = visit;
      const cursor = url.searchParams.get('cursor');
      if (cursor && cursor !== visit.cursor) return { status: 400 };
      const start = cursor ? 20 : 0;
      const records = libraryEntries(visit.archive)
        .map((entry) => {
          const item = entry.subject;
          const saved = visitor ? undefined : statuses.get(item.id);
          return {
            subjectId: item.id,
            subject: entry.hidden ? null : item,
            state: entry.state,
            audience: saved?.audience ?? entry.audience,
            ...(!visitor ? { revision: saved?.revision ?? entry.revision } : {}),
          };
        })
        .filter((row) => (!audience || row.audience === audience) && (!state || row.state === state));
      return {
        status: 200,
        records: records.slice(start, start + 20),
        next: records.length > start + 20 ? visit.cursor : null,
      };
    },
  },
];
