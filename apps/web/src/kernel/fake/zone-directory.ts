import type { ZoneDirectoryPage } from '@rezics/client';
import type { FakeRoute } from '../fake-modules';
import { editions } from './zone-static-editions';

const entries = Object.values(editions)
  .map(({ id, name }) => ({ id, labels: name, primaryLanguage: 'en' as const }))
  .sort((left, right) => left.id.localeCompare(right.id));
const continuation = 'static-zone-sample-page-2';
let active = 0;

export function prepareZoneDirectoryStory() {
  active++;
  return () => {
    active--;
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/zones/directory',
    story: ({ request }) => {
      if (!active) return;
      const cursor = new URL(request.url).searchParams.get('cursor');
      if (cursor !== null && cursor !== continuation) return { status: 400, code: 'invalid_cursor' };
      const page: ZoneDirectoryPage = cursor
        ? { zones: entries.slice(4), next: null }
        : { zones: entries.slice(0, 4), next: continuation };
      return { status: 200, ...page };
    },
  },
];
