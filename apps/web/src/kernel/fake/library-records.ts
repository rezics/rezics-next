import type { FakeRoute } from '../fake-modules';
import entries from '../recorded/library-entries.json';
import { subject } from '../recorded/subject.json';

export const profileId = '01a17a3a-20f5-72aa-9f14-f4cc56678188';
let visit: { fail: boolean; audience: string } | undefined;
export function prepareRecords(fail: boolean) {
  const current = { fail, audience: 'private' };
  visit = current;
  return () => {
    if (visit === current) visit = undefined;
  };
}
const transactionId = '01a17a3a-20f5-72aa-9f14-f4cc56678180';

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/accounts',
    story: ({ request }) => {
      if (visit && new URL(request.url).searchParams.get('ids') === profileId)
        return {
          status: 200,
          accounts: [{ id: profileId, state: 'active', handle: 'mira', publicViews: { collections: true } }],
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
          { id: profileId, transactionId, audience: 'public', target: null },
        ].filter((row) => !filter || filter === row.audience),
        next: null,
      };
    },
  },
  {
    method: 'PATCH',
    path: '/v1/follows/' + subject.id,
    story: async ({ request }) => {
      if (!visit) return;
      const body = (await request.json()) as { transactionId: string; audience: string };
      if (body.transactionId !== transactionId) return { status: 409 };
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
      const records = entries.libraryEntries
        .slice(0, 4)
        .map((entry, i) => {
          const item =
            i === 0
              ? { id: subject.id, type: subject.type, label: subject.labels.en }
              : i === 2
                ? {
                    ...entry.subject,
                    label: 'Around the World in Eighty Days · Illustrated edition with maps and correspondence',
                  }
                : entry.subject;
          return {
            subjectId: item.id,
            subject: i === 3 ? null : item,
            state: entry.state,
            audience: i % 2 ? 'private' : 'public',
            ...(!visitor ? { revision: entry.revision } : {}),
          };
        })
        .filter((row) => (!audience || row.audience === audience) && (!state || row.state === state));
      return { status: 200, records, next: null };
    },
  },
];
