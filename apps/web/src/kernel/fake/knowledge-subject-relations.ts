import { fakeAdmitted } from '../fake-admissions';
import type { FakeRoute } from '../fake-modules';
import recordedSubject from '../recorded/subject.json';

let visit: symbol | undefined;

export function prepareGuestRelationsDiscovery() {
  const active = Symbol();
  visit = active;
  return () => {
    if (visit === active) visit = undefined;
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/subjects/${recordedSubject.subject.id}/knowledgeDocuments`,
    story: ({ request }) => {
      if (!visit || !fakeAdmitted.includes('search')) return;
      if (request.headers.has('authorization') || request.headers.has('cookie')) return;
      const query = new URL(request.url).searchParams;
      if (query.size !== 1 || query.get('limit') !== '20') return;
      return {
        status: 200,
        state: 'ready',
        documents: [],
        next: null,
        headers: { 'cache-control': 'private, no-store' },
      };
    },
  },
];
