import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';
import { interfaceCursors, interfaceInventory } from './realm-home-interface';

let outage: { reader: string; cursor: string | null; failed: boolean } | undefined;

/** Fail one selected private window. Only the continuation scenario extends the recorded first page. */
export function prepareMyRealmsFailure(page: 'first' | 'continuation') {
  const visit = { reader: storyAccountId(), cursor: page === 'first' ? null : interfaceCursors.member, failed: false };
  outage = visit;
  return () => {
    if (outage === visit) outage = undefined;
  };
}

/** A recorded native page supplies the same current projection to fake-kernel consumers. */
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/me/realms',
    story: ({ request, recordings }) => {
      const cursor = new URL(request.url).searchParams.get('cursor');
      const visit = request.headers.has('authorization') && outage?.reader === storyAccountId() ? outage : undefined;
      if (visit && !visit.failed && visit.cursor === cursor) {
        visit.failed = true;
        return { status: 503, code: 'dependency_unavailable' };
      }
      const supplied = interfaceInventory(cursor);
      if (supplied) return { status: 200, ...supplied };
      const response = recordings['my-realms'];
      if (!response || !Array.isArray(response.items)) return;
      return cursor === null && visit?.cursor ? { ...response, next: visit.cursor } : response;
    },
    fixture: ({ recordings }) => {
      const response = recordings['my-realms'];
      if (!response || !Array.isArray(response.items)) return;
      return response;
    },
  },
];
